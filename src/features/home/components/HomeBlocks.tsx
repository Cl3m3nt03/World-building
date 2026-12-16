import { Link } from "@tanstack/react-router";
import {
  BookOpenText,
  History,
  Images,
  LayoutGrid,
  type LucideIcon,
  Palette,
  Settings2,
  Shapes,
  Share2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "@/app/stores/ui";
import { useCardTypes } from "@/features/card-types";
import { HomeGraphPreview } from "@/features/graphs";
import type { HomeBlock, HomeBlockKind, HomeSort } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import { countOf, sortOf } from "../layout/model";
import { RecentChapters } from "./RecentChapters";
import { RecentDocuments } from "./RecentDocuments";
import { TypeCards } from "./TypeCards";

/** The name and emblem of each kind of Home block (its title, and « Ajouter un bloc »). */
export const BLOCK_LOOKS: Record<
  HomeBlockKind,
  {
    title: "home.graph" | "home.recent" | "home.chapters" | "home.typeCards.title" | "home.manage";
    icon: LucideIcon;
  }
> = {
  graph: { title: "home.graph", icon: Share2 },
  recent: { title: "home.recent", icon: History },
  chapters: { title: "home.chapters", icon: BookOpenText },
  typeCards: { title: "home.typeCards.title", icon: LayoutGrid },
  manage: { title: "home.manage", icon: Settings2 },
};

/** The name of each order a list block offers. */
export const SORT_LABELS: Record<
  HomeSort,
  | "home.sort.name"
  | "home.sort.opened"
  | "home.sort.updated"
  | "home.sort.newest"
  | "home.sort.oldest"
> = {
  name: "home.sort.name",
  opened: "home.sort.opened",
  updated: "home.sort.updated",
  newest: "home.sort.newest",
  oldest: "home.sort.oldest",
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
      return <HomeGraphPreview worldId={worldId} large fill={block.rows != null} />;
    case "recent":
      return (
        <RecentDocuments
          worldId={worldId}
          sort={sortOf(block) ?? "opened"}
          count={countOf(block)}
        />
      );
    case "chapters":
      return (
        <RecentChapters
          worldId={worldId}
          sort={sortOf(block) ?? "updated"}
          count={countOf(block)}
        />
      );
    case "typeCards":
      return (
        <TypeCards
          worldId={worldId}
          typeId={block.typeId ?? null}
          propertyIds={block.properties ?? []}
          sort={sortOf(block) ?? "name"}
          count={countOf(block)}
        />
      );
    case "manage":
      return <ManageEntries worldId={worldId} />;
  }
}

/**
 * The title of a block: its kind's, or for « Fiches d'un type » the name of
 * its type (its kind's while it has none).
 */
export function useBlockTitle(): (block: HomeBlock) => string {
  const { t } = useTranslation();
  const types = useCardTypes();
  return (block) => {
    if (block.kind === "typeCards") {
      const type = types.data?.find((candidate) => candidate.id === block.typeId);
      if (type) return type.name;
    }
    return t(BLOCK_LOOKS[block.kind].title);
  };
}
