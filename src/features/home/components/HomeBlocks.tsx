import { Link } from "@tanstack/react-router";
import { History, Images, type LucideIcon, Palette, Settings2, Shapes, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "@/app/stores/ui";
import { HomeGraphPreview } from "@/features/graphs";
import type { HomeBlock, HomeBlockKind } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import { RecentDocuments } from "./RecentDocuments";

/** The name and emblem of each kind of Home block (its title, and « Ajouter un bloc »). */
export const BLOCK_LOOKS: Record<
  HomeBlockKind,
  { title: "home.graph" | "home.recent" | "home.manage"; icon: LucideIcon }
> = {
  graph: { title: "home.graph", icon: Share2 },
  recent: { title: "home.recent", icon: History },
  manage: { title: "home.manage", icon: Settings2 },
};

const ENTRY_CLASS =
  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm outline-none transition-colors duration-(--bz-duration-fast) ease-atlas hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

/** « Gérer »: the types, the media library, the theme and the world settings. */
function ManageEntries({ worldId }: { worldId: string }) {
  const { t } = useTranslation();
  const openWorldSettings = useUiStore((state) => state.openWorldSettings);
  const openCardTypes = useUiStore((state) => state.setCardTypesOpen);
  return (
    <nav aria-label={t("home.manage")} className="-mx-2 flex flex-col">
      <button
        type="button"
        onClick={() => openCardTypes(true)}
        className={cn(ENTRY_CLASS, "text-left")}
      >
        <Shapes aria-hidden className="size-4" />
        {t("home.types")}
      </button>
      <Link to="/world/$worldId/media" params={{ worldId }} className={ENTRY_CLASS}>
        <Images aria-hidden className="size-4" />
        {t("media.title")}
      </Link>
      <button
        type="button"
        onClick={() => openWorldSettings("theme")}
        className={cn(ENTRY_CLASS, "text-left")}
      >
        <Palette aria-hidden className="size-4" />
        {t("home.theme")}
      </button>
      <button
        type="button"
        onClick={() => openWorldSettings("general")}
        className={cn(ENTRY_CLASS, "text-left")}
      >
        <Settings2 aria-hidden className="size-4" />
        {t("home.settings")}
      </button>
    </nav>
  );
}

/** What a block of the Home shows, under its title. */
export function HomeBlockContent({ block, worldId }: { block: HomeBlock; worldId: string }) {
  switch (block.kind) {
    case "graph":
      return <HomeGraphPreview worldId={worldId} large />;
    case "recent":
      return <RecentDocuments worldId={worldId} />;
    case "manage":
      return <ManageEntries worldId={worldId} />;
  }
}
