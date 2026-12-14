/**
 * A slide is 960 × 540 "points" (16:9). Element positions and sizes are percentages of
 * the slide; font sizes are points at that size and scale with the slide everywhere it
 * is drawn (editor, thumbnails, present mode, share page, .pptx export).
 */
export interface SlideElement {
  id: string;
  type: "text" | "image" | "shape";
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  fontSize?: number;
  fontWeight?: string;
  fontFamily?: string;
  italic?: boolean;
  textAlign?: string;
  verticalAlign?: "top" | "middle" | "bottom";
  color?: string;
  backgroundColor?: string;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  opacity?: number;
  rotation?: number;
  src?: string;
  /** Pictures: fill the box (cover) or fit inside it (contain, the default). */
  fit?: "cover" | "contain";
  /** Which part of a layout this is ("title", "body", …), so themes can recolour it. */
  role?: string;
}

export interface SlideData {
  id: string;
  order: number;
  content: { elements: SlideElement[] };
  notes: string | null;
  layout: string;
  background: string;
}

export interface PresentationData {
  id: string;
  title: string;
  theme: string;
  shareId?: string | null;
  slides: SlideData[];
}

export const SLIDE_W = 960;
export const SLIDE_H = 540;
