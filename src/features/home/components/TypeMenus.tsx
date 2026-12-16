import { useQuery } from "@tanstack/react-query";
import { LayoutGrid, ListChecks, Shapes } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { kindIcon, propertyKeys } from "@/features/properties";
import { type CardType, commands, type HomeBlock, type HomeLayout } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";
import { type BlockOptions, MAX_PROPERTIES, setOptions } from "../layout/model";

/** Properties defined on a type (the same query as the types screen), none without a type. */
function useTypeProperties(typeId: string | null | undefined) {
  return useQuery({
    queryKey: propertyKeys.ofType(typeId ?? ""),
    queryFn: () => unwrap(commands.listTypeProperties(typeId ?? "")),
    enabled: Boolean(typeId),
  });
}

/** The types, each followed by its subtypes (shown indented). */
function typeTree(types: CardType[]): { type: CardType; sub: boolean }[] {
  return types
    .filter((type) => type.parentId === null)
    .flatMap((type) => [
      { type, sub: false },
      ...types
        .filter((candidate) => candidate.parentId === type.id)
        .map((child) => ({ type: child, sub: true })),
    ]);
}

function TypeLabel({ type, sub }: { type: CardType; sub: boolean }) {
  const Icon = typeIcon(type.icon);
  return (
    <span className={sub ? "flex items-center gap-2 pl-4" : "flex items-center gap-2"}>
      <Icon aria-hidden className="size-4" style={{ color: typeColor(type.color) }} />
      {type.name}
    </span>
  );
}

/**
 * « Fiches d'un type › <type> » in « Ajouter un bloc »: the block is added
 * with the type chosen.
 */
export function AddTypeCardsItem({ onAdd }: { onAdd: (options: BlockOptions) => void }) {
  const { t } = useTranslation();
  const types = useCardTypes();
  const tree = typeTree(types.data ?? []);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <LayoutGrid />
        {t("home.typeCards.title")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
        {tree.length === 0 ? (
          <DropdownMenuItem disabled>{t("home.typeCards.noTypes")}</DropdownMenuItem>
        ) : (
          tree.map(({ type, sub }) => (
            <DropdownMenuItem key={type.id} onSelect={() => onAdd({ typeId: type.id })}>
              <TypeLabel type={type} sub={sub} />
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** The properties a block's cards can show: its type's parent's first, then its type's. */
function useBlockProperties(block: HomeBlock) {
  const types = useCardTypes();
  const type = types.data?.find((candidate) => candidate.id === block.typeId);
  const parent = useTypeProperties(type?.parentId);
  const own = useTypeProperties(type?.id);
  return {
    type,
    properties: [...(type?.parentId ? (parent.data ?? []) : []), ...(own.data ?? [])],
    loaded: own.isSuccess && (!type?.parentId || parent.isSuccess),
  };
}

/**
 * The options of a « Fiches d'un type » block in its menu: its type (a new
 * type forgets the properties chosen), and « Propriétés montrées… », which
 * opens their dialog (`onEditProperties`).
 */
export function TypeCardsOptions({
  block,
  onChange,
  onEditProperties,
}: {
  block: HomeBlock;
  onChange: (change: (layout: HomeLayout) => HomeLayout) => void;
  onEditProperties: () => void;
}) {
  const { t } = useTranslation();
  const types = useCardTypes();
  const all = types.data ?? [];
  const type = all.find((candidate) => candidate.id === block.typeId);
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Shapes />
          {t("home.typeCards.type")}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
          <DropdownMenuRadioGroup
            value={block.typeId ?? ""}
            onValueChange={(typeId) =>
              onChange((layout) => setOptions(layout, block.id, { typeId, properties: [] }))
            }
          >
            {typeTree(all).map(({ type: option, sub }) => (
              <DropdownMenuRadioItem key={option.id} value={option.id}>
                <TypeLabel type={option} sub={sub} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem disabled={!type} onSelect={onEditProperties}>
        <ListChecks />
        {t("home.typeCards.properties")}
      </DropdownMenuItem>
    </>
  );
}

/**
 * « Propriétés montrées » (#654): the type's properties as a checklist, four
 * at most (a counter says how many; the others are disabled at four), shown
 * in the order they are ticked. « Terminé » keeps the choice, « Annuler » or
 * Escape changes nothing. The focus starts on the first box and goes back to
 * the block's menu (`onClosed`).
 */
export function PropertiesDialog({
  block,
  open,
  onOpenChange,
  onSave,
  onClosed,
}: {
  block: HomeBlock;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (properties: string[]) => void;
  onClosed: () => void;
}) {
  const { t } = useTranslation();
  const { type, properties, loaded } = useBlockProperties(block);
  const [picked, setPicked] = useState<string[]>([]);
  // A property deleted since it was chosen is neither counted nor kept.
  const chosen = loaded
    ? picked.filter((id) => properties.some((property) => property.id === id))
    : picked;
  const counterId = useId();

  // Each opening starts from what the block shows.
  useEffect(() => {
    if (open) setPicked(block.properties ?? []);
  }, [open, block.properties]);

  const toggle = (id: string) =>
    setPicked(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t("home.typeCards.propertiesTitle", { type: type?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("home.typeCards.propertiesHelp")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {properties.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("home.typeCards.noProperties")}</p>
          ) : (
            <fieldset aria-describedby={counterId} className="flex flex-col gap-1">
              <legend className="sr-only">{t("home.typeCards.properties")}</legend>
              <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-md border border-border p-1">
                {properties.map((property) => {
                  const checked = chosen.includes(property.id);
                  const full = !checked && chosen.length >= MAX_PROPERTIES;
                  const Icon = kindIcon(property.kind);
                  return (
                    <li key={property.id}>
                      <label
                        className={
                          full
                            ? "flex cursor-not-allowed items-center gap-2 rounded-sm px-2 py-1.5 text-sm opacity-50"
                            : "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                        }
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={full}
                          onChange={() => toggle(property.id)}
                          className="accent-primary"
                        />
                        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{property.label}</span>
                        {checked && (
                          // Its place under the card's name, for the eye only.
                          <span aria-hidden className="text-xs text-muted-foreground tabular-nums">
                            {chosen.indexOf(property.id) + 1}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}
          <p id={counterId} aria-live="polite" className="mt-2 text-xs text-muted-foreground">
            {t("home.typeCards.propertiesCount", { count: chosen.length, max: MAX_PROPERTIES })}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("home.typeCards.cancel")}
          </Button>
          <Button
            onClick={() => {
              onSave(chosen);
              onOpenChange(false);
            }}
          >
            {t("home.typeCards.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
