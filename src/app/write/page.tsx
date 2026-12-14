"use client";

import { FileText } from "lucide-react";
import { ItemLibrary, type LibraryItem } from "@/components/shared/item-library";

export default function DocsPage() {
  return (
    <ItemLibrary<LibraryItem>
      app="write"
      title="Documents"
      noun={{ one: "document", many: "documents" }}
      apiBase="/api/docs"
      routeBase="/write"
      newTitle="Untitled Document"
      emptyHint="Write something new, or import a Word file from inside a document."
      icon={<FileText />}
      preview={() => (
        <div className="flex h-full flex-col gap-2 bg-[#111114] p-5">
          <div className="h-2.5 w-2/3 rounded-sm bg-white/15" />
          <div className="h-1.5 w-full rounded-sm bg-white/[0.07]" />
          <div className="h-1.5 w-11/12 rounded-sm bg-white/[0.07]" />
          <div className="h-1.5 w-4/5 rounded-sm bg-white/[0.07]" />
          <div className="mt-2 h-1.5 w-full rounded-sm bg-white/[0.07]" />
          <div className="h-1.5 w-3/5 rounded-sm bg-white/[0.07]" />
        </div>
      )}
    />
  );
}
