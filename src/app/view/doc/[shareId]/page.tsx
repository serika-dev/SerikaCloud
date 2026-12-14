import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { JSONContent } from "@tiptap/react";
import { prisma } from "@/lib/db";
import { Wordmark } from "@/components/brand";
import { DocumentViewer } from "@/components/docs/document-viewer";

export const dynamic = "force-dynamic";

async function load(shareId: string) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(shareId)) return null;
  return prisma.document.findUnique({ where: { shareId }, select: { title: true, content: true, updatedAt: true } });
}

export async function generateMetadata({ params }: { params: Promise<{ shareId: string }> }): Promise<Metadata> {
  const doc = await load((await params).shareId);
  return { title: doc?.title || "Document", robots: { index: false, follow: false } };
}

/** A document shared with "Anyone with the link" (read only). */
export default async function SharedDocPage({ params }: { params: Promise<{ shareId: string }> }) {
  const doc = await load((await params).shareId);
  if (!doc) notFound();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center border-b border-border px-4 sm:px-6">
        <Wordmark app="write" className="text-lg" />
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 md:px-8 md:py-12">
        <h1 className="text-4xl font-black uppercase italic leading-[0.95] tracking-tighter md:text-6xl">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Shared document · updated {doc.updatedAt.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}
        </p>
        <article className="mt-10">
          <DocumentViewer content={(doc.content as JSONContent | null) ?? null} />
        </article>
      </main>
    </div>
  );
}
