import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import PptxGenJS from "pptxgenjs";
import { getFileFromB2, bodyToBuffer } from "@/lib/storage";

// RFC 6266 Content-Disposition: ASCII fallback plus UTF-8 filename* so quotes,
// control characters and non-ASCII titles can't break or inject into the header.
function attachmentHeader(title: string, ext: string): string {
  const name = `${(title || "").trim() || "Untitled"}.${ext}`;
  const fallback = name.replace(/[^\x20-\x7e]|["\\%;]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

const MAX_EMBED_BYTES = 25 * 1024 * 1024;
const DATA_IMAGE = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=\s]+)$/i;

// Resolve a slide image to base64 data for pptxgenjs. Only data: URIs and the
// user's own stored files are embedded: handing arbitrary `src` values to
// pptxgenjs would make the server fetch any URL (SSRF) or read local files.
async function resolveImageData(src: string, userId: string): Promise<string | null> {
  const dataMatch = src.match(DATA_IMAGE);
  if (dataMatch) return `${dataMatch[1].toLowerCase()};base64,${dataMatch[2].replace(/\s/g, "")}`;

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(src, "http://localhost").pathname);
  } catch {
    return null;
  }

  let file: { b2Key: string; mimeType: string; size: bigint } | null = null;
  const idMatch = pathname.match(/^\/api\/files\/([^/]+)\//);
  if (idMatch) {
    file = await prisma.file.findFirst({
      where: { id: idMatch[1], userId },
      select: { b2Key: true, mimeType: true, size: true },
    });
  } else {
    // Legacy presigned storage URLs for images uploaded to /serika/images
    const legacyPrefix = `serika/images/${userId}/`;
    const idx = pathname.indexOf(legacyPrefix);
    if (idx >= 0) {
      file = await prisma.file.findFirst({
        where: { b2Key: pathname.slice(idx), userId },
        select: { b2Key: true, mimeType: true, size: true },
      });
    }
  }

  if (!file || !/^image\/(png|jpeg|gif|webp)$/.test(file.mimeType) || file.size > MAX_EMBED_BYTES) {
    return null;
  }
  const res = await getFileFromB2(file.b2Key);
  const buffer = await bodyToBuffer(res.body);
  return `${file.mimeType};base64,${buffer.toString("base64")}`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "sppt";

  const presentation = await prisma.presentation.findFirst({
    where: { id, userId: session.user.id },
    include: { slides: { orderBy: { order: "asc" } } },
  });

  if (!presentation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (format === "sppt") {
    const data = JSON.stringify(
      {
        title: presentation.title,
        theme: presentation.theme,
        slides: presentation.slides.map((s) => ({
          order: s.order,
          content: s.content,
          notes: s.notes,
          layout: s.layout,
          background: s.background,
        })),
        exportedAt: new Date().toISOString(),
        format: "sppt",
        version: 1,
      },
      null,
      2
    );

    return new NextResponse(data, {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": attachmentHeader(presentation.title, "sppt"),
      },
    });
  }

  if (format === "pptx") {
    const pptx = new PptxGenJS();
    pptx.title = presentation.title;
    pptx.layout = "LAYOUT_WIDE";

    for (const slide of presentation.slides) {
      const pptxSlide = pptx.addSlide();

      if (slide.background) {
        pptxSlide.background = { fill: slide.background.replace("#", "") };
      }

      const elements = (slide.content as any)?.elements || [];

      for (const el of elements) {
        const x = (el.x / 100) * 13.33;
        const y = (el.y / 100) * 7.5;
        const w = (el.width / 100) * 13.33;
        const h = (el.height / 100) * 7.5;

        if (el.type === "text") {
          pptxSlide.addText(el.content || "", {
            x,
            y,
            w,
            h,
            fontSize: el.fontSize || 24,
            fontFace: el.fontFamily?.split(",")[0]?.trim() || "Arial",
            bold: el.fontWeight === "bold",
            italic: el.italic === true,
            color: (el.color || "#ffffff").replace("#", ""),
            align:
              el.textAlign === "center"
                ? "center"
                : el.textAlign === "right"
                  ? "right"
                  : "left",
            valign: el.verticalAlign === "top" ? "top" : el.verticalAlign === "bottom" ? "bottom" : "middle",
            ...(typeof el.opacity === "number" && el.opacity < 1 ? { transparency: Math.round((1 - el.opacity) * 100) } : {}),
            ...(el.rotation ? { rotate: el.rotation } : {}),
            wrap: true,
          });
        } else if (el.type === "image" && typeof el.src === "string" && el.src) {
          try {
            const data = await resolveImageData(el.src, session.user.id);
            if (data) pptxSlide.addImage({ data, x, y, w, h });
          } catch {
            // Skip images that can't be loaded
          }
        } else if (el.type === "shape") {
          const isCircle = el.borderRadius && el.borderRadius >= 999;
          pptxSlide.addShape(isCircle ? "ellipse" : "rect", {
            x,
            y,
            w,
            h,
            fill: {
              color: (el.backgroundColor || "#7c3aed").replace("#", ""),
              ...(typeof el.opacity === "number" && el.opacity < 1 ? { transparency: Math.round((1 - el.opacity) * 100) } : {}),
            },
            ...(el.borderWidth ? { line: { color: (el.borderColor || "#ffffff").replace("#", ""), width: el.borderWidth } } : {}),
            ...(el.rotation ? { rotate: el.rotation } : {}),
            rectRadius:
              !isCircle && el.borderRadius ? el.borderRadius / 100 : undefined,
          } as any);
        }
      }

      if (slide.notes) {
        pptxSlide.addNotes(slide.notes);
      }
    }

    const uint8 = (await pptx.write({
      outputType: "uint8array",
    })) as Uint8Array;
    const buffer = Buffer.from(uint8);

    return new NextResponse(buffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": attachmentHeader(presentation.title, "pptx"),
      },
    });
  }

  return NextResponse.json(
    { error: `Unsupported format: ${format}` },
    { status: 400 }
  );
}
