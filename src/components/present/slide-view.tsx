import { memo, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { SlideElement } from "./types";

/** Older callers name the element type this way. */
export type ViewSlideElement = SlideElement;

const SAFE_IMG = /^(data:image\/(png|jpe?g|gif|webp);|\/api\/files\/|https:\/\/)/i;
export const isSafeImage = (src?: string) => !!src && SAFE_IMG.test(src);

/** Points on the 960-wide slide → container-relative units, so a slide scales as one picture. */
export const pt = (n: number) => `${(n * 100) / 960}cqw`;

/** The box of an element: position, size, rotation, opacity. */
export function boxStyle(el: SlideElement): CSSProperties {
  return {
    left: `${el.x}%`,
    top: `${el.y}%`,
    width: `${el.width}%`,
    height: `${el.height}%`,
    opacity: el.opacity ?? 1,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
  };
}

/** How a text element's words look (shared by the static view and the editor's text box). */
export function textStyle(el: SlideElement): CSSProperties {
  return {
    fontSize: pt(el.fontSize || 24),
    fontWeight: el.fontWeight === "bold" ? 700 : el.fontWeight || 400,
    fontStyle: el.italic ? "italic" : undefined,
    fontFamily: el.fontFamily && el.fontFamily !== "inherit" ? el.fontFamily : undefined,
    textAlign: (el.textAlign as CSSProperties["textAlign"]) || "center",
    color: el.color || "#ffffff",
    lineHeight: (el.fontSize || 24) >= 48 ? 1.08 : 1.3,
    letterSpacing: el.fontWeight === "bold" && (el.fontSize || 24) >= 36 ? "-0.02em" : undefined,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  };
}

export const justifyFor = (el: SlideElement) =>
  el.verticalAlign === "top" ? "flex-start" : el.verticalAlign === "bottom" ? "flex-end" : "center";

/** One element's inside, drawn at the slide's scale. */
export function ElementBody({ el, placeholder }: { el: SlideElement; placeholder?: ReactNode }) {
  if (el.type === "text") {
    return (
      <div
        className="flex h-full w-full flex-col overflow-hidden p-[0.6cqw]"
        style={{
          justifyContent: justifyFor(el),
          backgroundColor: el.backgroundColor || undefined,
          borderRadius: el.borderRadius ? pt(el.borderRadius) : undefined,
        }}
      >
        <div style={textStyle(el)}>{el.content || placeholder}</div>
      </div>
    );
  }
  if (el.type === "image") {
    if (isSafeImage(el.src)) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={el.src} alt="" className={cn("h-full w-full", el.fit === "cover" ? "object-cover" : "object-contain")} style={{ borderRadius: el.borderRadius ? pt(el.borderRadius) : undefined }} draggable={false} />;
    }
    return placeholder ? <>{placeholder}</> : null;
  }
  return (
    <div
      className="h-full w-full"
      style={{
        backgroundColor: el.backgroundColor || "#7c3aed",
        borderRadius: el.borderRadius ? (el.borderRadius >= 999 ? "9999px" : pt(el.borderRadius)) : undefined,
        border: el.borderWidth ? `${pt(el.borderWidth)} solid ${el.borderColor || "#ffffff"}` : undefined,
      }}
    />
  );
}

/**
 * One slide, drawn to fit the width of its box at 16:9. Used for thumbnails, the share
 * page and present mode, so a slide looks the same everywhere.
 */
export function SlideView({
  background,
  elements,
  className,
}: {
  background: string;
  elements: SlideElement[];
  className?: string;
}) {
  return (
    <div
      className={cn("relative aspect-video w-full select-none overflow-hidden [container-type:inline-size]", className)}
      style={{ backgroundColor: background || "#000" }}
    >
      {elements.map((el) => (
        <div key={el.id} className="absolute" style={boxStyle(el)}>
          <ElementBody el={el} />
        </div>
      ))}
    </div>
  );
}

/**
 * A slide thumbnail that only redraws when its own look changes (not when another slide,
 * the notes or the title change). Unchanged slides keep the same `elements` array.
 */
export const SlideThumb = memo(function SlideThumb({ background, elements }: { background: string; elements: SlideElement[] }) {
  return <SlideView background={background} elements={elements} />;
});
