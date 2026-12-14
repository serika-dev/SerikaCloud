import type { PreviewBlock } from "@/lib/doc-preview";
import { cn } from "@/lib/utils";

/** A document's first lines on a small page, for cards and rows. */
export function DocThumb({ blocks, className }: { blocks?: PreviewBlock[]; className?: string }) {
  return (
    <div className={cn("h-full w-full overflow-hidden bg-[#0e0e11] px-[9%] pt-[9%] [container-type:inline-size]", className)}>
      {blocks && blocks.length > 0 ? (
        <div className="space-y-[2.2cqw] text-[5.2cqw] leading-[1.45] text-white/45">
          {blocks.map((b, i) => (
            <p
              key={i}
              className={cn(
                "line-clamp-3 break-words",
                b.kind === "h1" && "text-[9cqw] font-extrabold leading-[1.1] tracking-tight text-white/90",
                b.kind === "h2" && "pt-[1cqw] text-[6.6cqw] font-bold text-white/75",
                b.kind === "h3" && "text-[5.8cqw] font-semibold text-white/70",
                b.kind === "li" && "ps-[5cqw] before:-ms-[4cqw] before:me-[1.6cqw] before:text-violet before:content-['•']",
                b.kind === "q" && "border-s-[0.8cqw] border-violet/60 ps-[3cqw] italic",
              )}
            >
              {b.text}
            </p>
          ))}
        </div>
      ) : (
        <div className="space-y-[3cqw] pt-[2cqw]">
          <div className="h-[3.4cqw] w-2/3 rounded-sm bg-white/[0.09]" />
          <div className="h-[2.2cqw] w-full rounded-sm bg-white/[0.04]" />
          <div className="h-[2.2cqw] w-11/12 rounded-sm bg-white/[0.04]" />
          <div className="h-[2.2cqw] w-4/5 rounded-sm bg-white/[0.04]" />
        </div>
      )}
    </div>
  );
}
