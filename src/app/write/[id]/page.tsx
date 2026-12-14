"use client";

import { useEffect, useState, useCallback, useRef, use } from "react";
import { useRouter } from "next/navigation";
import { SessionProvider } from "next-auth/react";
import { DocumentEditor } from "@/components/docs/document-editor";
import { toast } from "sonner";

interface DocumentData {
  id: string;
  title: string;
  content: any;
  shareId?: string | null;
  updatedAt: string;
}

function DocEditorPage({ id }: { id: string }) {
  const router = useRouter();
  const [doc, setDoc] = useState<DocumentData | null>(null);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/docs/${id}`)
      .then((r) => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      })
      .then((data) => {
        setDoc(data);
        setTitle(data.title);
      })
      .catch(() => {
        toast.error("That document isn't available");
        router.push("/write");
      })
      .finally(() => setLoading(false));
  }, [id, router]);

  // Keep the tab title in step with the document
  useEffect(() => {
    if (doc) document.title = `${title.trim() || "Untitled Document"} | Docs`;
  }, [doc, title]);

  // Edits waiting to be sent; only one PATCH is in flight at a time so an older
  // request can never land after (and overwrite) a newer one.
  const pendingRef = useRef<{ content?: any; title?: string }>({});
  const inFlightRef = useRef<Promise<void> | null>(null);

  const runSaves = useCallback(async () => {
    setSaving(true);
    try {
      while (pendingRef.current.content !== undefined || pendingRef.current.title !== undefined) {
        const body = pendingRef.current;
        pendingRef.current = {};
        try {
          const res = await fetch(`/api/docs/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          if (!res.ok) throw new Error(`Save failed (${res.status})`);
          setSaveFailed(false);
        } catch (err) {
          // Keep the unsaved fields unless newer edits have replaced them
          pendingRef.current = { ...body, ...pendingRef.current };
          throw err;
        }
      }
    } finally {
      setSaving(false);
    }
  }, [id]);

  const save = useCallback(
    (content?: any, newTitle?: string): Promise<void> => {
      if (content !== undefined) pendingRef.current.content = content;
      if (newTitle !== undefined) pendingRef.current.title = newTitle;
      if (!inFlightRef.current) {
        const run: Promise<void> = runSaves()
          .catch(() => {
            setSaveFailed(true);
            toast.error("Couldn't save your changes. They'll be sent with your next edit.");
          })
          .finally(() => {
            if (inFlightRef.current === run) inFlightRef.current = null;
          });
        inFlightRef.current = run;
      }
      return inFlightRef.current;
    },
    [runSaves]
  );

  // Warn before closing the tab while changes are still unsaved
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const p = pendingRef.current;
      if (inFlightRef.current || p.content !== undefined || p.title !== undefined) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // The save queue sends only the newest title, however fast you type
  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    save(undefined, newTitle);
  };

  if (loading) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b border-white/[0.06]" />
        <div className="h-11 border-b border-white/[0.06]" />
        <div className="flex-1 bg-[#070708] px-6 py-10">
          <div className="mx-auto h-full max-w-[832px] rounded-lg border border-white/[0.05] bg-[#0f0f12] px-[88px] py-[80px]">
            <div className="h-9 w-1/2 rounded bg-white/[0.05]" />
            <div className="mt-8 space-y-3">
              <div className="h-3.5 w-full rounded bg-white/[0.03]" />
              <div className="h-3.5 w-11/12 rounded bg-white/[0.03]" />
              <div className="h-3.5 w-4/5 rounded bg-white/[0.03]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!doc) return null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden print:block print:overflow-visible">
      <DocumentEditor
        documentId={id}
        title={title}
        onTitleChange={handleTitleChange}
        initialContent={doc.content}
        initialShareId={doc.shareId}
        onSave={save}
        saving={saving}
        saveFailed={saveFailed}
      />
    </div>
  );
}

export default function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <SessionProvider>
      <DocEditorPage id={id} />
    </SessionProvider>
  );
}
