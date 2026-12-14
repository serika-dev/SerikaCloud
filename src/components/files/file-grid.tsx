"use client";

import { FolderOpen } from "lucide-react";
import { EmptyState } from "@/components/brand";
import { FileCard, FolderCard } from "./file-card";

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
  _count?: { files: number; children: number };
}

interface FileGridProps {
  files: FileData[];
  folders: FolderData[];
  onFilePreview: (file: FileData) => void;
  onFileShare: (file: FileData) => void;
  onFolderClick: (folderId: string) => void;
  onRefresh: () => void;
}

export function FileGrid({
  files,
  folders,
  onFilePreview,
  onFileShare,
  onFolderClick,
  onRefresh,
}: FileGridProps) {
  if (folders.length === 0 && files.length === 0) {
    return (
      <EmptyState
        icon={<FolderOpen />}
        title="This folder is empty"
        hint="Upload files or make a folder. You can also drop files anywhere in the upload area."
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 md:gap-4">
      {folders.map((folder) => (
        <FolderCard
          key={`folder-${folder.id}`}
          folder={folder}
          onClick={() => onFolderClick(folder.id)}
          onRefresh={onRefresh}
        />
      ))}
      {files.map((file) => (
        <FileCard
          key={`file-${file.id}`}
          file={file}
          onPreview={() => onFilePreview(file)}
          onShare={() => onFileShare(file)}
          onRefresh={onRefresh}
        />
      ))}
    </div>
  );
}
