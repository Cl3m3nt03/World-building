import type { QueryClient } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { CanvasPage, canvasQuery } from "@/features/canvases";
import { cardTypesQuery } from "@/features/card-types";
import {
  backlinksQuery,
  CardPage,
  cardContentQuery,
  cardListQuery,
  cardQuery,
} from "@/features/cards";
import { GraphPage, graphDataQuery, graphQuery } from "@/features/graphs";
import { MapPage, mapQuery } from "@/features/maps";
import { cardPropertiesQuery } from "@/features/properties";
import { TimelinePage, timelineQuery } from "@/features/timelines";
import { relationTypesQuery, TreePage, treeQuery } from "@/features/trees";
import type { DocumentKind } from "@/lib/bindings";
import { ready } from "./ready";

/** How a kind of document of World is shown, wherever it is. */
export type DocumentView = {
  /** What its page waits for before it shows (see `ready`). */
  load: (queryClient: QueryClient, id: string) => Promise<void>;
  /** Its page, for one document. */
  Page: ComponentType<{ id: string }>;
};

/**
 * The views of World's documents, by kind (ADR 0021, step 2): the routes of
 * the documents use them today, the panes of the side-by-side layout will
 * use the same ones for the documents they show outside the route.
 */
export const DOCUMENT_VIEWS: Record<DocumentKind, DocumentView> = {
  card: {
    load: (queryClient, id) =>
      ready(
        queryClient,
        cardQuery(id),
        cardContentQuery(id),
        cardPropertiesQuery(id),
        backlinksQuery(id),
        cardTypesQuery(),
        cardListQuery(false),
      ),
    Page: ({ id }) => <CardPage cardId={id} />,
  },
  map: {
    load: (queryClient, id) => ready(queryClient, mapQuery(id)),
    Page: ({ id }) => <MapPage mapId={id} />,
  },
  graph: {
    load: (queryClient, id) =>
      ready(queryClient, graphQuery(id), graphDataQuery(), cardTypesQuery()),
    Page: ({ id }) => <GraphPage graphId={id} />,
  },
  tree: {
    load: (queryClient, id) =>
      ready(
        queryClient,
        treeQuery(id),
        cardListQuery(false),
        cardTypesQuery(),
        relationTypesQuery(),
      ),
    Page: ({ id }) => <TreePage treeId={id} />,
  },
  canvas: {
    load: (queryClient, id) => ready(queryClient, canvasQuery(id)),
    Page: ({ id }) => <CanvasPage canvasId={id} />,
  },
  timeline: {
    load: (queryClient, id) => ready(queryClient, timelineQuery(id), cardListQuery(false)),
    Page: ({ id }) => <TimelinePage timelineId={id} />,
  },
};
