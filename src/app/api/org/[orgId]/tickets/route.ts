import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireOrgRole, createWithNextTicketNumber, readJsonBody } from "@/lib/org";

const STATUSES = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

function parseDueDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

// GET — List tickets with filters
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "MEMBER");
  if (!membership) {
    return NextResponse.json({ error: "Not a member" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const priority = searchParams.get("priority");
  const assigneeId = searchParams.get("assigneeId");
  const search = searchParams.get("search");
  const page = Math.max(parseInt(searchParams.get("page") || "1") || 1, 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "25") || 25, 1), 50);

  if ((status && !STATUSES.includes(status)) || (priority && !PRIORITIES.includes(priority))) {
    return NextResponse.json({ error: "Invalid status or priority filter" }, { status: 400 });
  }

  const where: any = { orgId };
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (assigneeId) where.assigneeId = assigneeId === "unassigned" ? null : assigneeId;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const [tickets, total] = await Promise.all([
    prisma.ticket.findMany({
      where,
      include: {
        creator: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
        _count: { select: { messages: true } },
      },
      orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.ticket.count({ where }),
  ]);

  // Stats
  const stats = await prisma.ticket.groupBy({
    by: ["status"],
    where: { orgId },
    _count: { id: true },
  });
  const statusCounts = Object.fromEntries(stats.map((s) => [s.status, s._count.id]));

  return NextResponse.json({
    tickets,
    total,
    page,
    totalPages: Math.ceil(total / limit),
    stats: statusCounts,
  });
}

// POST — Create a ticket
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "MEMBER");
  if (!membership) {
    return NextResponse.json({ error: "Not a member" }, { status: 403 });
  }

  const body = await readJsonBody(req);
  const { title, description, priority, assigneeId, tags, emailId } = body || {};
  if (!title || typeof title !== "string" || !title.trim()) {
    return NextResponse.json({ error: "Title required" }, { status: 400 });
  }
  if (description != null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }
  if (priority != null && !PRIORITIES.includes(priority)) {
    return NextResponse.json({ error: "Invalid priority" }, { status: 400 });
  }
  if ((assigneeId != null && typeof assigneeId !== "string") || (emailId != null && typeof emailId !== "string")) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const dueDate = parseDueDate(body?.dueDate);
  if (dueDate === undefined && body?.dueDate !== undefined) {
    return NextResponse.json({ error: "Invalid dueDate" }, { status: 400 });
  }

  // Validate assignee is a member
  if (assigneeId) {
    const assigneeMembership = await prisma.orgMember.findUnique({
      where: { orgId_userId: { orgId, userId: assigneeId } },
    });
    if (!assigneeMembership) {
      return NextResponse.json({ error: "Assignee is not a member" }, { status: 400 });
    }
  }

  // Retries when a concurrent create took the same per-org number
  const ticket = await createWithNextTicketNumber(orgId, (number) =>
    prisma.ticket.create({
      data: {
        orgId,
        number,
        title: title.trim(),
        description: description?.trim() || null,
        priority: priority || "MEDIUM",
        creatorId: session.user.id,
        assigneeId: assigneeId || null,
        tags: tags || null,
        emailId: emailId || null,
        dueDate: dueDate ?? null,
      },
      include: {
        creator: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
      },
    })
  );

  return NextResponse.json({ ticket }, { status: 201 });
}

// PATCH — Update ticket
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "MEMBER");
  if (!membership) {
    return NextResponse.json({ error: "Not a member" }, { status: 403 });
  }

  const body = await readJsonBody(req);
  const { ticketId, title, description, status, priority, assigneeId, tags } = body || {};
  if (!ticketId || typeof ticketId !== "string") {
    return NextResponse.json({ error: "ticketId required" }, { status: 400 });
  }
  if (title !== undefined && (typeof title !== "string" || !title.trim())) {
    return NextResponse.json({ error: "Invalid title" }, { status: 400 });
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }
  if (status !== undefined && !STATUSES.includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  if (priority !== undefined && !PRIORITIES.includes(priority)) {
    return NextResponse.json({ error: "Invalid priority" }, { status: 400 });
  }
  const dueDate = parseDueDate(body?.dueDate);
  if (dueDate === undefined && body?.dueDate !== undefined) {
    return NextResponse.json({ error: "Invalid dueDate" }, { status: 400 });
  }

  // Assignee must be a member of this org (as on create)
  if (assigneeId) {
    const assigneeMembership =
      typeof assigneeId === "string"
        ? await prisma.orgMember.findUnique({
            where: { orgId_userId: { orgId, userId: assigneeId } },
          })
        : null;
    if (!assigneeMembership) {
      return NextResponse.json({ error: "Assignee is not a member" }, { status: 400 });
    }
  }

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket || ticket.orgId !== orgId) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  const data: any = {};
  if (title !== undefined) data.title = title.trim();
  if (description !== undefined) data.description = description?.trim() || null;
  if (priority !== undefined) data.priority = priority;
  if (tags !== undefined) data.tags = tags;
  if (dueDate !== undefined) data.dueDate = dueDate;
  if (assigneeId !== undefined) data.assigneeId = assigneeId || null;

  if (status !== undefined) {
    data.status = status;
    if (status === "RESOLVED" && !ticket.resolvedAt) data.resolvedAt = new Date();
    if (status === "CLOSED" && !ticket.closedAt) data.closedAt = new Date();
    if (status === "OPEN" || status === "IN_PROGRESS") {
      data.resolvedAt = null;
      data.closedAt = null;
    }
  }

  const updated = await prisma.ticket.update({
    where: { id: ticketId },
    data,
    include: {
      creator: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true, email: true } },
      _count: { select: { messages: true } },
    },
  });

  return NextResponse.json({ ticket: updated });
}

// DELETE — Delete ticket (admin+)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "ADMIN");
  if (!membership) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const ticketId = searchParams.get("ticketId");
  if (!ticketId) {
    return NextResponse.json({ error: "ticketId required" }, { status: 400 });
  }

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket || ticket.orgId !== orgId) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  await prisma.ticket.delete({ where: { id: ticketId } });
  return NextResponse.json({ success: true });
}
