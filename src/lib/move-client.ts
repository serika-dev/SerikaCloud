/**
 * Moves a file or folder (drag and drop in the file browser). Files are patched on
 * /api/files/<id>/<name>: the route is a catch-all and needs a name segment.
 */
export async function moveItem(type: "file" | "folder", id: string, targetFolderId: string | null, name = "file") {
  if (type === "folder" && id === targetFolderId) return;
  const url = type === "file" ? `/api/files/${id}/${encodeURIComponent(name)}` : `/api/folders/${id}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(type === "file" ? { folderId: targetFolderId } : { parentId: targetFolderId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || "Couldn't move that item");
  }
}

/** Reads the drag payload set by file and folder cards. */
export function readDragItem(e: { dataTransfer: DataTransfer }): { type: "file" | "folder"; id: string } | null {
  try {
    const data = JSON.parse(e.dataTransfer.getData("application/json"));
    if ((data?.type === "file" || data?.type === "folder") && typeof data.id === "string") return data;
  } catch {
    // not one of ours (e.g. files dragged in from the desktop)
  }
  return null;
}
