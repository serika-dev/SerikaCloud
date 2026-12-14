"use client";

import { toast } from "sonner";

import { moveItem, readDragItem } from "@/lib/move-client";

import * as React from "react";
import { FileActions } from "./file-actions";
import { formatBytes, getFileIcon } from "@/lib/utils";
import { format } from "date-fns";
import {
  File,
  Image,
  Video,
  Music,
  FileText,
  Sheet,
  Archive,
  Code,
  Folder,
  Presentation,
} from "lucide-react";
import { AudioMetadata, extractAudioMetadata } from "@/lib/audio-metadata";

const iconMap: Record<string, React.ElementType> = {
  file: File,
  image: Image,
  video: Video,
  music: Music,
  "file-text": FileText,
  sheet: Sheet,
  archive: Archive,
  code: Code,
  presentation: Presentation,
};

interface FileCardProps {
  file: {
    id: string;
    name: string;
    mimeType: string;
    size: number;
    createdAt: string;
  };
  onPreview: () => void;
  onShare: () => void;
  onRefresh: () => void;
}

export function FileCard({ file, onPreview, onShare, onRefresh }: FileCardProps) {
  const iconName = getFileIcon(file.mimeType);
  const IconComponent = iconMap[iconName] || File;

  const isImage = file.mimeType.startsWith("image/");
  const isVideo = file.mimeType.startsWith("video/");
  const isAudio = file.mimeType.startsWith("audio/");
  const [audioMetadata, setAudioMetadata] = React.useState<AudioMetadata | null>(null);
  
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [isHovered, setIsHovered] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let currentPictureUrl: string | undefined;

    if (isAudio) {
      const url = `/api/files/${file.id}/${encodeURIComponent(file.name)}`;
      extractAudioMetadata(url).then((data) => {
        if (active && data) {
          setAudioMetadata(data);
          currentPictureUrl = data.picture;
        }
      });
    }
    return () => {
      active = false;
      if (currentPictureUrl) {
        URL.revokeObjectURL(currentPictureUrl);
      }
    };
  }, [file.id, file.name, isAudio]);

  return (
    <div
      className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.03] transition-colors duration-200 hover:border-white/15 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onPreview}
      role="button"
      tabIndex={0}
      aria-label={`Open ${file.name}`}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onPreview();
        }
      }}
      onMouseEnter={() => {
        setIsHovered(true);
        videoRef.current?.play().catch(() => {});
      }}
      onMouseLeave={() => {
        setIsHovered(false);
        if (videoRef.current) {
          videoRef.current.pause();
          videoRef.current.currentTime = 0;
        }
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/json', JSON.stringify({ type: 'file', id: file.id }));
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      {/* Thumbnail / Icon area */}
      <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-black/40">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/files/${file.id}/${encodeURIComponent(file.name)}`}
              alt={file.name}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              loading="lazy"
            />
          ) : isVideo ? (
            <video
              ref={videoRef}
              src={`/api/files/${file.id}/${encodeURIComponent(file.name)}#t=0.1`}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              muted
              playsInline
              preload="metadata"
            />
          ) : isAudio ? (
            <div className="w-full h-full flex items-center justify-center relative">
              {audioMetadata?.picture ? (
                <>
                   {/* Blurred album art backdrop */}
                  <img 
                    src={audioMetadata.picture} 
                    alt="" 
                    className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-40 scale-150" 
                  />
                  <img 
                    src={audioMetadata.picture} 
                    alt="Album art" 
                    className="relative z-10 h-24 w-24 rounded-md border border-white/10 shadow-2xl transition-transform duration-300 group-hover:scale-105" 
                  />
                </>
              ) : (
                <div className="grid size-14 place-items-center rounded-md bg-primary/10">
                  <Music className="size-7 text-violet" />
                </div>
              )}
            </div>
          ) : (
            <div className="grid size-14 place-items-center rounded-md bg-white/5">
              <IconComponent className="size-7 text-muted-foreground transition-colors group-hover:text-foreground" />
            </div>
          )}

        </div>

      {/* File info */}
      <div className="flex flex-1 flex-col justify-center gap-1 border-t border-white/[0.06] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex-1 truncate text-sm font-semibold leading-tight" title={file.name}>
            {file.name}
          </p>
          <div onClick={(e) => e.stopPropagation()} className="shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <FileActions
              type="file"
              id={file.id}
              name={file.name}
              onPreview={onPreview}
              onShare={onShare}
              onRefresh={onRefresh}
            />
          </div>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1.5">{formatBytes(file.size)}</span>
          <span>{format(new Date(file.createdAt), "MMM d")}</span>
        </div>
      </div>
    </div>
  );
}

interface FolderCardProps {
  folder: {
    id: string;
    name: string;
    _count?: { files: number; children: number };
  };
  onClick: () => void;
  onRefresh: () => void;
}

export function FolderCard({ folder, onClick, onRefresh }: FolderCardProps) {
  const itemCount = (folder._count?.files || 0) + (folder._count?.children || 0);

  return (
    <div
      className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.03] transition-colors duration-200 hover:border-white/15 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`Open folder ${folder.name}`}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/json', JSON.stringify({ type: 'folder', id: folder.id }));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDragEnter={(e) => {
        e.currentTarget.classList.add("ring-2", "ring-primary");
      }}
      onDragLeave={(e) => {
        e.currentTarget.classList.remove("ring-2", "ring-primary");
      }}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.classList.remove("ring-2", "ring-primary");
        try {
          const item = readDragItem(e);
          if (!item || item.id === folder.id) return;
          await moveItem(item.type, item.id, folder.id);
          toast.success("Moved");
          await onRefresh();
        } catch (err) {
          toast.error((err as Error).message);
        }
      }}
    >
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-black/40">
        
        <div className="grid size-16 place-items-center rounded-md bg-primary/10 transition-colors group-hover:bg-primary/15">
          <Folder className="size-8 fill-primary/20 text-violet" />
        </div>


      </div>

      {/* Folder info */}
      <div className="flex flex-1 flex-col justify-center gap-1 border-t border-white/[0.06] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex-1 truncate text-sm font-semibold leading-tight" title={folder.name}>
            {folder.name}
          </p>
          <div onClick={(e) => e.stopPropagation()} className="shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <FileActions
              type="folder"
              id={folder.id}
              name={folder.name}
              onRefresh={onRefresh}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </p>
      </div>
    </div>
  );
}
