"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FolderPlus, Upload } from "lucide-react";
import { toast } from "sonner";

import { Breadcrumbs } from "@/components/files/breadcrumbs";
import { SearchBar } from "@/components/files/search-bar";
import { ViewToggle } from "@/components/files/view-toggle";
import { FileGrid } from "@/components/files/file-grid";
import { FileList } from "@/components/files/file-list";
import { FilePreview } from "@/components/files/file-preview";
import { ShareDialog } from "@/components/files/share-dialog";
import { NewFolderDialog } from "@/components/files/new-folder-dialog";
import { UploadZone } from "@/components/files/upload-zone";
import { PageHeader } from "@/components/brand";
import { moveItem } from "@/lib/move-client";

interface FileData {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

interface FolderData {
  id: string;
  name: string;
  createdAt: string;
  _count?: { files: number; children: number };
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

export function FileBrowser({ folderId, isRecent = false }: { folderId: string | null; isRecent?: boolean }) {
  const router = useRouter();
  const [files, setFiles] = useState<FileData[]>([]);
  const [folders, setFolders] = useState<FolderData[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [viewLoaded, setViewLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileData | null>(null);
  const [shareFile, setShareFile] = useState<FileData | null>(null);

  const fetchUserViewPreference = useCallback(async () => {
    try {
      const res = await fetch("/api/user");
      if (res.ok) {
        const data = await res.json();
        if (data.viewPreference === "grid" || data.viewPreference === "list") {
          setView(data.viewPreference);
        }
      }
    } catch (e) {}
    setViewLoaded(true);
  }, []);

  const handleViewChange = async (newView: "grid" | "list") => {
    setView(newView);
    try {
      await fetch("/api/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewPreference: newView }),
      });
    } catch (e) {}
  };

  // Only the latest request may update the list (fast typing in search, quick folder hops).
  const requestSeq = useRef(0);

  const fetchFiles = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const params = new URLSearchParams();
      if (folderId) params.set("folderId", folderId);
      if (searchQuery) params.set("search", searchQuery);
      if (isRecent) params.set("recent", "true");

      const res = await fetch(`/api/files?${params}`);
      if (!res.ok) throw new Error("Failed to fetch files");

      const data = await res.json();
      if (seq !== requestSeq.current) return;
      setFiles(Array.isArray(data.files) ? data.files : []);
      setFolders(Array.isArray(data.folders) ? data.folders : []);
    } catch {
      if (seq === requestSeq.current) toast.error("Failed to load files");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [folderId, searchQuery, isRecent]);

  const fetchBreadcrumbs = useCallback(async () => {
    if (!folderId || isRecent) {
      setBreadcrumbs([]);
      return;
    }
    try {
      const res = await fetch(`/api/folders/breadcrumbs?folderId=${encodeURIComponent(folderId)}`);
      const data = res.ok ? await res.json() : null;
      setBreadcrumbs(Array.isArray(data?.breadcrumbs) ? data.breadcrumbs : []);
    } catch {
      setBreadcrumbs([]);
    }
  }, [folderId, isRecent]);

  useEffect(() => {
    setLoading(true);
    fetchFiles();
    fetchBreadcrumbs();
    if (!viewLoaded) fetchUserViewPreference();
  }, [fetchFiles, fetchBreadcrumbs, viewLoaded, fetchUserViewPreference]);

  const handleNavigate = (targetFolderId: string | null) => {
    if (targetFolderId) {
      router.push(`/folder/${targetFolderId}`);
    } else {
      router.push("/");
    }
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setLoading(true);
  };

  const handleRefresh = () => {
    setLoading(true);
    fetchFiles();
    fetchBreadcrumbs();
  };

  const handleDropItem = async (type: string, id: string, targetFolderId: string | null) => {
    if (type !== "file" && type !== "folder") return;
    try {
      await moveItem(type, id, targetFolderId);
      handleRefresh();
      toast.success("Moved");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title={isRecent ? "Recent" : searchQuery ? "Search" : folderId ? breadcrumbs[breadcrumbs.length - 1]?.name || "Folder" : "My Files"}
        meta={
          loading
            ? "\u00a0"
            : isRecent
              ? "Your latest uploads"
              : searchQuery
                ? `${files.length + folders.length} results for “${searchQuery}”`
                : `${folders.length} ${folders.length === 1 ? "folder" : "folders"} · ${files.length} ${files.length === 1 ? "file" : "files"}`
        }
        actions={
          !isRecent && (
            <>
              <Button variant="outline" size="lg" onClick={() => setNewFolderOpen(true)}>
                <FolderPlus className="size-4" />
                New folder
              </Button>
              <Button size="lg" onClick={() => setShowUpload(!showUpload)}>
                <Upload className="size-4" />
                Upload
              </Button>
            </>
          )
        }
      />

      {/* Upload zone */}
      {showUpload && (
        <UploadZone folderId={folderId} onUploadComplete={handleRefresh} />
      )}

      {/* Breadcrumbs + Search + View toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {!isRecent ? <Breadcrumbs items={breadcrumbs} onNavigate={handleNavigate} onDropItem={handleDropItem} /> : <div />}
        <div className="flex items-center gap-2">
          <SearchBar onSearch={handleSearch} />
          <ViewToggle view={view} onViewChange={handleViewChange} />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="aspect-[4/3] w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : view === "grid" ? (
        <FileGrid
          files={files}
          folders={folders}
          onFilePreview={(file) => setPreviewFile(file)}
          onFileShare={(file) => setShareFile(file)}
          onFolderClick={handleNavigate}
          onRefresh={handleRefresh}
        />
      ) : (
        <FileList
          files={files}
          folders={folders}
          onFilePreview={(file) => setPreviewFile(file)}
          onFileShare={(file) => setShareFile(file)}
          onFolderClick={handleNavigate}
          onRefresh={handleRefresh}
        />
      )}

      {/* Dialogs */}
      <FilePreview
        open={!!previewFile}
        onOpenChange={(open) => !open && setPreviewFile(null)}
        file={previewFile}
      />
      {shareFile && (
        <ShareDialog
          open={!!shareFile}
          onOpenChange={(open) => !open && setShareFile(null)}
          fileId={shareFile.id}
          fileName={shareFile.name}
        />
      )}
      <NewFolderDialog
        open={newFolderOpen}
        onOpenChange={setNewFolderOpen}
        parentId={folderId}
        onCreated={handleRefresh}
      />
    </div>
  );
}
