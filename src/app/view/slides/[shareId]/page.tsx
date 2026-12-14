import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { Wordmark } from "@/components/brand";
import { SlideView, type ViewSlideElement } from "@/components/present/slide-view";

export const dynamic = "force-dynamic";

async function load(shareId: string) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(shareId)) return null;
  return prisma.presentation.findUnique({
    where: { shareId },
    select: { title: true, updatedAt: true, slides: { orderBy: { order: "asc" }, select: { id: true, content: true, background: true } } },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ shareId: string }> }): Promise<Metadata> {
  const pres = await load((await params).shareId);
  return { title: pres?.title || "Presentation", robots: { index: false, follow: false } };
}

/** A presentation shared with "Anyone with the link" (read only). */
export default async function SharedSlidesPage({ params }: { params: Promise<{ shareId: string }> }) {
  const pres = await load((await params).shareId);
  if (!pres) notFound();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center border-b border-border px-4 sm:px-6">
        <Wordmark app="present" className="text-lg" />
      </header>
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 md:px-8 md:py-12">
        <div>
          <h1 className="text-4xl font-black uppercase italic leading-[0.95] tracking-tighter md:text-6xl">{pres.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground tabular-nums">
            {pres.slides.length} {pres.slides.length === 1 ? "slide" : "slides"} · shared presentation
          </p>
        </div>
        <ol className="space-y-6">
          {pres.slides.map((slide, i) => {
            const content = slide.content as { elements?: ViewSlideElement[] } | null;
            return (
              <li key={slide.id} className="overflow-hidden rounded-lg border border-white/[0.08]">
                <SlideView background={slide.background} elements={Array.isArray(content?.elements) ? content.elements : []} />
                <p className="border-t border-white/[0.06] px-3 py-2 text-xs text-muted-foreground tabular-nums">Slide {i + 1}</p>
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}
