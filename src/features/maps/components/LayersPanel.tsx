import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  MoreHorizontal,
  Pencil,
  Pentagon,
  Plus,
  SquareUser,
  Trash2,
  Type as TypeIcon,
} from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { MapContent, MapLayer } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import {
  addLayer,
  type LayerElement,
  layerElements,
  layerItemCount,
  moveLayer,
  neighbourLayer,
  removeLayer,
  renameLayer,
  setLayerVisible,
} from "../layers";

/** How an element is shown in the list: its name, its accessible name and its icon. */
export type ElementInfo = {
  name: string;
  label: string;
  icon: "card" | "pin" | "text" | "zone";
};

const ICONS = { card: SquareUser, pin: MapPin, text: TypeIcon, zone: Pentagon } as const;

type LayersPanelProps = {
  content: MapContent;
  update: (change: (previous: MapContent) => MapContent) => void;
  activeLayerId: string;
  onActiveLayerChange: (id: string) => void;
  /** Name, accessible name and icon of a pin, text or zone (#626). */
  elementInfo: (element: LayerElement) => ElementInfo;
  /** The pin, zone or text selected on the map. */
  selectedElementId: string | null;
  /** An element clicked in the list: select it on the map and centre on it. */
  onSelectElement: (element: LayerElement) => void;
};

/** A row of the tree, in the order shown: a layer or one of its elements. */
type Row =
  | { kind: "layer"; layer: MapLayer; key: string }
  | { kind: "element"; layer: MapLayer; element: LayerElement; key: string };

/**
 * The layers of a map (M4 step 4.4), top layer first: an eye to hide or
 * show each one, the active layer (which receives new pins, zones and
 * texts) chosen by a click; rename, move up / down (also Alt+↑ / Alt+↓)
 * and delete from its menu. Each layer unfolds to list its pins, texts and
 * zones (#626); a click on one selects it on the map and centres on it.
 *
 * A tree (WAI-ARIA): one tab stop, ↑ ↓ Home End move, → unfolds then goes
 * in, ← folds then goes back to the layer, Enter or Space picks (the active
 * layer, or the element), F2 renames, Shift+F10 opens the layer's menu.
 * The eye and the menu button are for the pointer; their actions are in
 * the menu too.
 */
export function LayersPanel({
  content,
  update,
  activeLayerId,
  onActiveLayerChange,
  elementInfo,
  selectedElementId,
  onSelectElement,
}: LayersPanelProps) {
  const { t } = useTranslation();
  const [renaming, setRenaming] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  // Set when « Rename » closed a layer's menu: the field takes the focus then.
  const renamedFromMenu = useRef(false);
  const [deleting, setDeleting] = useState<MapLayer | null>(null);
  // Layers unfolded to show their elements (folded by default).
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // The row that holds the tree's tab stop.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // The layer whose menu is open (opened from the keyboard too).
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Top layer first, as it is drawn over the others.
  const listed = [...content.layers].reverse();
  const count = content.layers.length;
  const elementsOf = new Map(listed.map((layer) => [layer.id, layerElements(content, layer.id)]));
  const rows: Row[] = listed.flatMap((layer) => [
    { kind: "layer" as const, layer, key: layer.id },
    ...(open.has(layer.id)
      ? (elementsOf.get(layer.id) ?? []).map((element) => ({
          kind: "element" as const,
          layer,
          element,
          key: `${layer.id}/${element.id}`,
        }))
      : []),
  ]);
  // The tab stop stays on a row that exists: the active layer otherwise.
  const tabStop = rows.some((row) => row.key === focusKey) ? focusKey : activeLayerId;

  const focusRow = (key: string | undefined) => {
    if (!key) return;
    setFocusKey(key);
    panel.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`)?.focus();
  };
  const setLayerOpen = (id: string, unfolded: boolean) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (unfolded) next.add(id);
      else next.delete(id);
      return next;
    });

  const add = () => {
    const id = crypto.randomUUID();
    update((previous) =>
      addLayer(previous, {
        id,
        name: t("maps.layers.newName", { index: previous.layers.length + 1 }),
      }),
    );
    onActiveLayerChange(id);
    setFocusKey(id);
    setRenaming(id);
  };
  /** Moves a layer one step up (+1, drawn later) or down (-1). */
  const shift = (layer: MapLayer, step: 1 | -1) =>
    update((previous) =>
      moveLayer(
        previous,
        layer.id,
        previous.layers.findIndex((other) => other.id === layer.id) + step,
      ),
    );
  const toggleVisible = (layer: MapLayer) =>
    update((previous) => setLayerVisible(previous, layer.id, !layer.visible));

  const onRowKeyDown = (event: KeyboardEvent, row: Row) => {
    // Keys typed in the rename field, or meant for a button of the row, stay there.
    if (event.target !== event.currentTarget) return;
    const at = rows.findIndex((other) => other.key === row.key);
    const hasElements = (elementsOf.get(row.layer.id)?.length ?? 0) > 0;
    const unfolded = open.has(row.layer.id);
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (row.kind === "layer" && event.altKey && event.key === "ArrowUp") {
      handled();
      shift(row.layer, 1);
    } else if (row.kind === "layer" && event.altKey && event.key === "ArrowDown") {
      handled();
      shift(row.layer, -1);
    } else if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    } else if (event.key === "ArrowDown") {
      handled();
      focusRow(rows[at + 1]?.key);
    } else if (event.key === "ArrowUp") {
      handled();
      focusRow(rows[at - 1]?.key);
    } else if (event.key === "Home") {
      handled();
      focusRow(rows[0]?.key);
    } else if (event.key === "End") {
      handled();
      focusRow(rows.at(-1)?.key);
    } else if (event.key === "ArrowRight") {
      handled();
      if (row.kind !== "layer" || !hasElements) return;
      if (!unfolded) setLayerOpen(row.layer.id, true);
      else focusRow(rows[at + 1]?.key);
    } else if (event.key === "ArrowLeft") {
      handled();
      if (row.kind === "element") focusRow(row.layer.id);
      else if (unfolded) setLayerOpen(row.layer.id, false);
    } else if (event.key === "Enter" || event.key === " ") {
      handled();
      if (row.kind === "layer") onActiveLayerChange(row.layer.id);
      else onSelectElement(row.element);
    } else if (row.kind === "layer" && event.key === "F2") {
      handled();
      setRenaming(row.layer.id);
    } else if (
      row.kind === "layer" &&
      (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
    ) {
      handled();
      setMenuFor(row.layer.id);
    }
  };

  return (
    <section ref={panel} aria-labelledby="map-layers-title" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="map-layers-title" className="flex items-center gap-1.5 text-sm font-medium">
          <Layers aria-hidden className="size-4" />
          {t("maps.layers.title")}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("maps.layers.add")}
          title={t("maps.layers.add")}
          onClick={add}
        >
          <Plus />
        </Button>
      </div>
      <div role="tree" aria-label={t("maps.layers.title")} className="flex flex-col gap-0.5">
        {listed.map((layer, position) => {
          const index = content.layers.indexOf(layer);
          const active = layer.id === activeLayerId;
          const elements = elementsOf.get(layer.id) ?? [];
          const unfolded = open.has(layer.id) && elements.length > 0;
          const row: Row = { kind: "layer", layer, key: layer.id };
          return (
            <div
              key={layer.id}
              role="treeitem"
              data-row={layer.id}
              tabIndex={tabStop === layer.id ? 0 : -1}
              aria-label={layer.name}
              aria-level={1}
              aria-posinset={position + 1}
              aria-setsize={listed.length}
              aria-expanded={elements.length > 0 ? unfolded : undefined}
              aria-current={active ? "true" : undefined}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown F2 Shift+F10"
              onFocus={(event) => {
                if (event.target === event.currentTarget) setFocusKey(layer.id);
              }}
              onKeyDown={(event) => onRowKeyDown(event, row)}
              className="group/layer rounded-md outline-none focus-visible:[&>div:first-child]:ring-3 focus-visible:[&>div:first-child]:ring-ring/50"
            >
              <div
                className={cn(
                  "flex items-center gap-1 rounded-md pr-1",
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
                )}
              >
                {elements.length > 0 ? (
                  <ChevronRight
                    aria-hidden
                    data-open={unfolded}
                    onClick={() => setLayerOpen(layer.id, !unfolded)}
                    className="size-4 shrink-0 cursor-pointer text-muted-foreground transition-transform duration-(--bz-duration-fast) data-[open=true]:rotate-90"
                  />
                ) : (
                  <span aria-hidden className="size-4 shrink-0" />
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  tabIndex={-1}
                  aria-label={t(layer.visible ? "maps.layers.hide" : "maps.layers.show", {
                    name: layer.name,
                  })}
                  aria-pressed={!layer.visible}
                  onClick={() => toggleVisible(layer)}
                >
                  {layer.visible ? <Eye /> : <EyeOff className="text-muted-foreground" />}
                </Button>
                {renaming === layer.id ? (
                  <RenameField
                    layer={layer}
                    onDone={(name, withKey) => {
                      if (name !== null) {
                        update((previous) => renameLayer(previous, layer.id, name));
                      }
                      setRenaming(null);
                      // Enter or Escape: back to the row (a click elsewhere keeps its focus).
                      if (withKey) focusRow(layer.id);
                    }}
                  />
                ) : (
                  // The row is the tree item: a click on the name makes the layer active.
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the tree item has the keys
                  // biome-ignore lint/a11y/noStaticElementInteractions: the tree item has the role
                  <span
                    onClick={() => onActiveLayerChange(layer.id)}
                    onDoubleClick={() => setRenaming(layer.id)}
                    className={cn(
                      "min-w-0 flex-1 cursor-default truncate rounded-sm px-1 py-1 text-left text-sm",
                      !layer.visible && "text-muted-foreground",
                    )}
                  >
                    {layer.name}
                  </span>
                )}
                <DropdownMenu
                  open={menuFor === layer.id}
                  onOpenChange={(opened) => setMenuFor(opened ? layer.id : null)}
                >
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      tabIndex={-1}
                      aria-label={t("maps.layers.actions", { name: layer.name })}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    // The menu would give the focus back to its button, which
                    // would end the rename at once (the field blurs); otherwise
                    // it goes back to the layer's row, the tree's tab stop.
                    onCloseAutoFocus={(event) => {
                      event.preventDefault();
                      if (!renamedFromMenu.current) {
                        focusRow(layer.id);
                        return;
                      }
                      renamedFromMenu.current = false;
                      panel.current
                        ?.querySelector<HTMLInputElement>(
                          `input[aria-label="${t("maps.layers.nameLabel")}"]`,
                        )
                        ?.focus();
                    }}
                  >
                    <DropdownMenuItem onSelect={() => toggleVisible(layer)}>
                      {layer.visible ? <EyeOff /> : <Eye />}
                      {t(layer.visible ? "maps.layers.hideShort" : "maps.layers.showShort")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        renamedFromMenu.current = true;
                        setRenaming(layer.id);
                      }}
                    >
                      <Pencil />
                      {t("maps.layers.rename")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={index === count - 1}
                      onSelect={() => shift(layer, 1)}
                    >
                      <ArrowUp />
                      {t("maps.layers.up")}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onSelect={() => shift(layer, -1)}>
                      <ArrowDown />
                      {t("maps.layers.down")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={count === 1}
                      onSelect={() => {
                        if (layerItemCount(content, layer.id) === 0) {
                          update((previous) => removeLayer(previous, layer.id, "delete"));
                        } else {
                          setDeleting(layer);
                        }
                      }}
                    >
                      <Trash2 />
                      {t("maps.layers.delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {unfolded && (
                // biome-ignore lint/a11y/useSemanticElements: the elements of a tree item (ARIA), not a form fieldset.
                <div role="group" className="mt-0.5 flex flex-col gap-0.5">
                  {elements.map((element, at) => {
                    const info = elementInfo(element);
                    const Icon = ICONS[info.icon];
                    const key = `${layer.id}/${element.id}`;
                    const selected = element.id === selectedElementId;
                    return (
                      <div
                        key={element.id}
                        role="treeitem"
                        data-row={key}
                        tabIndex={tabStop === key ? 0 : -1}
                        aria-label={info.label}
                        aria-level={2}
                        aria-posinset={at + 1}
                        aria-setsize={elements.length}
                        aria-selected={selected}
                        onFocus={(event) => {
                          if (event.target === event.currentTarget) setFocusKey(key);
                        }}
                        onClick={() => onSelectElement(element)}
                        onKeyDown={(event) =>
                          onRowKeyDown(event, { kind: "element", layer, element, key })
                        }
                        className={cn(
                          "flex cursor-default items-center gap-1.5 rounded-md py-1 pr-1 pl-7 text-sm outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                          selected && "bg-accent/70 text-accent-foreground",
                          !layer.visible && "text-muted-foreground",
                        )}
                      >
                        <Icon aria-hidden className="size-3.5 shrink-0" />
                        <span className="min-w-0 truncate">{info.name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <DeleteLayerDialog
        content={content}
        layer={deleting}
        onClose={() => setDeleting(null)}
        onDelete={(keep) => {
          if (deleting) update((previous) => removeLayer(previous, deleting.id, keep));
          setDeleting(null);
        }}
      />
    </section>
  );
}

/** The layer's name, edited in place: Enter or leaving saves, Escape cancels. */
function RenameField({
  layer,
  onDone,
}: {
  layer: MapLayer;
  /** `withKey`: ended with Enter or Escape (not by leaving the field). */
  onDone: (name: string | null, withKey: boolean) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(layer.name);
  const done = useRef(false);
  const finish = (withKey: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(name.trim() === "" ? null : name.trim(), withKey);
  };
  return (
    <Input
      autoFocus
      aria-label={t("maps.layers.nameLabel")}
      value={name}
      maxLength={200}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => finish(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape" && !done.current) {
          done.current = true;
          onDone(null, true);
        }
      }}
      className="h-7 min-w-0 flex-1 px-1 text-sm"
    />
  );
}

/** Deleting a layer that holds something: move it to the neighbour layer, or delete it too. */
function DeleteLayerDialog({
  content,
  layer,
  onClose,
  onDelete,
}: {
  content: MapContent;
  layer: MapLayer | null;
  onClose: () => void;
  onDelete: (keep: "move" | "delete") => void;
}) {
  const { t } = useTranslation();
  const neighbour = layer ? neighbourLayer(content, layer.id) : undefined;
  return (
    <Dialog open={layer !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("maps.layers.deleteTitle", { name: layer?.name ?? "" })}</DialogTitle>
          <DialogDescription>
            {t("maps.layers.deleteDescription", {
              count: layer ? layerItemCount(content, layer.id) : 0,
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button variant="ghost" onClick={onClose}>
            {t("createWorld.cancel")}
          </Button>
          <Button variant="secondary" onClick={() => onDelete("move")}>
            {t("maps.layers.deleteMove", { name: neighbour?.name ?? "" })}
          </Button>
          <Button variant="destructive" onClick={() => onDelete("delete")}>
            {t("maps.layers.deleteAll")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
