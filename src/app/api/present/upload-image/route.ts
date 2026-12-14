import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { uploadFileToB2, deleteFileFromB2 } from "@/lib/storage";
import { generateB2Key } from "@/lib/utils";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

// Raster formats only: SVG (and anything else) could carry script and is served inline.
// The type is taken from the file's magic bytes, never from the client or the filename.
function sniffImageType(buf: Buffer): { mimeType: string; ext: string } | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: "image/png", ext: "png" };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) {
    return { mimeType: "image/gif", ext: "gif" };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") {
    return { mimeType: "image/webp", ext: "webp" };
  }
  return null;
}

// Ensure /serika/images folder path exists for a user
async function ensureImagesFolder(userId: string): Promise<string> {
  let serikaFolder = await prisma.folder.findFirst({
    where: { userId, name: "serika", parentId: null },
  });
  if (!serikaFolder) {
    serikaFolder = await prisma.folder.create({
      data: { name: "serika", userId, parentId: null },
    });
  }
  let imagesFolder = await prisma.folder.findFirst({
    where: { userId, name: "images", parentId: serikaFolder.id },
  });
  if (!imagesFolder) {
    imagesFolder = await prisma.folder.create({
      data: { name: "images", userId, parentId: serikaFolder.id },
    });
  }
  return imagesFolder.id;
}

class QuotaExceededError extends Error {}

export async function POST(request: Request) {
  let b2Key: string | null = null;
  let saved = false;
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image is too large (max 10 MB)" }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = sniffImageType(buffer);
    if (!detected) {
      return NextResponse.json(
        { error: "Only PNG, JPEG, GIF and WebP images are allowed" },
        { status: 400 }
      );
    }
    const { mimeType, ext } = detected;

    // Make the stored name's extension match the real content type
    const baseName =
      (file.name || "image").replace(/[\x00-\x1f]/g, "").replace(/\.[^.]*$/, "").slice(0, 200).trim() ||
      "image";
    const name = `${baseName}.${ext}`;
    const size = buffer.length;

    // Quick pre-check before uploading (re-checked under lock below)
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { storageUsed: true, storageLimit: true },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.storageUsed + BigInt(size) > user.storageLimit) {
      return NextResponse.json({ error: "Storage quota exceeded" }, { status: 413 });
    }

    const folderId = await ensureImagesFolder(userId);
    b2Key = generateB2Key(userId, name);

    await uploadFileToB2(b2Key, buffer, mimeType, size);

    const key = b2Key;
    const fileRecord = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { storageUsed: true, storageLimit: true },
      });
      if (current.storageUsed + BigInt(size) > current.storageLimit) {
        throw new QuotaExceededError();
      }
      const record = await tx.file.create({
        data: {
          name,
          mimeType,
          size: BigInt(size),
          b2Key: key,
          userId,
          folderId,
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { storageUsed: { increment: BigInt(size) } },
      });
      return record;
    });
    saved = true;

    // Stable, same-origin, auth-checked URL (presigned URLs expire and break slides)
    const url = `/api/files/${fileRecord.id}/${encodeURIComponent(name)}`;

    return NextResponse.json({
      id: fileRecord.id,
      url,
      name,
      size: Number(fileRecord.size),
    });
  } catch (error) {
    if (b2Key && !saved) {
      await deleteFileFromB2(b2Key).catch((err) =>
        console.error("Image upload cleanup failed:", err)
      );
    }
    if (error instanceof QuotaExceededError) {
      return NextResponse.json({ error: "Storage quota exceeded" }, { status: 413 });
    }
    console.error("Image upload error:", error);
    return NextResponse.json({ error: "Failed to upload image" }, { status: 500 });
  }
}
