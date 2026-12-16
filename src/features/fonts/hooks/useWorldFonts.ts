import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import { mediaKeys } from "@/features/media/hooks/keys";
import { useCurrentWorld } from "@/features/world";
import { commands, type ImportedFont } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";
import { keepWorldFonts, loadWorldFont, useFontFaceStore } from "../fontFaces";
import { parseFont } from "../fontRef";

/**
 * The fonts of the open world, by family. Under the media keys: importing or
 * deleting a file of the media library refreshes it.
 */
export const worldFontsQuery = queryOptions({
  queryKey: [...mediaKeys.all(), "fonts"],
  queryFn: () => unwrap(commands.listWorldFonts()),
});

export function useWorldFonts(enabled = true) {
  return useQuery({ ...worldFontsQuery, enabled });
}

/**
 * Mounted once, at the root: takes the fonts out of the document when they
 * are deleted or when the world changes. Never asks for the list itself.
 */
export function useWorldFontFaces(): void {
  const worldId = useCurrentWorld().data?.id;
  const { data: fonts } = useWorldFonts(false);
  useEffect(() => {
    if (fonts) keepWorldFonts(fonts);
  }, [fonts]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the world changes
  useEffect(() => () => keepWorldFonts([]), [worldId]);
}

/** Loads the world's font `value` refers to, if any; the world list is asked for once. */
export async function loadFontOf(queryClient: QueryClient, value: string): Promise<void> {
  const font = parseFont(value);
  if (font.origin !== "world") return;
  const fonts = await queryClient.ensureQueryData(worldFontsQuery);
  const found = fonts.find((each) => each.family === font.family);
  if (found) await loadWorldFont(found);
}

/** What prevents a chosen font from showing; `null`: nothing. */
export type FontProblem = "missing" | "failed" | null;

/**
 * Loads the font `value` refers to when it is the world's, and says what
 * prevents it from showing. The place shows its default font meanwhile.
 */
export function useFont(value: string): FontProblem {
  const font = parseFont(value);
  const family = font.origin === "world" ? font.family : null;
  const { data: fonts } = useWorldFonts(family !== null);
  const failed = useFontFaceStore((state) => state.failed);
  const found = family === null ? undefined : fonts?.find((each) => each.family === family);
  useEffect(() => {
    if (found) void loadWorldFont(found);
  }, [found]);
  if (family === null || !fonts) return null;
  if (!found) return "missing";
  return found.files.every((file) => file.replaced || failed.has(file.assetId)) ? "failed" : null;
}

export type FontImport = {
  imported: ImportedFont[];
  failed: { name: string; error: unknown }[];
};

/** Imports font files one after the other: one refused does not stop the rest. */
export function useImportFonts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (paths: string[]): Promise<FontImport> => {
      const result: FontImport = { imported: [], failed: [] };
      for (const path of paths) {
        try {
          result.imported.push(await unwrap(commands.importWorldFont(path)));
        } catch (error) {
          result.failed.push({ name: path.split(/[\\/]/).pop() ?? path, error });
        }
      }
      return result;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mediaKeys.all() }),
  });
}

/** Deletes font files; the places that use them fall back on their default. */
export function useDeleteFonts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (assetIds: string[]) => {
      for (const id of assetIds) await unwrap(commands.deleteAsset(id));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mediaKeys.all() }),
  });
}
