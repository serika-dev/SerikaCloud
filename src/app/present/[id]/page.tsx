"use client";

import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { SessionProvider } from "next-auth/react";
import { toast } from "sonner";
import { PresentationEditor } from "@/components/present/presentation-editor";
import type { PresentationData } from "@/components/present/types";

function EditorPage({ id }: { id: string }) {
  const router = useRouter();
  const [presentation, setPresentation] = useState<PresentationData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/present/${id}`)
      .then((r) => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      })
      .then(setPresentation)
      .catch(() => {
        toast.error("That presentation isn't available");
        router.push("/present");
      })
      .finally(() => setLoading(false));
  }, [id, router]);

  if (loading) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b border-white/[0.06]" />
        <div className="h-11 border-b border-white/[0.06]" />
        <div className="flex flex-1">
          <div className="hidden w-60 space-y-3 border-e border-white/[0.06] p-3 md:block">
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-video rounded-md bg-white/[0.03]" />
            ))}
          </div>
          <div className="grid flex-1 place-items-center bg-[#070708] p-8">
            <div className="aspect-video w-full max-w-4xl rounded bg-white/[0.03]" />
          </div>
        </div>
      </div>
    );
  }

  if (!presentation) return null;

  return <PresentationEditor presentation={presentation} onUpdate={setPresentation} />;
}

export default function PresentEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <SessionProvider>
      <EditorPage id={id} />
    </SessionProvider>
  );
}
