import type { WorldFont } from "@/lib/bindings";

/**
 * The book exports that take the font with them (the Rust decides it from the
 * rights the files declare): both, one of them, or none.
 */
export function fontRights(font: WorldFont): "all" | "pdf" | "epub" | "none" {
  const pdf = font.pdf === "embedded";
  const epub = font.epub === "embedded";
  if (pdf && epub) return "all";
  return pdf ? "pdf" : epub ? "epub" : "none";
}
