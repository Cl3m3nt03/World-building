import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import {
  ChartGantt,
  LayoutGrid,
  type LucideIcon,
  Map as MapIcon,
  Network,
  Plus,
  Share2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { CreateCardMenu, documentKeys, useRecentDocuments } from "@/features/cards";
import {
  type CardType,
  commands,
  type DocumentKind,
  type HomeSort,
  type ListedDocument,
} from "@/lib/bindings";
import { documentRoute } from "@/lib/documentRoute";
import { formatRelative } from "@/lib/format";
import { unwrap } from "@/lib/ipc";
import { cn } from "@/lib/utils";
import { HomeTile, TILE_GRID } from "./HomeTile";

/**
 * « Reprendre là où vous en étiez » takes the document opened last from the
 * recent documents, the query the theme preview shows too (same count, one
 * cache).
 */
const RESUME_COUNT = 8;

/** The emblem of the documents that are not cards. */
const KIND_ICONS: Record<Exclude<DocumentKind, "card">, LucideIcon> = {
  map: MapIcon,
  graph: Share2,
  tree: Network,
  canvas: LayoutGrid,
  timeline: ChartGantt,
};

/** A card's type colour and icon, or the emblem of the document's kind. */
function documentLook(document: { kind: DocumentKind; typeId: string | null }, types: CardType[]) {
  if (document.kind !== "card")
    return { Icon: KIND_ICONS[document.kind], color: "var(--bz-accent)" };
  const type = types.find((candidate) => candidate.id === document.typeId);
  return { Icon: typeIcon(type?.icon ?? "shapes"), color: typeColor(type?.color ?? "slate") };
}

function DocumentIcon({
  document,
  types,
  className = "size-4",
}: {
  document: { kind: DocumentKind; typeId: string | null };
  types: CardType[];
  className?: string;
}) {
  const { Icon, color } = documentLook(document, types);
  return <Icon aria-hidden className={cn("shrink-0", className)} style={{ color }} />;
}

/** The documents of the « Documents récents » block, in its order (#649). */
export function useHomeDocuments(sort: HomeSort, count: number) {
  return useQuery({
    queryKey: [...documentKeys.all(), "home", sort, count],
    queryFn: () => unwrap(commands.homeDocuments(sort, count)),
    // Opened or changed since the last visit: read again each time the Home shows.
    refetchOnMount: "always",
  });
}

/** The date a tile says: the one its list is ordered by. */
function dateLine(document: ListedDocument, sort: HomeSort, language: string, t: TFunction) {
  if (sort === "opened") return formatRelative(document.openedAt ?? "", language);
  if (sort === "updated")
    return t("home.documentUpdated", { when: formatRelative(document.updatedAt, language) });
  return t("home.documentCreated", { when: formatRelative(document.createdAt, language) });
}

/**
 * "Pick up where you left off" (the last opened document, then "or try
 * something new" with a card creation button) and the world's documents:
 * opened last first by default, or changed last, or by creation (#649).
 */
export function RecentDocuments({
  worldId,
  sort,
  count,
}: {
  worldId: string;
  sort: HomeSort;
  count: number;
}) {
  const { t, i18n } = useTranslation();
  // The same query as the theme preview's: the document opened last.
  const recent = useRecentDocuments(RESUME_COUNT);
  const listed = useHomeDocuments(sort, count);
  const types = useCardTypes();
  const documents = listed.data ?? [];
  const all = types.data ?? [];
  const last = recent.data?.[0];

  const newCard = (
    <CreateCardMenu align="start">
      <Button variant="secondary" size="sm" className="rounded-full">
        <Plus />
        {t("home.newCard")}
      </Button>
    </CreateCardMenu>
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {last ? (
          <>
            {t("home.resume")}
            <Button asChild variant="secondary" size="sm" className="rounded-full">
              <Link
                {...documentRoute(worldId, last.kind, last.id)}
                aria-label={t("home.resumeCard", { name: last.title })}
              >
                <DocumentIcon document={last} types={all} />
                {last.title}
              </Link>
            </Button>
            {t("home.orNew")}
            {newCard}
          </>
        ) : (
          <>
            {t("home.firstCard")}
            {newCard}
          </>
        )}
      </p>

      {listed.data && documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t(sort === "opened" ? "home.recentNone" : "home.documentsNone")}
        </p>
      ) : (
        <ul aria-label={t("home.recentLabel")} className={TILE_GRID}>
          {documents.map((document) => {
            const { Icon, color } = documentLook(document, all);
            return (
              <li key={document.id}>
                <HomeTile
                  link={documentRoute(worldId, document.kind, document.id)}
                  imageAssetId={document.imageAssetId}
                  imageFocus={document.imageFocus}
                  icon={Icon}
                  color={color}
                  title={document.title}
                >
                  <span className="text-xs text-muted-foreground">
                    {dateLine(document, sort, i18n.language, t)}
                  </span>
                </HomeTile>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
