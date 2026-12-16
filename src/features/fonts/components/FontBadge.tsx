import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { WorldFont } from "@/lib/bindings";
import { fontRights } from "../fontRights";

export function FontBadge({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-border px-1.5 py-px text-[0.6875rem] leading-4 text-muted-foreground">
      {children}
    </span>
  );
}

/** Says when the exports cannot take the font, or some only. Nothing otherwise. */
export function RightsBadge({ font }: { font: WorldFont }) {
  const { t } = useTranslation();
  const rights = fontRights(font);
  return rights === "all" ? null : <FontBadge>{t(`fonts.rights.${rights}`)}</FontBadge>;
}
