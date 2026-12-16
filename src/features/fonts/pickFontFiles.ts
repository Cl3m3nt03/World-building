import { openDialog } from "@/lib/dialogs";

/** Font files chosen on the PC; none when the dialog is cancelled. */
export async function pickFontFiles(title: string, filter: string): Promise<string[]> {
  const picked = await openDialog({
    multiple: true,
    title,
    filters: [{ name: filter, extensions: ["ttf", "otf"] }],
  });
  return picked === null ? [] : Array.isArray(picked) ? picked : [picked];
}
