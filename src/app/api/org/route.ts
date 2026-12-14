import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isUniqueConstraintError, readJsonBody, requireOrgRole } from "@/lib/org";

// GET — List user's organizations
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const memberships = await prisma.orgMember.findMany({
    where: { userId: session.user.id },
    include: {
      org: {
        include: {
          _count: { select: { members: true, domains: true, groups: true } },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });

  return NextResponse.json({
    organizations: memberships.map((m) => ({
      ...m.org,
      role: m.role,
      title: m.title,
      memberCount: m.org._count.members,
      domainCount: m.org._count.domains,
      groupCount: m.org._count.groups,
    })),
  });
}

// POST — Create a new organization
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  const { name, slug, description } = body || {};

  if (!name || !slug || typeof name !== "string" || typeof slug !== "string" || !name.trim()) {
    return NextResponse.json({ error: "Name and slug are required" }, { status: 400 });
  }
  if (description != null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }

  // Validate slug format
  const cleanSlug = slug.toLowerCase().trim();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(cleanSlug)) {
    return NextResponse.json(
      { error: "Invalid slug. Use 3-40 characters: lowercase letters, numbers, hyphens." },
      { status: 400 }
    );
  }

  // Reserved slugs
  const reserved = ["admin", "api", "app", "www", "mail", "cloud", "write", "present", "system", "support", "help"];
  if (reserved.includes(cleanSlug)) {
    return NextResponse.json({ error: "This slug is reserved" }, { status: 409 });
  }

  // Check if slug is taken
  const existing = await prisma.organization.findUnique({ where: { slug: cleanSlug } });
  if (existing) {
    return NextResponse.json({ error: "This slug is already taken" }, { status: 409 });
  }

  let org;
  try {
    org = await prisma.organization.create({
      data: {
        name: name.trim().slice(0, 100),
        slug: cleanSlug,
        description: description?.trim().slice(0, 1000) || null,
        members: {
          create: {
            userId: session.user.id,
            role: "OWNER",
          },
        },
      },
      include: {
        members: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ error: "This slug is already taken" }, { status: 409 });
    }
    throw error;
  }

  return NextResponse.json({ organization: org }, { status: 201 });
}

// PATCH — Update organization details (admin+)
export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  const { orgId, name, description, avatarUrl } = body || {};
  if (!orgId || typeof orgId !== "string") {
    return NextResponse.json({ error: "orgId required" }, { status: 400 });
  }

  const membership = await requireOrgRole(session.user.id, orgId, "ADMIN");
  if (!membership) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  if (name !== undefined && (typeof name !== "string" || !name.trim())) {
    return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }
  // Only http(s) image URLs (no javascript:/data: payloads)
  if (
    avatarUrl !== undefined &&
    avatarUrl !== null &&
    avatarUrl !== "" &&
    (typeof avatarUrl !== "string" || !/^https?:\/\/[^\s]+$/i.test(avatarUrl) || avatarUrl.length > 2048)
  ) {
    return NextResponse.json({ error: "Invalid avatar URL" }, { status: 400 });
  }

  const updated = await prisma.organization.update({
    where: { id: orgId },
    data: {
      ...(name !== undefined && { name: name.trim().slice(0, 100) }),
      ...(description !== undefined && { description: description?.trim().slice(0, 1000) || null }),
      ...(avatarUrl !== undefined && { avatarUrl: avatarUrl || null }),
    },
  });

  return NextResponse.json({ organization: updated });
}

// DELETE — Delete organization (owner only)
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get("orgId");
  if (!orgId) {
    return NextResponse.json({ error: "orgId required" }, { status: 400 });
  }

  const membership = await requireOrgRole(session.user.id, orgId, "OWNER");

  if (!membership) {
    return NextResponse.json({ error: "Only the owner can delete an organization" }, { status: 403 });
  }

  await prisma.organization.delete({ where: { id: orgId } });

  return NextResponse.json({ success: true });
}
