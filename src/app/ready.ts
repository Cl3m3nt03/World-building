import type { EnsureQueryDataOptions, QueryClient } from "@tanstack/react-query";

/**
 * A page is shown once the data it waits for is there (motion plan, batch B):
 * the router keeps the previous page on screen until these resolve, so a
 * document never shows an empty glass panel, then its title, then the rest.
 * Cached data resolves at once. A failure is left to the page, which shows it.
 * The same loaders preload a document hovered in the sidebar.
 */
export async function ready(
  queryClient: QueryClient,
  // biome-ignore lint/suspicious/noExplicitAny: each query has its own data type.
  ...queries: EnsureQueryDataOptions<any, Error, any, readonly unknown[]>[]
) {
  await Promise.all(queries.map((query) => queryClient.ensureQueryData(query).catch(() => null)));
}
