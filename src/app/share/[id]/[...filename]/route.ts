import { timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getFileFromB2, contentDisposition, untrustedContentHeaders } from "@/lib/storage";

// The visitor supplies a link password with HTTP Basic auth (the browser
// prompts for it; any username) or an X-Share-Password header.
function suppliedPassword(req: NextRequest): string | null {
  const header = req.headers.get("x-share-password");
  if (header) return header;
  const authorization = req.headers.get("authorization");
  if (authorization?.startsWith("Basic ")) {
    const decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    return separator === -1 ? decoded : decoded.slice(separator + 1);
  }
  return null;
}

async function passwordMatches(supplied: string, stored: string) {
  if (/^\$2[aby]\$/.test(stored)) return bcrypt.compare(supplied, stored);
  // Links created before passwords were hashed.
  const a = Buffer.from(supplied);
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; filename: string[] }> }
) {
  try {
    const { id } = await ctx.params;

    // Find the share link and file
    const shareLink = await prisma.shareLink.findUnique({
      where: { shortId: id },
      include: { file: true },
    });

    if (!shareLink || !shareLink.file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const file = shareLink.file;

    if (shareLink.expiresAt && shareLink.expiresAt.getTime() <= Date.now()) {
      return NextResponse.json({ error: "This share link has expired" }, { status: 410 });
    }

    if (shareLink.password) {
      const supplied = suppliedPassword(_req);
      if (!supplied || !await passwordMatches(supplied, shareLink.password)) {
        return NextResponse.json({ error: "Password required" }, {
          status: 401,
          headers: { "WWW-Authenticate": 'Basic realm="Shared file", charset="UTF-8"', "Cache-Control": "no-store" },
        });
      }
    }

    const range = _req.headers.get("range") || undefined;

    // A download is a request for the whole file or one starting at byte 0;
    // later range requests (seeking, resumed downloads) continue it and are
    // not counted, but are refused once the limit has been used up. The
    // conditional increment keeps concurrent requests from exceeding the limit.
    const startsDownload = !range || /^bytes=0-/.test(range.trim());
    if (startsDownload) {
      const counted = await prisma.$executeRaw`
        UPDATE "ShareLink" SET "downloadCount" = "downloadCount" + 1
        WHERE "id" = ${shareLink.id}
          AND ("maxDownloads" IS NULL OR "downloadCount" < "maxDownloads")`;
      if (counted === 0) {
        return NextResponse.json({ error: "This share link is no longer available" }, { status: 410 });
      }
    } else if (shareLink.maxDownloads !== null && shareLink.downloadCount >= shareLink.maxDownloads) {
      return NextResponse.json({ error: "This share link is no longer available" }, { status: 410 });
    }

    const storageResponse = await getFileFromB2(file.b2Key, range);

    if (!storageResponse.body) {
      return NextResponse.json({ error: "File data not available" }, { status: 500 });
    }

    const stream = storageResponse.body as ReadableStream;

    // Protected links must not be stored by shared caches (that would bypass
    // the password and download limit); no link should outlive its removal.
    const isProtected = !!shareLink.password || shareLink.maxDownloads !== null || shareLink.expiresAt !== null;
    const contentType = storageResponse.contentType || file.mimeType;
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": contentDisposition("inline", file.name),
      "Cache-Control": isProtected ? "private, no-store" : "private, max-age=3600",
      "Accept-Ranges": "bytes",
      ...untrustedContentHeaders(contentType),
    };
    if (storageResponse.contentLength !== undefined) {
      headers["Content-Length"] = String(storageResponse.contentLength);
    }

    if (storageResponse.contentRange) {
      headers["Content-Range"] = storageResponse.contentRange;
    }

    // Storage ignores malformed or multi-part ranges and returns the whole file.
    return new Response(stream as unknown as BodyInit, {
      status: storageResponse.contentRange ? 206 : 200,
      headers,
    });
  } catch (error: any) {
    if (error.name === "InvalidRange" || error.$metadata?.httpStatusCode === 416) {
      return new Response(null, { status: 416 });
    }
    console.error("Shared download error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve shared file" },
      { status: 500 }
    );
  }
}
