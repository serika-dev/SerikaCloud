import type { CSSProperties } from "react";

export interface ViewSlideElement {
  id: string;
  type: "text" | "image" | "shape";
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: string;
  color?: string;
  backgroundColor?: string;
  borderRadius?: number;
  src?: string;
}

const SAFE_IMG = /^(data:image\/(png|jpe?g|gif|webp);|\/api\/files\/|https:\/\/)/i;

/**
 * One slide, drawn to fit its 16:9 box (positions are percentages; font sizes scale
 * with the box like they do full screen in present mode).
 */
export function SlideView({ background, elements }: { background: string; elements: ViewSlideElement[] }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden [container-type:inline-size]" style={{ backgroundColor: background || "#000" }}>
      {elements.map((el) => {
        const box: CSSProperties = {
          left: `${el.x}%`,
          top: `${el.y}%`,
          width: `${el.width}%`,
          height: `${el.height}%`,
          backgroundColor: el.type === "shape" ? el.backgroundColor || "#7c3aed" : el.backgroundColor || "transparent",
          borderRadius: el.borderRadius ? `${el.borderRadius}px` : undefined,
        };
        return (
          <div key={el.id} className="absolute" style={box}>
            {el.type === "text" && (
              <div
                className="flex h-full w-full items-center overflow-hidden p-[0.5cqw]"
                style={{
                  fontSize: `${((el.fontSize || 24) * 2 * 100) / 1920}cqw`,
                  fontWeight: el.fontWeight || "normal",
                  textAlign: (el.textAlign as CSSProperties["textAlign"]) || "center",
                  color: el.color || "#ffffff",
                  justifyContent: el.textAlign === "center" ? "center" : el.textAlign === "right" ? "flex-end" : "flex-start",
                  lineHeight: 1.3,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {el.content}
              </div>
            )}
            {el.type === "image" && el.src && SAFE_IMG.test(el.src) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={el.src} alt="" className="h-full w-full object-contain" draggable={false} />
            )}
          </div>
        );
      })}
    </div>
  );
}
