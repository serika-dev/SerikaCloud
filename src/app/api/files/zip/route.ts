import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getFileFromB2, uploadStreamToB2, deleteFileFromB2 } from "@/lib/storage";
import archiver from "archiver";
import { PassThrough, type Readable } from "stream";
import { randomUUID } from "crypto";
import { generateB2Key } from "@/lib/utils";
import { lockUserStorage, recalculateStorageUsed, serializeUploadedFile, UploadError } from "@/lib/uploads";
import { nanoid } from "nanoid";

// A folder or file name is one path segment inside the archive. Names may
// contain "/" or be "..", which would otherwise produce zip-slip entries.
function zipSegment(name: string) {
  const segment = name.replace(/[\\/\x00-\x1f]/g, "_");
  return segment === "." || segment === ".." || !segment ? "_" : segment;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  let b2Key: string | undefined;
  let saved = false;
  let archive: archiver.Archiver | undefined;
  let output: PassThrough | undefined;
  let upload: Promise<unknown> | undefined;
  let currentBody: Readable | undefined;
  try {
    const body = await req.json().catch(() => null);
    const folderId = body?.folderId;
    if (!folderId || typeof folderId !== "string") {
      return NextResponse.json({ error: "Folder ID required" }, { status: 400 });
    }

    const folder = await prisma.folder.findFirst({
      where: { id: folderId, userId },
    });

    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // Recursive function to get all files in a folder structure
    const visited = new Set<string>();
    async function getAllFiles(fid: string, path = ""): Promise<{ file: { b2Key: string }; path: string }[]> {
      if (visited.has(fid)) return [];
      visited.add(fid);
      const currentFolder = await prisma.folder.findFirst({
        where: { id: fid, userId },
        include: { files: true, children: true }
      });

      if (!currentFolder) return [];

      let results: { file: { b2Key: string }; path: string }[] = [];
      
      // Add files in current folder
      for (const file of currentFolder.files) {
        results.push({ file, path: `${path}${zipSegment(file.name)}` });
      }

      // Recursively add children
      for (const child of currentFolder.children) {
        const childFiles = await getAllFiles(child.id, `${path}${zipSegment(child.name)}/`);
        results = [...results, ...childFiles];
      }

      return results;
    }

    const allFiles = await getAllFiles(folderId);
    if (allFiles.length === 0) {
      return NextResponse.json({ error: "Folder is empty" }, { status: 400 });
    }

    // Setup Archive Stream
    const zip = archiver("zip", { zlib: { level: 9 } });
    archive = zip;
    const passThrough = new PassThrough();
    output = passThrough;
    zip.on("error", (error) => passThrough.destroy(error));
    zip.pipe(passThrough);

    // ZIP Name
    const zipName = `${folder.name}.zip`;
    const key = generateB2Key(userId, randomUUID());
    b2Key = key;

    // Start consuming the archive before adding entries, and open each stored
    // file only when the archive is ready for it. Opening every file up front
    // holds one connection/descriptor per file while nothing reads them, which
    // exhausts the S3 socket pool on larger folders and stalls the request.
    const uploadPromise = uploadStreamToB2(key, passThrough, "application/zip");
    upload = uploadPromise;
    const appendPromise = (async () => {
      for (const item of allFiles) {
        const b2File = await getFileFromB2(item.file.b2Key);
        if (!b2File.body) continue;
        const source = b2File.body as Readable;
        currentBody = source;
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            zip.off("entry", onEntry);
            zip.off("error", onError);
          };
          const onEntry = () => { cleanup(); resolve(); };
          const onError = (error: Error) => { cleanup(); reject(error); };
          zip.on("entry", onEntry);
          zip.on("error", onError);
          zip.append(source, { name: item.path });
        });
        currentBody = undefined;
      }
      await zip.finalize();
    })();

    await Promise.all([appendPromise, uploadPromise]);

    // Create File Record, charging the archive against the quota atomically.
    const zipSize = zip.pointer();
    const newFile = await prisma.$transaction(async (tx) => {
      await lockUserStorage(tx, userId);
      const user = await tx.user.findUnique({ where: { id: userId }, select: { storageLimit: true } });
      const aggregate = await tx.file.aggregate({ where: { userId }, _sum: { size: true } });
      const used = aggregate._sum.size ?? BigInt(0);
      if (!user || used + BigInt(zipSize) > user.storageLimit) {
        throw new UploadError("Not enough storage for this ZIP file.", 413, "STORAGE_QUOTA_EXCEEDED");
      }
      const record = await tx.file.create({
        data: {
          name: zipName,
          mimeType: "application/zip",
          size: BigInt(zipSize),
          b2Key: key,
          userId,
          folderId: folder.parentId, 
        }
      });
      await recalculateStorageUsed(tx, userId);
      return record;
    });
    saved = true;

    // Create Share Link
    const shareLink = await prisma.shareLink.create({
      data: {
        shortId: nanoid(10),
        fileId: newFile.id,
        userId,
      }
    });

    const baseUrl = process.env.NEXTAUTH_URL
      ? new URL(process.env.NEXTAUTH_URL).origin
      : new URL(req.url).origin;

    return NextResponse.json({ 
      success: true, 
      file: serializeUploadedFile(newFile),
      shareUrl: `${baseUrl}/share/${shareLink.shortId}/${encodeURIComponent(newFile.name)}`
    });

  } catch (error) {
    // Fail the in-flight upload (so it cannot finish a truncated ZIP after the
    // cleanup below) and release the source file being read.
    output?.destroy(error instanceof Error ? error : new Error("ZIP failed"));
    archive?.abort();
    currentBody?.destroy();
    await upload?.catch(() => {});
    if (b2Key && !saved) {
      try { await deleteFileFromB2(b2Key); }
      catch (cleanupError) { console.error("ZIP cleanup failed:", cleanupError); }
    }
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("ZIP Error:", error);
    return NextResponse.json({ error: "Failed to create ZIP" }, { status: 500 });
  }
}
