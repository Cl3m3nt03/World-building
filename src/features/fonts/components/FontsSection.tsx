import { Trash2, Type, Upload } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAssetUsages } from "@/features/media/hooks/useManageAsset";
import { describeUsage, usageKey } from "@/features/media/usage";
import type { WorldFont, WorldFontFile } from "@/lib/bindings";
import { formatBytes } from "@/lib/format";
import { customFontStack, worldFontRef } from "../fontRef";
import { fontRights } from "../fontRights";
import { useDeleteFonts, useFont, useImportFonts, useWorldFonts } from "../hooks/useWorldFonts";
import { pickFontFiles } from "../pickFontFiles";
import { FontBadge, RightsBadge } from "./FontBadge";

/** What is about to be deleted: a whole font, or one of its files. */
type Deleting = { font: WorldFont; file: WorldFontFile | null };

/** Where the font is used: every file in use has the same answer, the first is asked. */
function useFontUsages(font: WorldFont) {
  return useAssetUsages(font.files.find((file) => !file.replaced)?.assetId ?? null);
}

/** « Gras · 700 », « Normal · 400 à 900 » : the style of a file, as its maker named it. */
function useStyleLabel() {
  const { t } = useTranslation();
  return (file: WorldFontFile) => {
    const name = file.styleName || t(`fonts.style.${file.style}`);
    const weight =
      file.weightMin === file.weightMax
        ? String(file.weightMin)
        : t("fonts.weights", { min: file.weightMin, max: file.weightMax });
    return `${name} · ${weight}`;
  };
}

function FontCard({ font, onDelete }: { font: WorldFont; onDelete: (what: Deleting) => void }) {
  const { t, i18n } = useTranslation();
  const ref = worldFontRef(font.family);
  const problem = useFont(ref);
  const usages = useFontUsages(font);
  const styleLabel = useStyleLabel();
  const size = font.files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  // Every file of a family usually carries the same texts: each is shown once.
  const notices = [
    ...new Set(
      font.files.flatMap((file) =>
        [file.copyright, file.licence, file.licenceUrl].filter((text) => text !== null),
      ),
    ),
  ];

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-(--bz-field) px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-sans text-sm font-medium break-all">{font.family}</h3>
            <RightsBadge font={font} />
            <span className="text-xs text-muted-foreground">
              {formatBytes(size, i18n.language)}
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("fonts.deleteFont", { name: font.family })}
          title={t("fonts.deleteFont", { name: font.family })}
          onClick={() => onDelete({ font, file: null })}
        >
          <Trash2 />
        </Button>
      </div>
      {problem === "failed" ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("fonts.problem.failed", { name: font.family })}
        </p>
      ) : (
        <p
          aria-hidden
          className="truncate text-2xl leading-9"
          style={{ fontFamily: customFontStack(ref, "var(--font-sans)") ?? undefined }}
        >
          {t("fonts.sampleTitle")}
        </p>
      )}
      <ul aria-label={t("fonts.styles", { name: font.family })} className="flex flex-wrap gap-1.5">
        {font.files.map((file) => (
          <li
            key={file.assetId}
            className="flex items-center gap-1 rounded-md border border-border py-0.5 pr-0.5 pl-2 text-xs"
          >
            <span>{styleLabel(file)}</span>
            {file.replaced && <FontBadge>{t("fonts.replaced")}</FontBadge>}
            {font.files.length > 1 ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t("fonts.deleteFile", { name: font.family, style: styleLabel(file) })}
                title={t("fonts.deleteFile", { name: font.family, style: styleLabel(file) })}
                onClick={() => onDelete({ font, file })}
              >
                <Trash2 />
              </Button>
            ) : (
              <span className="h-6 w-1" />
            )}
          </li>
        ))}
      </ul>
      {font.files.some((file) => file.replaced) && (
        <p className="text-xs text-muted-foreground">{t("fonts.replacedHint")}</p>
      )}
      <div className="flex flex-col gap-1 text-xs">
        <p className="text-muted-foreground">{t(`fonts.rightsDetail.${fontRights(font)}`)}</p>
        {usages.data && (
          <p>
            <span className="text-muted-foreground">
              {usages.data.length > 0 ? t("fonts.usedBy") : t("fonts.unused")}
            </span>
            {usages.data.length > 0 &&
              ` ${new Intl.ListFormat(i18n.language).format(
                usages.data.map((usage) => describeUsage(t, usage)),
              )}`}
          </p>
        )}
        {usages.isError && <AppErrorMessage error={usages.error} />}
      </div>
      {notices.length > 0 ? (
        <details className="text-xs">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            {t("fonts.licence")}
          </summary>
          <div className="mt-2 flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md bg-muted/50 p-3 break-words whitespace-pre-wrap">
            {notices.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        </details>
      ) : (
        <p className="text-xs text-muted-foreground">{t("fonts.noLicence")}</p>
      )}
    </li>
  );
}

function DeleteFontDialog({
  deleting,
  onClose,
}: {
  deleting: Deleting | null;
  onClose: (deleted: string | null) => void;
}) {
  return (
    <Dialog open={deleting !== null} onOpenChange={(open) => !open && onClose(null)}>
      {deleting && <DeleteFontContent deleting={deleting} onClose={onClose} />}
    </Dialog>
  );
}

function DeleteFontContent({
  deleting: { font, file },
  onClose,
}: {
  deleting: Deleting;
  onClose: (deleted: string | null) => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteFonts();
  const usages = useFontUsages(font);
  const styleLabel = useStyleLabel();
  const used = usages.data ?? [];
  const what = file ? `${font.family} (${styleLabel(file)})` : font.family;
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{t("fonts.deleteTitle", { name: what })}</DialogTitle>
        <DialogDescription>{t("fonts.deleteDescription")}</DialogDescription>
      </DialogHeader>
      {used.length > 0 && !file?.replaced && (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm"
        >
          <p className="font-medium">{t(file ? "fonts.deleteFileUsed" : "fonts.deleteUsed")}</p>
          <ul className="list-disc pl-5">
            {used.map((usage) => (
              <li key={usageKey(usage)}>{describeUsage(t, usage)}</li>
            ))}
          </ul>
        </div>
      )}
      {remove.isError && <AppErrorMessage error={remove.error} />}
      <DialogFooter>
        <Button variant="ghost" onClick={() => onClose(null)}>
          {t("createWorld.cancel")}
        </Button>
        <Button
          variant="destructive"
          disabled={remove.isPending || usages.isPending}
          onClick={() =>
            remove.mutate(file ? [file.assetId] : font.files.map((each) => each.assetId), {
              onSuccess: () => onClose(what),
            })
          }
        >
          {used.length > 0 && !file?.replaced ? t("media.deleteAnyway") : t("media.delete")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/**
 * « Polices » section of the world settings (ADR 0020): the world's fonts,
 * with their styles, what their files say of their licence, and where they
 * are used; import and delete.
 */
export function FontsSection() {
  const { t } = useTranslation();
  const fonts = useWorldFonts();
  const importFonts = useImportFonts();
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [notice, setNotice] = useState("");

  const chooseFiles = async () => {
    const paths = await pickFontFiles(t("fonts.importPickerTitle"), t("fonts.fileFilter"));
    if (paths.length === 0) return;
    setNotice("");
    const { imported } = await importFonts.mutateAsync(paths);
    const added = imported.filter((font) => font.created);
    const known = imported.filter((font) => !font.created);
    const names = (list: typeof imported) =>
      [...new Set(list.map((font) => font.family))].join(", ");
    setNotice(
      [
        added.length > 0 && t("fonts.imported", { count: added.length, names: names(added) }),
        known.length > 0 && t("fonts.alreadyThere", { names: names(known) }),
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted-foreground">{t("fonts.sectionText")}</p>
        <Button onClick={() => void chooseFiles()} disabled={importFonts.isPending}>
          <Upload />
          {t("fonts.import")}
        </Button>
      </div>
      {importFonts.isPending && (
        <p className="text-sm text-muted-foreground">{t("fonts.importing")}</p>
      )}
      <p aria-live="polite" className="text-sm empty:hidden">
        {notice}
      </p>
      {importFonts.data?.failed.map(({ name, error }) => (
        <div key={name} className="flex flex-col gap-1">
          <p className="text-sm font-medium break-all">{name}</p>
          <AppErrorMessage error={error} />
        </div>
      ))}
      {fonts.isError && <AppErrorMessage error={fonts.error} />}
      {fonts.data?.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center">
          <Type aria-hidden className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("fonts.empty")}</p>
        </div>
      )}
      {fonts.data && fonts.data.length > 0 && (
        <ul aria-label={t("fonts.group.world")} className="flex flex-col gap-3">
          {fonts.data.map((font) => (
            <FontCard key={font.family} font={font} onDelete={setDeleting} />
          ))}
        </ul>
      )}
      <DeleteFontDialog
        deleting={deleting}
        onClose={(deleted) => {
          setDeleting(null);
          if (deleted) {
            importFonts.reset();
            setNotice(t("fonts.deleted", { name: deleted }));
          }
        }}
      />
    </div>
  );
}
