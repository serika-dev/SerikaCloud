import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getFileFromB2, uploadStreamToB2, deleteFileFromB2 } from "@/lib/storage";
import unzipper from "unzipper";
import { PassThrough, Readable, Transform } from "stream";
import { randomUUID } from "crypto";
import { generateB2Key } from "@/lib/utils";
import { lookup } from "mime-types";
import { lockUserStorage, recalculateStorageUsed, UploadError, zipEntrySegments } from "@/lib/uploads";

const DANGEROUS_EXTENSIONS = [
  '.exe', '.msi', '.bat', '.cmd', '.sh', '.vbs', '.ps1', '.scr', '.com', '.pif', '.gadget', '.jar', '.bin'
];

// Upper bound on records one archive may create (each entry is a DB row).
const MAX_ENTRIES = 10_000;

function quotaExceeded() {
  return new UploadError("Not enough storage to extract this ZIP file.", 413, "STORAGE_QUOTA_EXCEEDED");
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  let targetFolderId: string | undefined;
  const uploadedKeys: string[] = [];
  try {
    const body = await req.json().catch(() => null);
    const fileId = body?.fileId;
    if (!fileId || typeof fileId !== "string") {
      return NextResponse.json({ error: "File ID required" }, { status: 400 });
    }

    const file = await prisma.file.findFirst({
      where: { id: fileId, userId }
    });

    if (!file || !file.name.toLowerCase().endsWith(".zip")) {
      return NextResponse.json({ error: "Invalid ZIP file" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { storageLimit: true } });
    const aggregate = await prisma.file.aggregate({ where: { userId }, _sum: { size: true } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    // Remaining quota is the budget for everything this archive expands to.
    let remaining = user.storageLimit - (aggregate._sum.size ?? BigInt(0));

    // Read the archive with ranged reads instead of buffering it all in memory.
    const directory = await unzipper.Open.custom({
      size: async () => Number(file.size),
      stream: (offset: number, length?: number) => {
        const out = new PassThrough();
        const range = `bytes=${offset}-${length ? offset + length - 1 : ""}`;
        getFileFromB2(file.b2Key, range).then(({ body }) => {
          const raw = body as unknown as { getReader?: unknown } | undefined;
          const source = typeof raw?.getReader === "function"
            ? Readable.fromWeb(raw as import("stream/web").ReadableStream)
            : raw as Readable | undefined;
          if (!source) return out.destroy(new Error("Could not fetch ZIP from storage"));
          source.on("error", (error) => out.destroy(error));
          out.on("close", () => source.destroy());
          source.pipe(out);
        }, (error) => out.destroy(error));
        return out;
      },
    });

    const entries = directory.files.filter((entry) => entry.type !== "Directory");
    if (entries.length > MAX_ENTRIES) {
      return NextResponse.json({ error: `ZIP contains too many files (max ${MAX_ENTRIES})` }, { status: 400 });
    }
    // Reject honest-but-too-large archives before writing anything. Declared
    // sizes can lie, so actual bytes are also counted while extracting.
    const declared = entries.reduce((sum, entry) => sum + BigInt(entry.uncompressedSize || 0), BigInt(0));
    if (declared > remaining) throw quotaExceeded();

    // Create target folder
    const baseFolderName = file.name.slice(0, -4) || "Extracted"; // Remove .zip
    const targetFolder = await prisma.folder.create({
      data: {
        name: baseFolderName,
        userId,
        parentId: file.folderId
      }
    });
    targetFolderId = targetFolder.id;

    const folderCache: Record<string, string> = { "": targetFolder.id };

    for (const entry of entries) {
      const parts = zipEntrySegments(entry.path);
      if (!parts) {
        console.warn(`[UNZIP] Skipping unsafe path: ${entry.path}`);
        continue;
      }
      const fileName = parts.pop()!;

      const isDangerous = DANGEROUS_EXTENSIONS.some(ext => fileName.toLowerCase().endsWith(ext));
      if (isDangerous) {
        console.warn(`[UNZIP] Skipping blacklisted file: ${entry.path}`);
        continue;
      }

      // Ensure parents exist
      let currentParentId = targetFolder.id;
      let pathAcc = "";
      for (const part of parts) {
        pathAcc += (pathAcc ? "/" : "") + part;
        if (!folderCache[pathAcc]) {
          const newFolder = await prisma.folder.create({
            data: {
              name: part,
              userId,
              parentId: currentParentId
            }
          });
          folderCache[pathAcc] = newFolder.id;
        }
        currentParentId = folderCache[pathAcc];
      }

      // Upload extracted file. A UUID keeps keys unique when several entries
      // share a name (e.g. a/index.html and b/index.html in the same ms).
      const b2Key = generateB2Key(userId, randomUUID());
      
      // Robust MIME detection
      const mimeType = lookup(fileName) || "application/octet-stream";

      // Count the bytes actually inflated and stop once the quota is used up.
      let size = BigInt(0);
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += BigInt(chunk.length);
          if (size > remaining) return callback(quotaExceeded());
          callback(null, chunk);
        },
      });
      const source = entry.stream();
      source.on("error", (error) => counter.destroy(error));
      uploadedKeys.push(b2Key);
      await uploadStreamToB2(b2Key, source.pipe(counter), mimeType);
      remaining -= size;

      // Create File Record
      await prisma.file.create({
        data: {
          name: fileName,
          mimeType: mimeType,
          size,
          b2Key: b2Key,
          userId,
          folderId: currentParentId
        }
      });
    }

    // Charge the extracted files, rechecking the quota against anything that
    // was stored concurrently.
    await prisma.$transaction(async (tx) => {
      await lockUserStorage(tx, userId);
      const used = await recalculateStorageUsed(tx, userId);
      if (used > user.storageLimit) throw quotaExceeded();
    });

    return NextResponse.json({ success: true, folderId: targetFolder.id });

  } catch (error) {
    // Roll back a partial extraction: records (cascade), objects and quota.
    const createdFolderId = targetFolderId;
    if (createdFolderId) {
      try {
        await prisma.$transaction(async (tx) => {
          await lockUserStorage(tx, userId);
          await tx.folder.deleteMany({ where: { id: createdFolderId, userId } });
          await recalculateStorageUsed(tx, userId);
        });
      } catch (cleanupError) { console.error("Unzip cleanup failed:", cleanupError); }
    }
    for (const key of uploadedKeys) {
      try { await deleteFileFromB2(key); }
      catch (cleanupError) { console.error(`Unzip cleanup failed for ${key}:`, cleanupError); }
    }
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("Unzip Error:", error);
    return NextResponse.json({ error: "Failed to extract ZIP" }, { status: 500 });
  }
}
