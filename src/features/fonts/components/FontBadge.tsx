import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FontEmbedding } from "@/lib/bindings";

export function FontBadge({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-border px-1.5 py-px text-[0.6875rem] leading-4 text-muted-foreground">
      {children}
    </span>
  );
}

/** Whether an export cannot take the font with it. */
export const isLimited = (embedding: FontEmbedding) =>
  embedding === "restricted" || embedding === "previewAndPrint";

/** Says when the exports cannot embed the font, or the PDF only. Nothing otherwise. */
export function RightsBadge({ embedding }: { embedding: FontEmbedding }) {
  const { t } = useTranslation();
  if (embedding === "restricted") return <FontBadge>{t("fonts.rights.restricted")}</FontBadge>;
  if (embedding === "previewAndPrint")
    return <FontBadge>{t("fonts.rights.previewAndPrint")}</FontBadge>;
  return null;
}
