import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

async function readJsonObject(req: NextRequest): Promise<Record<string, any> | null> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

// Returns an error message if any provided slide field has the wrong type
function validateSlideFields(body: Record<string, any>): string | null {
  if (
    body.content !== undefined &&
    (body.content === null || typeof body.content !== "object" || Array.isArray(body.content))
  ) {
    return "content must be an object";
  }
  if (body.layout !== undefined && typeof body.layout !== "string") return "layout must be a string";
  if (body.background !== undefined && typeof body.background !== "string") return "background must be a string";
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") return "notes must be a string";
  if (body.order !== undefined && !Number.isInteger(body.order)) return "order must be an integer";
  return null;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = (await readJsonObject(req)) ?? {};
  if (body.content === null) delete body.content; // fall back to the default slide
  const invalid = validateSlideFields(body);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  const presentation = await prisma.presentation.findFirst({
    where: { id, userId: session.user.id },
    include: { slides: { orderBy: { order: "desc" }, take: 1 } },
  });

  if (!presentation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const nextOrder = (presentation.slides[0]?.order ?? -1) + 1;

  const slide = await prisma.slide.create({
    data: {
      presentationId: id,
      order: body.order ?? nextOrder,
      layout: body.layout || "blank",
      background: body.background || "#000000",
      content: body.content || {
        elements: [
          {
            id: "title",
            type: "text",
            x: 10,
            y: 40,
            width: 80,
            height: 15,
            content: "New Slide",
            fontSize: 36,
            fontWeight: "bold",
            textAlign: "center",
            color: "#ffffff",
          },
        ],
      },
      notes: body.notes || null,
    },
  });

  // Update presentation timestamp
  await prisma.presentation.update({
    where: { id },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json(slide);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await readJsonObject(req);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const presentation = await prisma.presentation.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!presentation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!body.slideId || typeof body.slideId !== "string") {
    return NextResponse.json({ error: "slideId required" }, { status: 400 });
  }
  const invalid = validateSlideFields(body);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  // The slide must belong to this (owned) presentation
  const existing = await prisma.slide.findFirst({
    where: { id: body.slideId, presentationId: id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  }

  const slide = await prisma.slide.update({
    where: { id: existing.id },
    data: {
      ...(body.content !== undefined && { content: body.content }),
      ...(body.layout !== undefined && { layout: body.layout }),
      ...(body.background !== undefined && { background: body.background }),
      ...(body.notes !== undefined && { notes: body.notes }),
      ...(body.order !== undefined && { order: body.order }),
    },
  });

  await prisma.presentation.update({
    where: { id },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json(slide);
}

// PUT — reorder slides: { slideIds: string[] } listing every slide of the presentation
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await readJsonObject(req);
  const slideIds = body?.slideIds;
  if (
    !Array.isArray(slideIds) ||
    !slideIds.every((s: unknown) => typeof s === "string") ||
    new Set(slideIds).size !== slideIds.length
  ) {
    return NextResponse.json({ error: "slideIds must be an array of unique ids" }, { status: 400 });
  }

  const presentation = await prisma.presentation.findFirst({
    where: { id, userId: session.user.id },
    include: { slides: { select: { id: true } } },
  });

  if (!presentation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const owned = new Set(presentation.slides.map((s) => s.id));
  if (slideIds.length !== owned.size || !slideIds.every((s: string) => owned.has(s))) {
    return NextResponse.json(
      { error: "slideIds must list exactly the slides of this presentation" },
      { status: 400 }
    );
  }

  await prisma.$transaction([
    ...slideIds.map((slideId: string, order: number) =>
      prisma.slide.updateMany({
        where: { id: slideId, presentationId: id },
        data: { order },
      })
    ),
    prisma.presentation.update({
      where: { id },
      data: { updatedAt: new Date() },
    }),
  ]);

  return NextResponse.json({ success: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const slideId = searchParams.get("slideId");

  if (!slideId) {
    return NextResponse.json({ error: "slideId required" }, { status: 400 });
  }

  const presentation = await prisma.presentation.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!presentation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Scope the delete to this presentation so another user's slide can't be removed
  const { count } = await prisma.slide.deleteMany({
    where: { id: slideId, presentationId: id },
  });
  if (count === 0) {
    return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  }

  await prisma.presentation.update({
    where: { id },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json({ success: true });
}
