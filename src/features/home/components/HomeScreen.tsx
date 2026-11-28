import { ImagePlus, Move } from "lucide-react";
import type { CSSProperties } from "react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Atlas } from "@/app/shell/Atlas";
import { useUiStore } from "@/app/stores/ui";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { useCardCounts, useWorldStats } from "@/features/cards";
import {
  AssetImage,
  objectPosition,
  RepositionLayer,
  useAssets,
  useReposition,
} from "@/features/media";
import { genreLabel, ToneList, useCurrentWorld, useSetWorldMainImageFocus } from "@/features/world";
import { cn } from "@/lib/utils";
import { HomeBlockContent } from "./HomeBlocks";
import { HomeLayoutBar, useHomeEditing } from "./HomeLayoutBar";
import { HomeLayoutView } from "./HomeLayoutView";
import { Stat } from "./Stat";

/**
 * Home tab: the landing page of the open world (V2, ADR 0012). Its header is
 * the world itself: its cover (or its own atlas), its name, genre,
 * description and key figures. Below, its blocks (the world's graph, the
 * recent documents, « Gérer »…), laid out as the user chose (#646).
 */
export function HomeScreen() {
  const { t } = useTranslation();
  const { data: world } = useCurrentWorld();
  const assets = useAssets({ kind: null, search: null });
  const cardCounts = useCardCounts();
  const stats = useWorldStats();
  const types = useCardTypes();
  const openWorldSettings = useUiStore((state) => state.openWorldSettings);
  const home = useHomeEditing();
  const setCoverFocus = useSetWorldMainImageFocus();
  const reposition = useReposition(world?.mainImageFocus, (focus) => setCoverFocus.mutate(focus));
  const coverImage = useRef<HTMLImageElement>(null);

  if (!world) return null;
  const fileCount = assets.data?.length;
  const counts = cardCounts.data;
  const cardTotal = counts?.reduce((sum, { count }) => sum + count, 0);
  // Subtypes count for their type; types in their order, empty ones left out.
  const allTypes = types.data ?? [];
  const byType = allTypes
    .filter((type) => type.parentId === null)
    .map((type) => ({
      type,
      count: (counts ?? [])
        .filter(({ typeId }) => {
          const counted = allTypes.find((candidate) => candidate.id === typeId);
          return typeId === type.id || counted?.parentId === type.id;
        })
        .reduce((sum, { count }) => sum + count, 0),
    }))
    .filter(({ count }) => count > 0);

  const cover = world.mainImage;

  return (
    <main className="h-full w-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-8 pt-6 pb-8">
        <header className="glass-panel relative flex min-h-72 shrink-0 flex-col justify-end overflow-hidden rounded-xl">
          <div aria-hidden className="absolute inset-0">
            {cover ? (
              <AssetImage
                ref={coverImage}
                assetId={cover}
                alt=""
                className="size-full object-cover"
                style={{ objectPosition: objectPosition(reposition.shown) }}
              />
            ) : (
              <div
                className="relative size-full"
                style={
                  {
                    background: "var(--bz-backdrop-gradient)",
                    "--bz-atlas-ink": "var(--bz-atlas-ink-strong)",
                  } as CSSProperties
                }
              >
                <Atlas seed={world.id} still />
              </div>
            )}
            {/* Paper rising from the bottom: the title and figures always read.
                Lifted while the visible part is chosen: the whole frame shows. */}
            <div
              className={cn(
                "absolute inset-0 transition-opacity duration-(--bz-duration-base)",
                reposition.editing && "opacity-0",
              )}
              style={{
                background:
                  "linear-gradient(to top, var(--bz-surface-strong) 34%, color-mix(in oklab, var(--bz-surface-strong) 72%, transparent) 64%, transparent 96%)",
              }}
            />
          </div>
          <RepositionLayer state={reposition} image={coverImage} className="rounded-xl" />
          <div
            className={cn(
              "absolute top-3 right-3 z-10 flex gap-1.5",
              reposition.editing && "hidden",
            )}
          >
            {cover && (
              <button
                type="button"
                onClick={reposition.start}
                className="glass-veil inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Move aria-hidden className="size-3.5" />
                {t("media.reposition.start")}
              </button>
            )}
            <button
              type="button"
              onClick={() => openWorldSettings("general")}
              className="glass-veil inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ImagePlus aria-hidden className="size-3.5" />
              {cover ? t("home.changeCover") : t("home.addCover")}
            </button>
          </div>

          <div
            className={cn("relative flex flex-col gap-3 p-6", reposition.editing && "invisible")}
          >
            <div className="flex flex-wrap items-center gap-1">
              <p className="rubric glass-veil rounded-full px-2.5 py-0.5">
                {t(genreLabel(world.genre))}
              </p>
              <ToneList tones={world.tones} className="contents" />
            </div>
            <h1 className="text-5xl leading-tight font-bold">
              {t("home.welcomeTo", { name: world.name })}
            </h1>
            {world.description ? (
              <p className="line-clamp-3 max-w-3xl whitespace-pre-line text-muted-foreground">
                {world.description}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => openWorldSettings("general")}
                className="self-start text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t("home.addDescription")}
              </button>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <span>
                {cardTotal === undefined ? "" : t("home.cardCount", { count: cardTotal })}
              </span>
              <span>
                {fileCount === undefined ? "" : t("home.fileCount", { count: fileCount })}
              </span>
              {byType.length > 0 && (
                <ul aria-label={t("home.cardsByType")} className="flex flex-wrap gap-1.5">
                  {byType.map(({ type, count }) => {
                    const Icon = typeIcon(type.icon);
                    return (
                      <li
                        key={type.id}
                        className="flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs"
                      >
                        <Icon
                          aria-hidden
                          className="size-3.5"
                          style={{ color: typeColor(type.color) }}
                        />
                        {type.name}
                        <span className="text-muted-foreground">{count}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </header>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {/* The world in three figures (V2-2+.2). */}
          <section aria-label={t("home.stats")} className="flex flex-wrap gap-x-10 gap-y-3 px-2">
            <Stat
              value={stats.data?.words}
              label={t("home.statsWords", { count: stats.data?.words ?? 0 })}
            />
            <Stat
              value={stats.data?.documents}
              label={t("home.statsDocuments", { count: stats.data?.documents ?? 0 })}
            />
            <Stat
              value={stats.data?.connections}
              label={t("home.statsConnections", { count: stats.data?.connections ?? 0 })}
            />
          </section>
          <HomeLayoutBar state={home} />
        </div>

        <HomeLayoutView
          layout={home.layout}
          editing={home.editing}
          onChange={home.update}
          onRemove={home.remove}
          addable={home.addable}
          onAdd={(kind, lineIndex, options) => home.add(kind, lineIndex, options)}
          render={(block) => <HomeBlockContent block={block} worldId={world.id} />}
        />
        {home.layout.lines.length === 0 && !home.editing && (
          <p className="rounded-lg border border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
            {t("home.layout.empty")}
          </p>
        )}
      </div>
    </main>
  );
}
