import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpenText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { quillKeys } from "@/features/quill";
import { commands, type HomeSort, type RecentChapter } from "@/lib/bindings";
import { formatRelative } from "@/lib/format";
import { unwrap } from "@/lib/ipc";
import { HomeTile, TILE_GRID } from "./HomeTile";

/** The chapters of the « Derniers chapitres » block, in its order. */
export function useRecentChapters(sort: HomeSort, count: number) {
  return useQuery({
    queryKey: [...quillKeys.all(), "recentChapters", sort, count],
    queryFn: () => unwrap(commands.recentChapters(sort, count)),
    // Written in Quill since the last visit: read again each time the Home shows.
    refetchOnMount: "always",
  });
}

/**
 * « Derniers chapitres » (#647): the chapters of Quill, written last first
 * (or by creation), each with its header, or else its book's cover. A tile
 * opens the chapter in Quill.
 */
export function RecentChapters({
  worldId,
  sort,
  count,
}: {
  worldId: string;
  sort: HomeSort;
  count: number;
}) {
  const { t, i18n } = useTranslation();
  const chapters = useRecentChapters(sort, count);
  if (chapters.data?.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("home.chaptersNone")}{" "}
        <Link
          to="/world/$worldId/quill"
          params={{ worldId }}
          className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t("home.chaptersOpenQuill")}
        </Link>
      </p>
    );
  }
  /** The date the order is about. */
  const dateOf = (chapter: RecentChapter) =>
    sort === "updated" ? chapter.updatedAt : chapter.createdAt;
  return (
    <ul aria-label={t("home.chapters")} className={TILE_GRID}>
      {(chapters.data ?? []).map((chapter) => {
        const header = chapter.headerAssetId;
        return (
          <li key={chapter.id}>
            <HomeTile
              link={{
                to: "/world/$worldId/quill/story/$storyId/chapter/$chapterId",
                params: { worldId, storyId: chapter.storyId, chapterId: chapter.id },
              }}
              label={t("home.chapterLink", { title: chapter.title, story: chapter.storyTitle })}
              imageAssetId={header ?? chapter.coverAssetId}
              imageFocus={header ? chapter.headerFocus : null}
              icon={BookOpenText}
              color="var(--bz-accent)"
              title={chapter.title}
            >
              <span className="truncate text-xs">{chapter.storyTitle}</span>
              <span className="text-xs text-muted-foreground">
                {t(sort === "updated" ? "home.chapterWritten" : "home.chapterCreated", {
                  when: formatRelative(dateOf(chapter), i18n.language),
                })}
              </span>
            </HomeTile>
          </li>
        );
      })}
    </ul>
  );
}
