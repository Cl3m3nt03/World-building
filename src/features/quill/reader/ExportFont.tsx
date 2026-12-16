import { useTranslation } from "react-i18next";
import { parseFont, useFont, useWorldFonts } from "@/features/fonts";
import { FONT_NAMES, type WikiFontKey } from "@/features/wiki";
import type { ExportFormat, WorldFont } from "@/lib/bindings";
import { DEFAULT_READER, shownFont } from "./settings";

/** The font that takes the place of one that cannot go in the book. */
const FALLBACK = FONT_NAMES[DEFAULT_READER.font as WikiFontKey];

/** What happens to `font` in `format`, by its message. */
function outcome(font: WorldFont, format: ExportFormat) {
  if (format === "docx") return "word";
  const use = font[format];
  if (use === "embedded") return "embedded";
  if (use === "named") return "named";
  // A font whose author allows the PDF, but only whole (ADR 0020, addendum).
  const whole = format === "pdf" && !font.subsetting && font.embedding !== "restricted";
  return whole ? "whole" : "restricted";
}

/**
 * Said before exporting (ADR 0020): whether the book's font goes with it,
 * and if not, why and which one takes its place.
 */
export function ExportFont({ font: saved, format }: { font: string; format: ExportFormat }) {
  const { t } = useTranslation();
  const font = shownFont(saved);
  const source = parseFont(font);
  const problem = useFont(font);
  const fonts = useWorldFonts(source.origin === "world").data;

  const message = () => {
    if (source.origin === "shipped") {
      const name = FONT_NAMES[source.key as WikiFontKey];
      return t(format === "docx" ? "quill.export.font.word" : "quill.export.font.embedded", {
        name,
      });
    }
    const values = { name: source.family, fallback: FALLBACK };
    if (problem === "missing") return t("quill.export.font.missing", values);
    const found = fonts?.find((each) => each.family === source.family);
    if (!found) return null;
    const kind = outcome(found, format);
    const said = t(`quill.export.font.${kind}`, values);
    return kind === "whole" && found.epub === "embedded"
      ? `${said} ${t("quill.export.font.wholeEpub")}`
      : said;
  };

  const text = message();
  if (text === null) return null;
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
      <p className="font-medium">{t("quill.export.font.title")}</p>
      <p role="status" className="text-muted-foreground">
        {text}
      </p>
    </div>
  );
}
