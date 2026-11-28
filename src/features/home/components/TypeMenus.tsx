import { useQuery } from "@tanstack/react-query";
import { LayoutGrid, ListChecks, Shapes } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { propertyKeys } from "@/features/properties";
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

/**
 * The options of a « Fiches d'un type » block in its menu: its type (a new
 * type forgets the properties chosen) and the properties its cards show,
 * four at most, in the order they are ticked.
 */
export function TypeCardsOptions({
  block,
  onChange,
}: {
  block: HomeBlock;
  onChange: (change: (layout: HomeLayout) => HomeLayout) => void;
}) {
  const { t } = useTranslation();
  const types = useCardTypes();
  const all = types.data ?? [];
  const type = all.find((candidate) => candidate.id === block.typeId);
  // A subtype's cards show its type's properties first.
  const parent = useTypeProperties(type?.parentId);
  const own = useTypeProperties(type?.id);
  const properties = [...(type?.parentId ? (parent.data ?? []) : []), ...(own.data ?? [])];
  const chosen = block.properties ?? [];
  const set = (options: BlockOptions) =>
    onChange((layout) => setOptions(layout, block.id, options));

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
            onValueChange={(typeId) => set({ typeId, properties: [] })}
          >
            {typeTree(all).map(({ type: option, sub }) => (
              <DropdownMenuRadioItem key={option.id} value={option.id}>
                <TypeLabel type={option} sub={sub} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!type}>
          <ListChecks />
          {t("home.typeCards.properties")}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
          {properties.length === 0 ? (
            <DropdownMenuItem disabled>{t("home.typeCards.noProperties")}</DropdownMenuItem>
          ) : (
            properties.map((property) => {
              const checked = chosen.includes(property.id);
              const full = !checked && chosen.length >= MAX_PROPERTIES;
              return (
                <DropdownMenuCheckboxItem
                  key={property.id}
                  checked={checked}
                  disabled={full}
                  {...(full ? { title: t("home.typeCards.propertiesMax") } : {})}
                  onCheckedChange={(on) =>
                    set({
                      properties: on
                        ? [...chosen, property.id]
                        : chosen.filter((id) => id !== property.id),
                    })
                  }
                >
                  {property.label}
                </DropdownMenuCheckboxItem>
              );
            })
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
