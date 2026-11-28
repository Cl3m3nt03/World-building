import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { useCardList } from "@/features/cards";
import { propertyKeys } from "@/features/properties";
import { useCalendar, useCalendarWords } from "@/features/timelines";
import { commands, type HomeSort } from "@/lib/bindings";
import { documentRoute } from "@/lib/documentRoute";
import { unwrap } from "@/lib/ipc";
import { propertyText } from "../layout/propertyText";
import { sortCards, typeFamily } from "../layout/typeCards";
import { HomeTile, TILE_GRID } from "./HomeTile";

/**
 * « Fiches d'un type » (#648): the live cards of a type and of its subtypes,
 * as tiles with their image at its focal point (or their type's emblem),
 * their name and the properties chosen for the block. A tile opens the card.
 */
export function TypeCards({
  worldId,
  typeId,
  propertyIds,
  sort,
  count,
}: {
  worldId: string;
  typeId: string | null;
  propertyIds: string[];
  sort: HomeSort;
  count: number;
}) {
  const { t, i18n } = useTranslation();
  const types = useCardTypes();
  const cards = useCardList(false);
  const { calendar } = useCalendar();
  const words = useCalendarWords();
  const all = types.data ?? [];
  const type = all.find((candidate) => candidate.id === typeId);
  const family = type ? typeFamily(all, type.id) : [];
  const ofType = (cards.data ?? []).filter((card) => card.typeId && family.includes(card.typeId));
  const shown = sortCards(ofType, sort, i18n.language).slice(0, count);
  const shownIds = shown.map((card) => card.id);
  const values = useQuery({
    queryKey: [...propertyKeys.all(), "home", shownIds, propertyIds],
    queryFn: () => unwrap(commands.cardPropertyValues(shownIds, propertyIds)),
    enabled: shownIds.length > 0 && propertyIds.length > 0,
    // A value changed on a card since the last visit: read again each time.
    refetchOnMount: "always",
  });

  if (!types.data || !cards.data) return null;
  if (!type) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(typeId ? "home.typeCards.typeGone" : "home.typeCards.noType")}
      </p>
    );
  }
  if (ofType.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("home.typeCards.none", { type: type.name })}
      </p>
    );
  }
  const cardName = (id: string) => cards.data.find((card) => card.id === id)?.title;
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={type.name} className={TILE_GRID}>
        {shown.map((card) => {
          const cardType = all.find((candidate) => candidate.id === card.typeId) ?? type;
          const lines = (values.data?.find((entry) => entry.cardId === card.id)?.properties ?? [])
            .map((property) => ({
              id: property.definition.id,
              label: property.definition.label,
              text: propertyText(property, cardName, calendar, words, i18n.language),
            }))
            .filter((line) => line.text !== "");
          return (
            <li key={card.id}>
              <HomeTile
                link={documentRoute(worldId, "card", card.id)}
                imageAssetId={card.imageAssetId}
                imageFocus={card.imageFocus}
                icon={typeIcon(cardType.icon)}
                color={typeColor(cardType.color)}
                title={card.title}
              >
                {lines.map((line) => (
                  <span key={line.id} className="truncate text-xs">
                    <span className="text-muted-foreground">
                      {t("home.typeCards.label", { label: line.label })}
                    </span>{" "}
                    {line.text}
                  </span>
                ))}
              </HomeTile>
            </li>
          );
        })}
      </ul>
      {ofType.length > shown.length && (
        <p className="text-xs text-muted-foreground">
          {t("home.typeCards.more", { shown: shown.length, count: ofType.length })}
        </p>
      )}
    </div>
  );
}
