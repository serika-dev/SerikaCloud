import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deleteFileFromB2 } from "@/lib/storage";
import { cleanItemName, lockUserStorage, recalculateStorageUsed } from "@/lib/uploads";

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const userId = session.user.id;

    // Check ownership before touching anything: the traversal below would
    // otherwise collect (and delete) another user's files.
    const folder = await prisma.folder.findFirst({
      where: { id, userId },
    });
    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // Recursive function to get all files in a folder and its children
    const visited = new Set<string>();
    async function getDeepFiles(folderId: string): Promise<{ b2Key: string }[]> {
      if (visited.has(folderId)) return [];
      visited.add(folderId);
      const folder = await prisma.folder.findFirst({
        where: { id: folderId, userId },
        include: {
          files: { select: { b2Key: true } },
          children: {
            select: { id: true },
          },
        },
      });

      if (!folder) return [];

      let files = [...folder.files];
      for (const child of folder.children) {
        const childFiles = await getDeepFiles(child.id);
        files = files.concat(childFiles);
      }
      return files;
    }

    const allFiles = await getDeepFiles(id);

    // Delete the top-level folder (cascades in DB) and recompute the quota from
    // the remaining files, so every removed record is accounted for.
    await prisma.$transaction(async (tx) => {
      await lockUserStorage(tx, userId);
      await tx.folder.deleteMany({ where: { id, userId } });
      await recalculateStorageUsed(tx, userId);
    });

    // Delete all files from storage once their records are gone
    for (const file of allFiles) {
      try {
        await deleteFileFromB2(file.b2Key);
      } catch (e) {
        console.error(`Failed to delete B2 file ${file.b2Key}:`, e);
      }
    }

    return NextResponse.json({ message: "Folder and contents deleted successfully" });
  } catch (error) {
    console.error("Delete folder error:", error);
    return NextResponse.json(
      { error: "Failed to delete folder" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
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
    const { parentId } = body;
    const name = body.name === undefined ? undefined : cleanItemName(body.name);

    if (name === null) {
      return NextResponse.json(
        { error: "Invalid folder name" },
        { status: 400 }
      );
    }
    if (parentId !== undefined && typeof parentId !== "string" && parentId !== null) {
      return NextResponse.json({ error: "Invalid parentId" }, { status: 400 });
    }

    const folder = await prisma.folder.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // Prevent recursive loop (a folder moving into itself)
    if (parentId === id) {
      return NextResponse.json({ error: "Cannot move folder into itself" }, { status: 400 });
    }

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (parentId !== undefined) {
      if (parentId === null) {
        updateData.parentId = null;
      } else {
        const destFolder = await prisma.folder.findFirst({
          where: { id: parentId as string, userId: session.user.id },
        });
        if (!destFolder) return NextResponse.json({ error: "Destination folder not found" }, { status: 404 });
        // Moving a folder into one of its own descendants would detach the
        // subtree into a cycle. Walk up from the destination to the root.
        const seen = new Set<string>();
        let ancestorId: string | null = destFolder.parentId;
        while (ancestorId && !seen.has(ancestorId)) {
          if (ancestorId === id) {
            return NextResponse.json({ error: "Cannot move a folder into one of its subfolders" }, { status: 400 });
          }
          seen.add(ancestorId);
          const ancestor: { parentId: string | null } | null = await prisma.folder.findFirst({
            where: { id: ancestorId, userId: session.user.id },
            select: { parentId: true },
          });
          ancestorId = ancestor?.parentId ?? null;
        }
        updateData.parentId = parentId;
      }
    }

    const updated = await prisma.folder.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Update folder error:", error);
    return NextResponse.json(
      { error: "Failed to update folder" },
      { status: 500 }
    );
  }
}
