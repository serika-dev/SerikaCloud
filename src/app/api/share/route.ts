import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import bcrypt from "bcryptjs";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const MAX_EXPIRY_SECONDS = 10 * 365 * 24 * 60 * 60;

type ShareOptions = {
  password?: string | null;
  maxDownloads?: number | null;
  expiresAt?: Date | null;
};

// Validates the optional share settings shared by POST and PATCH. Fields left
// undefined are not being changed; null (or "", 0) clears a setting.
async function parseShareOptions(body: Record<string, unknown>): Promise<ShareOptions | string> {
  const options: ShareOptions = {};
  const { password, maxDownloads, expiresIn } = body;
  if (password !== undefined) {
    if (password !== null && typeof password !== "string") return "Invalid password";
    if (typeof password === "string" && password.length > 256) return "Password is too long";
    // Stored hashed, never in plaintext.
    options.password = password ? await bcrypt.hash(password, 10) : null;
  }
  if (maxDownloads !== undefined) {
    if (maxDownloads === null || maxDownloads === "" || maxDownloads === 0) {
      options.maxDownloads = null;
    } else {
      const value = Number(maxDownloads);
      if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) return "Invalid download limit";
      options.maxDownloads = value;
    }
  }
  if (expiresIn !== undefined) {
    if (expiresIn === null || expiresIn === "" || expiresIn === 0) {
      options.expiresAt = null;
    } else {
      const seconds = Number(expiresIn);
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_EXPIRY_SECONDS) return "Invalid expiry";
      options.expiresAt = new Date(Date.now() + seconds * 1000);
    }
  }
  return options;
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const fileId = body?.fileId;

    if (!fileId || typeof fileId !== "string") {
      return NextResponse.json(
        { error: "File ID is required" },
        { status: 400 }
      );
    }

    const options = await parseShareOptions(body);
    if (typeof options === "string") {
      return NextResponse.json({ error: options }, { status: 400 });
    }

    // Verify file belongs to user
    const file = await prisma.file.findFirst({
      where: { id: fileId, userId: session.user.id },
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const baseUrl = process.env.NEXTAUTH_URL 
      ? new URL(process.env.NEXTAUTH_URL).origin 
      : new URL(request.url).origin;

    // Check if an active (non-expired, not used up) share link already exists
    // for this file. A request with its own settings always gets a new link.
    const requestedSettings = Object.values(options).some((value) => value != null);
    const activeLinks = requestedSettings ? [] : await prisma.shareLink.findMany({
      where: {
        fileId,
        userId: session.user.id,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
      orderBy: { createdAt: "desc" },
    });
    const existingLink = activeLinks.find((link) => link.maxDownloads === null || link.downloadCount < link.maxDownloads);

    if (existingLink) {
      const shareUrl = `${baseUrl}/share/${existingLink.shortId}/${encodeURIComponent(file.name)}`;
      return NextResponse.json(
        {
          id: existingLink.id,
          shortId: existingLink.shortId,
          url: shareUrl,
          expiresAt: existingLink.expiresAt,
          createdAt: existingLink.createdAt,
          hasPassword: !!existingLink.password,
          maxDownloads: existingLink.maxDownloads,
          downloadCount: existingLink.downloadCount,
          reused: true,
        },
        { status: 200 }
      );
    }

    const shortId = nanoid(12);

    const shareLink = await prisma.shareLink.create({
      data: {
        shortId,
        fileId,
        userId: session.user.id,
        expiresAt: options.expiresAt ?? null,
        password: options.password ?? null,
        maxDownloads: options.maxDownloads ?? null,
      },
    });

    const shareUrl = `${baseUrl}/share/${shortId}/${encodeURIComponent(file.name)}`;

    return NextResponse.json(
      {
        id: shareLink.id,
        shortId,
        url: shareUrl,
        expiresAt: shareLink.expiresAt,
        createdAt: shareLink.createdAt,
        hasPassword: !!shareLink.password,
        maxDownloads: shareLink.maxDownloads,
        downloadCount: shareLink.downloadCount,
        reused: false,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create share link error:", error);
    return NextResponse.json(
      { error: "Failed to create share link" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const shareLinks = await prisma.shareLink.findMany({
      where: { userId: session.user.id },
      include: {
        file: {
          select: { name: true, mimeType: true, size: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formattedLinks = shareLinks.map((link) => ({
      ...link,
      hasPassword: !!link.password,
      password: undefined,
      file: {
        ...link.file,
        size: link.file.size.toString(),
      },
    }));

    return NextResponse.json({ shareLinks: formattedLinks });
  } catch (error) {
    console.error("List share links error:", error);
    return NextResponse.json(
      { error: "Failed to list share links" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const id = body?.id;

    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Link ID is required" }, { status: 400 });
    }

    const link = await prisma.shareLink.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!link) {
      return NextResponse.json({ error: "Share link not found" }, { status: 404 });
    }

    const options = await parseShareOptions(body);
    if (typeof options === "string") {
      return NextResponse.json({ error: options }, { status: 400 });
    }
    const updateData: ShareOptions = { ...options };
    if (body.removePassword) updateData.password = null;

    const updated = await prisma.shareLink.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({
      id: updated.id,
      expiresAt: updated.expiresAt,
      hasPassword: !!updated.password,
      maxDownloads: updated.maxDownloads,
      downloadCount: updated.downloadCount,
    });
  } catch (error) {
    console.error("Update share link error:", error);
    return NextResponse.json(
      { error: "Failed to update share link" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const linkId = searchParams.get("id");

    if (!linkId) {
      return NextResponse.json({ error: "Link ID is required" }, { status: 400 });
    }

    const link = await prisma.shareLink.findFirst({
      where: { id: linkId, userId: session.user.id },
    });

    if (!link) {
      return NextResponse.json({ error: "Share link not found" }, { status: 404 });
    }

    await prisma.shareLink.delete({ where: { id: linkId } });

    return NextResponse.json({ message: "Share link removed" });
  } catch (error) {
    console.error("Delete share link error:", error);
    return NextResponse.json(
      { error: "Failed to delete share link" },
      { status: 500 }
    );
  }
}
