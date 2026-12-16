import type { TFunction } from "i18next";
import type { AssetUsage } from "@/lib/bindings";

/** Where an asset is used, as a sentence fragment (« fond du thème du monde… »). */
export function describeUsage(t: TFunction, usage: AssetUsage): string {
  const trash = (where: string, inTrash: boolean) =>
    inTrash ? t("media.usage.inTrash", { where }) : where;
  switch (usage.kind) {
    case "worldMainImage":
    case "worldTheme":
    case "worldHeadingFont":
      return t(`media.usage.${usage.kind}`, { name: usage.worldName });
    case "wikiBanner":
    case "wikiFont":
      return t(`media.usage.${usage.kind}`);
    case "storyCover":
    case "storyFont":
      return t(`media.usage.${usage.kind}`, { name: usage.storyTitle });
    case "chapterHeader":
    case "chapterSound":
      return t(`media.usage.${usage.kind}`, { name: usage.chapterTitle, story: usage.storyTitle });
    case "mapBackground":
    case "mapFont":
      return trash(t(`media.usage.${usage.kind}`, { name: usage.mapTitle }), usage.inTrash);
    case "canvasImage":
      return trash(t("media.usage.canvasImage", { name: usage.canvasTitle }), usage.inTrash);
    case "timelineImage":
      return trash(t("media.usage.timelineImage", { name: usage.timelineTitle }), usage.inTrash);
    case "cardImage":
    case "cardBlock":
      return trash(t(`media.usage.${usage.kind}`, { name: usage.cardTitle }), usage.inTrash);
  }
}

/** A React key for `usage`, unique among the usages of one asset. */
export function usageKey(usage: AssetUsage): string {
  const id =
    "storyId" in usage
      ? usage.storyId
      : "chapterId" in usage
        ? usage.chapterId
        : "mapId" in usage
          ? usage.mapId
          : "canvasId" in usage
            ? usage.canvasId
            : "timelineId" in usage
              ? usage.timelineId
              : "cardId" in usage
                ? usage.cardId
                : "";
  return `${usage.kind}-${id}`;
}
