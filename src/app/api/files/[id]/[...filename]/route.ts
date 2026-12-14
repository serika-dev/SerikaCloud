import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getFileFromB2, deleteFileFromB2, contentDisposition, untrustedContentHeaders } from "@/lib/storage";
import { cleanItemName, lockUserStorage, recalculateStorageUsed } from "@/lib/uploads";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; filename: string[] }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;

    const file = await prisma.file.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const range = _req.headers.get("range") || undefined;
    const b2Response = await getFileFromB2(file.b2Key, range);

    if (!b2Response.body) {
      return NextResponse.json({ error: "File data not available" }, { status: 500 });
    }

    const stream = b2Response.body as ReadableStream;

    const contentType = b2Response.contentType || file.mimeType;
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": contentDisposition("inline", file.name),
      "Cache-Control": "private, max-age=3600",
      "Accept-Ranges": "bytes",
      ...untrustedContentHeaders(contentType),
    };
    if (b2Response.contentLength !== undefined) {
      headers["Content-Length"] = String(b2Response.contentLength);
    }

    if (b2Response.contentRange) {
      headers["Content-Range"] = b2Response.contentRange;
    }

    // Storage ignores malformed or multi-part ranges and returns the whole file.
    return new Response(stream as unknown as BodyInit, {
      status: b2Response.contentRange ? 206 : 200,
      headers,
    });
  } catch (error: any) {
    if (error.name === "InvalidRange" || error.$metadata?.httpStatusCode === 416) {
      return new Response(null, { status: 416 });
    }
    console.error("Get file error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve file" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; filename: string[] }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;

    const file = await prisma.file.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const userId = session.user.id;

    // Remove the record and update the quota together, then the stored object.
    // deleteMany keeps a concurrent second delete from double-decrementing.
    const deleted = await prisma.$transaction(async (tx) => {
      await lockUserStorage(tx, userId);
      const { count } = await tx.file.deleteMany({ where: { id, userId } });
      if (count > 0) await recalculateStorageUsed(tx, userId);
      return count > 0;
    });
    if (!deleted) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    try {
      await deleteFileFromB2(file.b2Key);
    } catch (e) {
      console.error(`Failed to delete stored file ${file.b2Key}:`, e);
    }

    return NextResponse.json({ message: "File deleted successfully" });
  } catch (error) {
    console.error("Delete file error:", error);
    return NextResponse.json(
      { error: "Failed to delete file" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; filename: string[] }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const { folderId } = body;
    const name = body.name === undefined ? undefined : cleanItemName(body.name);

    if (name === null) {
      return NextResponse.json({ error: "Invalid name" }, { status: 400 });
    }
    if (folderId !== undefined && typeof folderId !== "string" && folderId !== null) {
      return NextResponse.json({ error: "Invalid folderId" }, { status: 400 });
    }

    const file = await prisma.file.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (folderId !== undefined) {
      if (folderId === null) {
        updateData.folderId = null;
      } else {
        const destFolder = await prisma.folder.findFirst({
          where: { id: folderId as string, userId: session.user.id },
        });
        if (!destFolder) return NextResponse.json({ error: "Destination folder not found" }, { status: 404 });
        updateData.folderId = folderId;
      }
    }

    const updated = await prisma.file.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      mimeType: updated.mimeType,
      size: Number(updated.size),
    });
  } catch (error) {
    console.error("Update file error:", error);
    return NextResponse.json(
      { error: "Failed to update file" },
      { status: 500 }
    );
  }
}
