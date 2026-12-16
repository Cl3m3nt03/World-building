import {
  type Active,
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  type KeyboardCoordinateGetter,
  type Over,
  PointerSensor,
  pointerWithin,
  type UniqueIdentifier,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, type SortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns2,
  FoldVertical,
  GripVertical,
  ListOrdered,
  MoreHorizontal,
  Plus,
  Rows2,
  Trash2,
} from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { HomeBlock, HomeBlockKind, HomeLayout, HomeSort } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import { applyDrop, type Drop, dropAt, type Ghost, ghostOf, keyboardTarget } from "../layout/drop";
import {
  type BlockOptions,
  COLUMNS,
  countOf,
  find,
  flat,
  free,
  LIST_OPTIONS,
  leaveLine,
  MAX_LINE_BLOCKS,
  MAX_ROWS,
  MIN_ROWS,
  MIN_SPAN,
  maxSpan,
  moveInLine,
  moveLine,
  placeBeside,
  ROW_REM,
  resize,
  setOptions,
  setRows,
  sortOf,
} from "../layout/model";
import { PromptKeyboardSensor } from "../layout/promptKeyboardSensor";
import { BLOCK_LOOKS, SORT_LABELS, useBlockTitle } from "./HomeBlocks";
import { AddTypeCardsItem, PropertiesDialog, TypeCardsOptions } from "./TypeMenus";

/** While a block is dragged, the others stay in place: a line shows where it would land. */
const stayInPlace: SortingStrategy = () => null;

/** Under the pointer first (large blocks), otherwise the nearest (keyboard). */
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  return within.length > 0 ? within : closestCenter(args);
};

/**
 * With the keyboard, an arrow carries the block onto the nearest block or
 * free place that way, centred on it (so that it is the one under it). The
 * sortable getter aimed at the target's corner, which could leave the block
 * over itself, at the end of a line above a free place for instance.
 * `onTarget` is told that target at once, before dnd-kit reports it.
 */
const homeKeyboardCoordinates = (
  event: Parameters<KeyboardCoordinateGetter>[0],
  {
    context: { active, collisionRect, droppableRects, droppableContainers },
  }: Parameters<KeyboardCoordinateGetter>[1],
  onTarget: (id: string) => void,
) => {
  if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.code)) return undefined;
  event.preventDefault();
  if (!active || !collisionRect) return undefined;
  const targets = droppableContainers
    .getEnabled()
    .filter((entry) => entry.id !== active.id)
    .flatMap((entry) => {
      const rect = droppableRects.get(entry.id);
      return rect ? [{ id: String(entry.id), rect }] : [];
    });
  const id = keyboardTarget(collisionRect, targets, event.code);
  const rect = id === null ? undefined : droppableRects.get(id);
  if (id === null || !rect) return undefined;
  onTarget(id);
  return {
    x: rect.left + rect.width / 2 - collisionRect.width / 2,
    y: rect.top + rect.height / 2 - collisionRect.height / 2,
  };
};

/** Id of the free place of a line, as a drop target. */
const freeId = (lineIndex: number) => `free:${lineIndex}`;
const freeLine = (id: UniqueIdentifier) =>
  typeof id === "string" && id.startsWith("free:") ? Number(id.slice(5)) : null;

/** Gives the focus to the first element matching `selector`, once the page has changed. */
export function focusLater(selector: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
}

type Props = {
  layout: HomeLayout;
  editing: boolean;
  /** Changes the layout (saved a moment later). */
  onChange: (change: (layout: HomeLayout) => HomeLayout) => void;
  /** Removes a block (with « Annuler » in a notification). */
  onRemove: (block: HomeBlock) => void;
  /** Kinds « + » can add, and adding one at the free place of a line. */
  addable: HomeBlockKind[];
  /** Returns the new block's id. */
  onAdd: (kind: HomeBlockKind, lineIndex: number, options?: BlockOptions) => string;
  /** What a block shows. */
  render: (block: HomeBlock) => ReactNode;
};

/**
 * The blocks of the Home, line by line (#646). Out of the layout mode, they
 * read as a page. In it, each block has a handle (drag it, or Space then
 * arrows) and a menu to move or remove it; the border on its right sets its
 * width (pointer, or ← → once focused); a free place shows « + ».
 */
export function HomeLayoutView({
  layout,
  editing,
  onChange,
  onRemove,
  addable,
  onAdd,
  render,
}: Props) {
  const { t } = useTranslation();
  const [drop, setDrop] = useState<Drop | null>(null);
  /** The block being dragged: a label follows the pointer, the block stays in place. */
  const [dragged, setDragged] = useState<HomeBlock | null>(null);
  const lastOver = useRef<UniqueIdentifier | null>(null);
  /**
   * The target the last arrow led to (`null` with the pointer). dnd-kit
   * reports it a little after the key: the preview and the drop use this one,
   * so a drop pressed at once lands there too (#699).
   */
  const keyboardOver = useRef<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(PromptKeyboardSensor, {
      coordinateGetter: (event, args) =>
        homeKeyboardCoordinates(event, args, (id) => {
          keyboardOver.current = id;
        }),
    }),
  );
  const blocks = flat(layout);
  const title = useBlockTitle();
  const name = (block: HomeBlock | undefined) => (block ? title(block) : "");

  const at = (id: UniqueIdentifier | undefined) => {
    const index = blocks.findIndex((block) => block.id === id);
    return { name: name(blocks[index]), position: index + 1, count: blocks.length };
  };
  const accessibility = {
    screenReaderInstructions: { draggable: t("home.layout.dragInstructions") },
    announcements: {
      onDragStart: ({ active }: { active: Active }) => {
        lastOver.current = active.id;
        return t("home.layout.picked", at(active.id));
      },
      onDragOver: ({ active, over }: { active: Active; over: Over | null }) => {
        if (!over || over.id === lastOver.current) return undefined;
        lastOver.current = over.id;
        const line = freeLine(over.id);
        if (line !== null)
          return t("home.layout.overFree", { name: at(active.id).name, line: line + 1 });
        return t("home.layout.over", { ...at(over.id), name: at(active.id).name });
      },
      onDragMove: () => undefined,
      onDragEnd: ({ active }: { active: Active }) => t("home.layout.dropped", at(active.id)),
      onDragCancel: ({ active }: { active: Active }) => t("home.layout.cancelled", at(active.id)),
    },
  };

  /** Where the block `id` carried with the keyboard lands over `target`. */
  const keyboardDrop = (id: string, target: UniqueIdentifier): Drop | null => {
    const freeAt = freeLine(target);
    if (freeAt !== null) return { kind: "free", lineIndex: freeAt };
    const from = find(layout, id);
    const to = find(layout, String(target));
    if (!from || !to) return null;
    return {
      kind: "line",
      lineIndex: to.lineIndex,
      where: from.lineIndex < to.lineIndex ? "after" : "before",
    };
  };

  /**
   * With the pointer (#657), over another block: its left or right quarter
   * puts the dragged one beside it (unless that line is full), its upper or
   * lower half on a line of its own before or after the other's line; over
   * a free place, into it. With the keyboard, the block goes before or
   * after the line it reaches, or into a free place. A preview shows where
   * it lands, and how wide.
   */
  const onDragMove = ({ active, over, activatorEvent, delta }: DragMoveEvent) => {
    const next = (() => {
      const id = String(active.id);
      if (keyboardOver.current !== null) return keyboardDrop(id, keyboardOver.current);
      if (!over || over.id === active.id) return null;
      // A free place is taken the same way with the pointer and the keyboard.
      if (freeLine(over.id) !== null) return keyboardDrop(id, over.id);
      const pointer = activatorEvent as Partial<MouseEvent>;
      if (typeof pointer.clientX === "number" && typeof pointer.clientY === "number")
        return dropAt(
          layout,
          id,
          String(over.id),
          over.rect,
          pointer.clientX + delta.x,
          pointer.clientY + delta.y,
        );
      return keyboardDrop(id, over.id);
    })();
    // A drop that changes nothing shows nothing.
    setDrop(next && ghostOf(layout, String(active.id), next) ? next : null);
  };
  const onDragEnd = ({ active }: DragEndEvent) => {
    const id = String(active.id);
    const hint = keyboardOver.current === null ? drop : keyboardDrop(id, keyboardOver.current);
    keyboardOver.current = null;
    setDrop(null);
    setDragged(null);
    if (!hint || !ghostOf(layout, id, hint)) return;
    onChange((previous) => applyDrop(previous, id, hint));
    focusLater(`[data-home-handle="${id}"]`);
  };
  const ghost = dragged && drop ? ghostOf(layout, dragged.id, drop) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) => {
        keyboardOver.current = null;
        setDragged(blocks.find((block) => block.id === active.id) ?? null);
      }}
      onDragMove={onDragMove}
      // The target can change without a move (the keyboard's), and a move can come before it.
      onDragOver={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        keyboardOver.current = null;
        setDrop(null);
        setDragged(null);
      }}
      accessibility={accessibility}
    >
      <SortableContext
        items={blocks.map((block) => block.id)}
        strategy={stayInPlace}
        disabled={!editing}
      >
        <div className="@container flex flex-col gap-4">
          {layout.lines.map((line, lineIndex) => {
            const room = free(line);
            return (
              <div
                // The first block names the line: it keeps its place in the page while it stays first.
                key={line.blocks[0]?.id}
                data-home-line={lineIndex}
                className="relative grid items-start gap-4 @min-[40rem]:grid-cols-12"
              >
                {ghost?.lineIndex === lineIndex && dragged && (
                  <DropPreview ghost={ghost} name={name(dragged)} kind={dragged.kind} />
                )}
                {line.blocks.map((block, column) => (
                  <LayoutBlock
                    key={block.id}
                    block={block}
                    name={name(block)}
                    editing={editing}
                    place={{
                      lineIndex,
                      column,
                      lineCount: layout.lines.length,
                      lineSize: line.blocks.length,
                      canJoinPrevious:
                        lineIndex > 0 &&
                        (layout.lines[lineIndex - 1]?.blocks.length ?? MAX_LINE_BLOCKS) <
                          MAX_LINE_BLOCKS,
                    }}
                    maxSpan={maxSpan(layout, block.id)}
                    onChange={onChange}
                    onRemove={() => onRemove(block)}
                  >
                    {render(block)}
                  </LayoutBlock>
                ))}
                {editing && room >= MIN_SPAN && line.blocks.length < MAX_LINE_BLOCKS && (
                  <FreePlace
                    lineIndex={lineIndex}
                    span={room}
                    active={drop?.kind === "free" && drop.lineIndex === lineIndex}
                    addable={addable}
                    onAdd={(kind, options) => onAdd(kind, lineIndex, options)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </SortableContext>
      {/* No drop animation: the block lands where the line showed, not where it came from. */}
      <DragOverlay dropAnimation={null}>
        {dragged && <DraggedBlock name={name(dragged)} kind={dragged.kind} />}
      </DragOverlay>
    </DndContext>
  );
}

/** The block under the pointer while it is carried: its emblem and its name. */
function DraggedBlock({ name, kind }: { name: string; kind: HomeBlockKind }) {
  const Icon = BLOCK_LOOKS[kind].icon;
  return (
    <div className="glass-panel flex w-64 max-w-[60vw] cursor-grabbing items-center gap-2 rounded-lg px-3 py-2.5 shadow-(--bz-shadow-panel) ring-1 ring-primary/40">
      <GripVertical aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <Icon aria-hidden className="size-4 shrink-0 text-primary" />
      <span className="rubric truncate">{name}</span>
    </div>
  );
}

/**
 * Where the dragged block will land (#657), drawn over the layout as it is,
 * nothing moving under the pointer: in a line, a dashed box at its place
 * and width (the other blocks of that line may share theirs once it is
 * dropped); for a new line, a band of its width in the gap before or after
 * the line.
 */
function DropPreview({ ghost, name, kind }: { ghost: Ghost; name: string; kind: HomeBlockKind }) {
  const Icon = BLOCK_LOOKS[kind].icon;
  const box = (
    <div
      data-home-drop-preview={ghost.at}
      style={{ "--start": ghost.start, "--span": ghost.span } as CSSProperties}
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-lg border-2 border-dashed border-primary bg-primary/15 px-3 py-2 text-primary @min-[40rem]:col-span-(--span) @min-[40rem]:col-start-(--start)",
        ghost.at !== "in" && "items-center",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="rubric truncate">{name}</span>
    </div>
  );
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 z-20 grid gap-4 @min-[40rem]:grid-cols-12",
        ghost.at === "in" && "inset-y-0",
        // A band of 2.5 rem centred on the gap between two lines.
        ghost.at === "before" && "top-[-0.5rem] h-10 -translate-y-1/2",
        ghost.at === "after" && "bottom-[-0.5rem] h-10 translate-y-1/2",
      )}
    >
      {box}
    </div>
  );
}

type Place = {
  lineIndex: number;
  column: number;
  lineCount: number;
  lineSize: number;
  /** The line above has room: the block can go beside its last block. */
  canJoinPrevious: boolean;
};

function LayoutBlock({
  block,
  name,
  editing,
  place,
  maxSpan: widest,
  onChange,
  onRemove,
  children,
}: {
  block: HomeBlock;
  name: string;
  editing: boolean;
  place: Place;
  maxSpan: number;
  onChange: Props["onChange"];
  onRemove: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id, disabled: !editing });
  const inLine = place.lineSize > 1;
  const list = LIST_OPTIONS[block.kind];
  const sort = sortOf(block);
  // After a move from the menu, the focus comes back to the block's menu.
  const moved = useRef(false);
  const removed = useRef(false);
  // « Propriétés montrées… » opens its dialog once the menu is gone.
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const openingProperties = useRef(false);
  const act = (change: (layout: HomeLayout) => HomeLayout) => {
    moved.current = true;
    onChange(change);
  };

  return (
    <div
      ref={setNodeRef}
      data-home-block={block.id}
      style={
        {
          "--span": block.span,
          transform: CSS.Translate.toString(transform),
          transition,
        } as CSSProperties
      }
      className={cn("relative min-w-0 @min-[40rem]:col-span-(--span)", isDragging && "opacity-50")}
    >
      <section
        aria-labelledby={headingId}
        data-home-section={block.id}
        // A height set in rows (#658): the content scrolls inside.
        style={block.rows ? { height: `${block.rows * ROW_REM}rem` } : undefined}
        className={cn(
          "glass-panel flex flex-col gap-3 rounded-lg p-4",
          editing && "ring-1 ring-border-strong",
        )}
      >
        {/* In the layout mode, the whole header carries the block (#657), its buttons aside. */}
        <div
          className={cn(
            "flex min-h-6 items-center gap-1",
            editing && "cursor-grab touch-none select-none active:cursor-grabbing",
          )}
          data-home-header={block.id}
          onPointerDown={
            editing
              ? (event) => {
                  const target = event.target as Element;
                  // Its buttons keep their own click; the handle carries the block too.
                  if (
                    target.closest("button:not([data-home-handle]), a, input, [role='separator']")
                  )
                    return;
                  listeners?.onPointerDown?.(event);
                }
              : undefined
          }
        >
          <h2 id={headingId} className="rubric min-w-0 truncate">
            {name}
          </h2>
          {/* A list in another order than its kind's says so. */}
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {list && sort !== list.sorts[0] && sort ? `· ${t(SORT_LABELS[sort])}` : ""}
          </span>
          {editing && (
            <>
              {list && (
                <CountControl block={block} name={name} counts={list.counts} onChange={onChange} />
              )}
              <Button
                ref={setActivatorNodeRef}
                variant="ghost"
                size="icon-xs"
                data-home-handle={block.id}
                aria-label={t("home.layout.drag", { name })}
                className="cursor-grab"
                {...attributes}
                // The pointer goes through the header; the keyboard through the handle.
                onKeyDown={
                  listeners?.onKeyDown as KeyboardEventHandler<HTMLButtonElement> | undefined
                }
              >
                <GripVertical />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    data-home-menu={block.id}
                    aria-label={t("home.layout.actions", { name })}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  onCloseAutoFocus={(event) => {
                    if (openingProperties.current) {
                      // The dialog takes the focus, not the menu's button.
                      openingProperties.current = false;
                      event.preventDefault();
                      return;
                    }
                    if (removed.current) {
                      // The block is gone: the focus goes to the layout bar.
                      removed.current = false;
                      event.preventDefault();
                      focusLater("[data-home-bar-add]:not(:disabled), [data-home-bar-done]");
                      return;
                    }
                    if (!moved.current) return;
                    moved.current = false;
                    // The block may have changed line: its menu is a new button.
                    event.preventDefault();
                    focusLater(`[data-home-menu="${block.id}"]`);
                  }}
                >
                  <DropdownMenuItem
                    disabled={place.lineIndex === 0}
                    onSelect={() => act((layout) => moveLine(layout, block.id, -1))}
                  >
                    <ArrowUp />
                    {inLine ? t("home.layout.moveLineUp") : t("home.layout.moveUp")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={place.lineIndex === place.lineCount - 1}
                    onSelect={() => act((layout) => moveLine(layout, block.id, 1))}
                  >
                    <ArrowDown />
                    {inLine ? t("home.layout.moveLineDown") : t("home.layout.moveDown")}
                  </DropdownMenuItem>
                  {inLine ? (
                    <>
                      <DropdownMenuItem
                        disabled={place.column === 0}
                        onSelect={() => act((layout) => moveInLine(layout, block.id, -1))}
                      >
                        <ArrowLeft />
                        {t("home.layout.moveLeft")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={place.column === place.lineSize - 1}
                        onSelect={() => act((layout) => moveInLine(layout, block.id, 1))}
                      >
                        <ArrowRight />
                        {t("home.layout.moveRight")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => act((layout) => leaveLine(layout, block.id))}
                      >
                        <Rows2 />
                        {t("home.layout.leaveLine")}
                      </DropdownMenuItem>
                    </>
                  ) : (
                    <DropdownMenuItem
                      disabled={!place.canJoinPrevious}
                      onSelect={() =>
                        act((layout) => {
                          const above = layout.lines[place.lineIndex - 1]?.blocks.at(-1);
                          return above ? placeBeside(layout, block.id, above.id, "right") : layout;
                        })
                      }
                    >
                      <Columns2 />
                      {t("home.layout.joinPrevious")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={!block.rows}
                    onSelect={() => act((layout) => setRows(layout, block.id, null))}
                  >
                    <FoldVertical />
                    {t("home.layout.autoHeight")}
                  </DropdownMenuItem>
                  {list && (
                    <>
                      <DropdownMenuSeparator />
                      {block.kind === "typeCards" && (
                        <TypeCardsOptions
                          block={block}
                          onChange={onChange}
                          onEditProperties={() => {
                            openingProperties.current = true;
                            setPropertiesOpen(true);
                          }}
                        />
                      )}
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <ArrowDownUp />
                          {t("home.sort.title")}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          <DropdownMenuRadioGroup
                            value={sort ?? ""}
                            onValueChange={(value) =>
                              onChange((layout) =>
                                setOptions(layout, block.id, { sort: value as HomeSort }),
                              )
                            }
                          >
                            {list.sorts.map((option) => (
                              <DropdownMenuRadioItem key={option} value={option}>
                                {t(SORT_LABELS[option])}
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <ListOrdered />
                          {t("home.count.title")}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          <CountItems block={block} counts={list.counts} onChange={onChange} />
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      removed.current = true;
                      onRemove();
                    }}
                  >
                    <Trash2 />
                    {t("home.layout.remove")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {block.kind === "typeCards" && (
                <PropertiesDialog
                  block={block}
                  open={propertiesOpen}
                  onOpenChange={setPropertiesOpen}
                  onSave={(properties) =>
                    onChange((layout) => setOptions(layout, block.id, { properties }))
                  }
                  onClosed={() => focusLater(`[data-home-menu="${block.id}"]`)}
                />
              )}
            </>
          )}
        </div>
        {/* While the layout changes, the blocks are shown, not used. */}
        <div
          className={cn(
            "flex min-w-0 flex-col",
            // It scrolls on the block's padding, so that entries set past its edges, rings and
            // lifted tiles are not cut.
            block.rows && "-m-2 min-h-0 flex-1 overflow-y-auto p-2",
          )}
          inert={editing}
        >
          {children}
        </div>
      </section>
      {editing && (
        <>
          <WidthBorder
            name={name}
            span={block.span}
            max={widest}
            onResize={(delta) => onChange((layout) => resize(layout, block.id, delta))}
          />
          <HeightBorder
            id={block.id}
            name={name}
            rows={block.rows ?? null}
            onResize={(rows) => onChange((layout) => setRows(layout, block.id, rows))}
          />
        </>
      )}
    </div>
  );
}

/** The counts a list block offers, as radio items (its menu and its count control). */
function CountItems({
  block,
  counts,
  onChange,
}: {
  block: HomeBlock;
  counts: readonly number[];
  onChange: Props["onChange"];
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenuRadioGroup
      value={String(countOf(block))}
      onValueChange={(value) =>
        onChange((layout) => setOptions(layout, block.id, { count: Number(value) }))
      }
    >
      {counts.map((option) => (
        <DropdownMenuRadioItem key={option} value={String(option)}>
          {t("home.count.value", { count: option })}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/**
 * How many items a list block shows, on the block itself in the layout mode
 * (#659): the number, which opens the counts it offers. The same choice is
 * in the block's menu.
 */
function CountControl({
  block,
  name,
  counts,
  onChange,
}: {
  block: HomeBlock;
  name: string;
  counts: readonly number[];
  onChange: Props["onChange"];
}) {
  const { t } = useTranslation();
  const count = countOf(block);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          data-home-count={block.id}
          aria-label={t("home.count.control", { name, count })}
          title={t("home.count.title")}
          className="tabular-nums text-muted-foreground"
        >
          <ListOrdered />
          {count}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t("home.count.title")}</DropdownMenuLabel>
        <CountItems block={block} counts={counts} onChange={onChange} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The border on the right of a block: dragged with the pointer, or moved
 * with ← → (one twelfth at a time), Home and End for the narrowest and the
 * widest, it sets the block's width. Hidden when the lines are stacked.
 */
function WidthBorder({
  name,
  span,
  max,
  onResize,
}: {
  name: string;
  span: number;
  max: number;
  /** Moves the border by `delta` columns. */
  onResize: (delta: number) => void;
}) {
  const { t } = useTranslation();
  const start = useRef<{ x: number; pitch: number; span: number } | null>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      Home: MIN_SPAN - span,
      End: max - span,
    }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    if (delta !== 0) onResize(delta);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const line = event.currentTarget.closest<HTMLElement>("[data-home-line]");
    if (!line || event.button !== 0) return;
    // Kept from selecting text, so the mouse's own focus is lost: given here,
    // the arrows then work on the border just grabbed (as CardWidth, #634).
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
    start.current = { x: event.clientX, pitch: (line.clientWidth + gap) / COLUMNS, span };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from || from.pitch === 0) return;
    // Snapped to whole columns: from the width at the start, to the one under the pointer.
    const wanted = from.span + Math.round((event.clientX - from.x) / from.pitch);
    if (wanted !== span) onResize(wanted - span);
  };
  const onPointerUp = () => {
    start.current = null;
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> cannot take the focus and the arrow keys
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("home.layout.width", { name })}
      aria-valuemin={MIN_SPAN}
      aria-valuemax={max}
      aria-valuenow={span}
      aria-valuetext={t("home.layout.widthValue", { count: span })}
      title={t("home.layout.widthHint")}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="group/border absolute inset-y-0 -right-3.5 z-10 hidden w-3 cursor-col-resize touch-none justify-center outline-none @min-[40rem]:flex"
    >
      <span className="my-3 w-0.5 rounded-full bg-border-strong transition-colors group-hover/border:bg-primary group-focus-visible/border:bg-ring" />
    </div>
  );
}

/** One row of a block's height, in pixels (it follows the root font size). */
function rowPixels(): number {
  return ROW_REM * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
}

/**
 * The border under a block (#658): dragged with the pointer, it sets the
 * block's height in rows; ↑ ↓ change it by a row (from the height it has
 * when it follows its content), Home and End go to the lowest and the
 * highest, Delete and a double-click give it back the height of its content.
 */
function HeightBorder({
  id,
  name,
  rows,
  onResize,
}: {
  id: string;
  name: string;
  /** `null`: the height of its content. */
  rows: number | null;
  /** Sets the height in rows, or `null` for the content's. */
  onResize: (rows: number | null) => void;
}) {
  const { t } = useTranslation();
  const start = useRef<{ y: number; height: number; row: number } | null>(null);
  // The height last asked for, until the layout shows it: quick key presses add up.
  const asked = useRef<{ rows: number | null } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: forgotten once the layout shows a height
  useEffect(() => {
    asked.current = null;
  }, [rows]);
  /** The height set (`null`: its content's), counting one asked and not yet shown. */
  const shown = () => (asked.current ? asked.current.rows : rows);
  /** The block's height now, in whole rows. */
  const current = () => {
    const pending = shown();
    if (pending !== null) return pending;
    const section = document.querySelector<HTMLElement>(`[data-home-section="${id}"]`);
    return Math.round((section?.offsetHeight ?? 0) / rowPixels());
  };
  const clamp = (value: number) => Math.min(MAX_ROWS, Math.max(MIN_ROWS, value));
  const [measured, setMeasured] = useState(MIN_ROWS);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    let next: number | null | undefined;
    if (key === "ArrowUp" || key === "ArrowLeft") next = clamp(current() - 1);
    else if (key === "ArrowDown" || key === "ArrowRight") next = clamp(current() + 1);
    else if (key === "Home") next = MIN_ROWS;
    else if (key === "End") next = MAX_ROWS;
    else if (key === "Delete" || key === "Backspace") next = null;
    if (next === undefined) return;
    event.preventDefault();
    if (next === shown()) return;
    asked.current = { rows: next };
    onResize(next);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const section = document.querySelector<HTMLElement>(`[data-home-section="${id}"]`);
    if (!section || event.button !== 0) return;
    // As for the width: the arrows then work on the border just grabbed.
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { y: event.clientY, height: section.offsetHeight, row: rowPixels() };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from || from.row === 0) return;
    // Snapped to whole rows, from the height at the start to the one under the pointer.
    const wanted = clamp(Math.round((from.height + event.clientY - from.y) / from.row));
    if (wanted !== rows) onResize(wanted);
  };
  const onPointerUp = () => {
    start.current = null;
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> cannot take the focus and the arrow keys
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t("home.layout.height", { name })}
      aria-valuemin={MIN_ROWS}
      aria-valuemax={MAX_ROWS}
      // Following its content, it says the height it has (measured on focus).
      aria-valuenow={rows ?? measured}
      aria-valuetext={
        rows === null ? t("home.layout.heightAuto") : t("home.layout.heightValue", { count: rows })
      }
      title={t("home.layout.heightHint")}
      data-home-height={id}
      onFocus={() => setMeasured(clamp(current()))}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => rows !== null && onResize(null)}
      className="group/height absolute inset-x-0 -bottom-3.5 z-10 flex h-3 cursor-row-resize touch-none items-center outline-none"
    >
      <span className="mx-auto h-0.5 w-12 rounded-full bg-border-strong transition-colors group-hover/height:bg-primary group-focus-visible/height:bg-ring" />
    </div>
  );
}

/** The free place at the end of a line: a block dropped there takes it; « + » adds one. */
function FreePlace({
  lineIndex,
  span,
  active,
  addable,
  onAdd,
}: {
  lineIndex: number;
  span: number;
  active: boolean;
  addable: HomeBlockKind[];
  onAdd: (kind: HomeBlockKind, options?: BlockOptions) => string;
}) {
  const { t } = useTranslation();
  const { setNodeRef } = useDroppable({ id: freeId(lineIndex) });
  return (
    <div
      ref={setNodeRef}
      style={{ "--span": span } as CSSProperties}
      className={cn(
        "flex min-h-28 flex-col items-center justify-start self-stretch pt-10 rounded-lg border border-dashed border-border-strong transition-colors @min-[40rem]:col-span-(--span)",
        active && "border-primary bg-primary/10",
      )}
    >
      {addable.length > 0 ? (
        <AddBlockMenu kinds={addable} onAdd={onAdd} align="center">
          <Button variant="ghost" size="sm" className="rounded-full">
            <Plus />
            {t("home.layout.addHere")}
          </Button>
        </AddBlockMenu>
      ) : (
        <p className="px-3 text-center text-xs text-muted-foreground">
          {t("home.layout.freePlace")}
        </p>
      )}
    </div>
  );
}

/**
 * The menu of the kinds of blocks to add; `children` is its trigger. The new
 * block takes the focus on its handle once the menu is gone.
 */
export function AddBlockMenu({
  kinds,
  onAdd,
  align,
  children,
}: {
  kinds: HomeBlockKind[];
  /** Adds a block; returns its id. */
  onAdd: (kind: HomeBlockKind, options?: BlockOptions) => string;
  align: "center" | "end";
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const added = useRef<string | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        onCloseAutoFocus={(event) => {
          const id = added.current;
          added.current = null;
          if (id === null) return;
          event.preventDefault();
          focusLater(`[data-home-handle="${id}"]`);
        }}
      >
        {kinds.map((kind) => {
          const { icon: Icon, title } = BLOCK_LOOKS[kind];
          if (kind === "typeCards")
            return (
              <AddTypeCardsItem
                key={kind}
                onAdd={(options) => {
                  added.current = onAdd(kind, options);
                }}
              />
            );
          return (
            <DropdownMenuItem
              key={kind}
              onSelect={() => {
                added.current = onAdd(kind);
              }}
            >
              <Icon />
              {t(title)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
