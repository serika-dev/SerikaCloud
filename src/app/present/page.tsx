"use client";

import { Presentation } from "lucide-react";
import { ItemLibrary, type LibraryItem } from "@/components/shared/item-library";

interface PresentationItem extends LibraryItem {
  _count?: { slides: number };
  slides?: { id: string; background: string }[];
}

export default function PresentPage() {
  return (
    <ItemLibrary<PresentationItem>
      app="present"
      title="Presentations"
      noun={{ one: "presentation", many: "presentations" }}
      apiBase="/api/present"
      routeBase="/present"
      newTitle="Untitled Presentation"
      emptyHint="Make a deck, add slides, and present it full screen."
      icon={<Presentation />}
      aspect="aspect-video"
      preview={(p) => (
        <div
          className="grid h-full place-items-center"
          style={{ backgroundColor: p.slides?.[0]?.background || "#000000" }}
        >
          <Presentation className="size-8 text-white/20" />
        </div>
      )}
      detail={(p) => {
        const n = p._count?.slides ?? 0;
        return `${n} ${n === 1 ? "slide" : "slides"}`;
      }}
    />
  );
}
