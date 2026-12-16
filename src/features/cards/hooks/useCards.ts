import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import { closeTrashedTab, restoreTrashedTab } from "@/features/document-tabs";
import { propertyKeys } from "@/features/properties";
import { type Card, commands, type ImageFocus } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";
import { cardKeys, documentKeys } from "./keys";

/** A card, by id (shared with the route's loader). */
export const cardQuery = (id: string) => ({
  queryKey: cardKeys.detail(id),
  queryFn: () => unwrap(commands.getCard(id)),
});

export function useCard(id: string) {
  return useQuery(cardQuery(id));
}

/** After a change: the card's cache is the new card, and document lists refresh. */
function useCardSaved() {
  const queryClient = useQueryClient();
  return (card: Card) => {
    queryClient.setQueryData(cardKeys.detail(card.id), card);
    void queryClient.invalidateQueries({ queryKey: documentKeys.all() });
  };
}

export function useCreateCard() {
  const saved = useCardSaved();
  return useMutation({
    mutationFn: ({ typeId, title }: { typeId: string; title: string }) =>
      unwrap(commands.createCard(typeId, title)),
    onSuccess: saved,
  });
}

export function useRenameCard(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => unwrap(commands.renameDocument(id, title)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: cardKeys.detail(id) }),
        queryClient.invalidateQueries({ queryKey: documentKeys.all() }),
      ]),
  });
}

export function useSetCardType(id: string) {
  const saved = useCardSaved();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (typeId: string) => unwrap(commands.setCardType(id, typeId)),
    onSuccess: (card) => {
      saved(card);
      void queryClient.invalidateQueries({ queryKey: propertyKeys.ofCard(id) });
    },
  });
}

export function useSetCardImage(id: string) {
  const saved = useCardSaved();
  return useMutation({
    mutationFn: (assetId: string | null) => unwrap(commands.setCardImage(id, assetId)),
    onSuccess: saved,
  });
}

/** The part of the card's image that shows where it is cropped (ADR 0019). */
export function useSetCardImageFocus(id: string) {
  const saved = useCardSaved();
  return useMutation({
    mutationFn: (focus: ImageFocus) => unwrap(commands.setCardImageFocus(id, focus)),
    onSuccess: saved,
  });
}

export function useSetCardAliases(id: string) {
  const saved = useCardSaved();
  return useMutation({
    mutationFn: (aliases: string[]) => unwrap(commands.setCardAliases(id, aliases)),
    onSuccess: saved,
  });
}

export type TrashRequest = {
  id: string;
  /** Runs once an undo has put the document back (to reopen it, focus its row…). */
  onUndone?: () => void;
};

/**
 * Puts a document in the trash at once, and offers to undo it (#604): a
 * notification names it, with « Annuler », which puts it back exactly where
 * it was (place, position, children). Trashing is reversible, so it asks
 * nothing first.
 */
export function useTrashDocument() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const show = useToasts((state) => state.show);
  const changed = (id: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: cardKeys.detail(id) }),
      queryClient.invalidateQueries({ queryKey: documentKeys.all() }),
    ]);
  return useMutation({
    mutationFn: ({ id }: TrashRequest) => unwrap(commands.trashDocument(id)),
    onSuccess: ({ document, undo }, { id, onUndone }) => {
      const title = document.title;
      // Its tab closes, kept for « Annuler » (ADR 0021).
      closeTrashedTab(id);
      show({
        message: t("trash.toast.moved", { title }),
        action: {
          label: t("trash.toast.undo"),
          altText: t("trash.toast.undoAlt", { title }),
          run: () => {
            unwrap(commands.undoTrashDocument(id, undo))
              .then(() => changed(id))
              .then(() => restoreTrashedTab(id))
              .then(
                () => onUndone?.(),
                () => show({ tone: "error", message: t("trash.toast.undoFailed", { title }) }),
              );
          },
        },
      });
      return changed(id);
    },
  });
}

/** The world's cards, or its trashed ones (shared with route loaders). */
export const cardListQuery = (trashed: boolean) => ({
  queryKey: [...documentKeys.all(), "cards", trashed],
  queryFn: () => unwrap(commands.listCards(trashed)),
});

/** Cards of the world (or of its trash), by title. */
export function useCardList(trashed: boolean) {
  return useQuery(cardListQuery(trashed));
}

/** Maps, graphs and trees of the world's trash (the trash lists them next to the cards). */
export function useTrashedMaps() {
  return useQuery({
    queryKey: [...documentKeys.all(), "trashed", "not-cards"],
    queryFn: async () =>
      (await unwrap(commands.listDocuments({ trashed: true }))).filter(
        (document) => document.kind !== "card",
      ),
  });
}

function useDocumentsChanged() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: documentKeys.all() }),
      queryClient.invalidateQueries({ queryKey: cardKeys.all() }),
    ]);
}

export function useRestoreDocument() {
  const changed = useDocumentsChanged();
  return useMutation({
    mutationFn: (id: string) => unwrap(commands.restoreDocument(id)),
    onSuccess: changed,
  });
}

export function useDeleteDocumentForever() {
  const changed = useDocumentsChanged();
  return useMutation({
    mutationFn: (id: string) => unwrap(commands.deleteDocument(id)),
    onSuccess: changed,
  });
}

export function useEmptyTrash() {
  const changed = useDocumentsChanged();
  return useMutation({
    mutationFn: () => unwrap(commands.emptyTrash()),
    onSuccess: changed,
  });
}

/** Documents opened most recently (Home). */
export function useRecentDocuments(limit: number) {
  return useQuery({
    queryKey: [...documentKeys.all(), "recent", limit],
    queryFn: () => unwrap(commands.recentDocuments(limit)),
  });
}

/** Number of live cards per type or subtype (Home summary). */
export function useCardCounts() {
  return useQuery({
    queryKey: [...documentKeys.all(), "countByType"],
    queryFn: () => unwrap(commands.countCardsByType()),
  });
}

/**
 * The world in three figures (words, documents, connections) for its Home.
 * Read again each time the Home shows, so it follows what was written since.
 */
export function useWorldStats() {
  return useQuery({
    queryKey: [...documentKeys.all(), "stats"],
    queryFn: () => unwrap(commands.worldStats()),
    staleTime: 0,
  });
}

/** Records the opening of a document once per id (recent documents). */
export function useMarkOpened(id: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    commands
      .markDocumentOpened(id)
      .then(() => queryClient.invalidateQueries({ queryKey: [...documentKeys.all(), "recent"] }))
      .catch((error: unknown) => console.warn("Cannot record the opening", error));
  }, [id, queryClient]);
}
