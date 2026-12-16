import {
  type Active,
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  KeyboardSensor,
  type Over,
  PointerSensor,
  pointerWithin,
  type UniqueIdentifier,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  type SortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns2,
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
  type PointerEvent,
  type ReactNode,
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
import { dropSide } from "@/features/cards";
import type { HomeBlock, HomeBlockKind, HomeLayout, HomeSort } from "@/lib/bindings";
import { cn } from "@/lib/utils";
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
  MIN_SPAN,
  maxSpan,
  moveInLine,
  moveLine,
  moveToLine,
  placeBeside,
  placeInFree,
  resize,
  setOptions,
  sortOf,
} from "../layout/model";
import { BLOCK_LOOKS, SORT_LABELS, useBlockTitle } from "./HomeBlocks";
import { AddTypeCardsItem, PropertiesDialog, TypeCardsOptions } from "./TypeMenus";

/** While a block is dragged, the others stay in place: a line shows where it would land. */
const stayInPlace: SortingStrategy = () => null;

/** Under the pointer first (large blocks), otherwise the nearest (keyboard). */
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  return within.length > 0 ? within : closestCenter(args);
};

/** Id of the free place of a line, as a drop target. */
const freeId = (lineIndex: number) => `free:${lineIndex}`;
const freeLine = (id: UniqueIdentifier) =>
  typeof id === "string" && id.startsWith("free:") ? Number(id.slice(5)) : null;

/** Where a dragged block would land. */
type Drop =
  | { kind: "side"; id: string; side: "left" | "right" }
  | { kind: "line"; lineIndex: number; where: "before" | "after" }
  | { kind: "free"; lineIndex: number };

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
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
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

  /**
   * With the pointer, a block carried sideways over the left or right
   * quarter of another goes beside it (unless that line is full); over a
   * free place, into it; otherwise before or after the other's line.
   */
  const onDragMove = ({ active, over, activatorEvent, delta }: DragMoveEvent) => {
    if (!over || over.id === active.id) return setDrop(null);
    const id = String(active.id);
    const from = find(layout, id);
    const line = freeLine(over.id);
    if (line !== null) return setDrop({ kind: "free", lineIndex: line });
    const target = find(layout, String(over.id));
    if (!from || !target) return setDrop(null);
    const pointer = activatorEvent as Partial<MouseEvent>;
    if (typeof pointer.clientX === "number") {
      const side = dropSide(pointer.clientX + delta.x, delta.x, over.rect);
      const room =
        from.lineIndex === target.lineIndex || target.line.blocks.length < MAX_LINE_BLOCKS;
      if (side && room) return setDrop({ kind: "side", id: String(over.id), side });
    }
    setDrop({
      kind: "line",
      lineIndex: target.lineIndex,
      where: from.lineIndex < target.lineIndex ? "after" : "before",
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const hint = drop;
    setDrop(null);
    setDragged(null);
    if (!over || active.id === over.id || !hint) return;
    const id = String(active.id);
    onChange((previous) => {
      if (hint.kind === "free") return placeInFree(previous, id, hint.lineIndex);
      if (hint.kind === "side") return placeBeside(previous, id, hint.id, hint.side);
      return moveToLine(previous, id, String(over.id));
    });
    focusLater(`[data-home-handle="${id}"]`);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) =>
        setDragged(blocks.find((block) => block.id === active.id) ?? null)
      }
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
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
            const lineHint = drop?.kind === "line" && drop.lineIndex === lineIndex ? drop : null;
            return (
              <div
                // The first block names the line: it keeps its place in the page while it stays first.
                key={line.blocks[0]?.id}
                data-home-line={lineIndex}
                className="relative grid items-start gap-4 @min-[40rem]:grid-cols-12"
              >
                {lineHint && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-x-0 h-0.5 rounded-full bg-primary",
                      lineHint.where === "before" ? "-top-2.5" : "-bottom-2.5",
                    )}
                  />
                )}
                {line.blocks.map((block, column) => (
                  <LayoutBlock
                    key={block.id}
                    block={block}
                    name={name(block)}
                    editing={editing}
                    hint={drop?.kind === "side" && drop.id === block.id ? drop.side : null}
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
        {dragged && (
          <div className="glass-panel flex w-56 cursor-grabbing items-center gap-2 rounded-lg px-3 py-2.5 shadow-(--bz-shadow-panel)">
            <GripVertical aria-hidden className="size-4 text-muted-foreground" />
            <span className="rubric truncate">{name(dragged)}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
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
  hint,
  place,
  maxSpan: widest,
  onChange,
  onRemove,
  children,
}: {
  block: HomeBlock;
  name: string;
  editing: boolean;
  hint: "left" | "right" | null;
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
      {hint && (
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 z-10 w-0.5 rounded-full bg-primary",
            hint === "left" ? "-left-2.5" : "-right-2.5",
          )}
        />
      )}
      <section
        aria-labelledby={headingId}
        className={cn(
          "glass-panel flex flex-col gap-3 rounded-lg p-4",
          editing && "ring-1 ring-border-strong",
        )}
      >
        <div className="flex min-h-6 items-center gap-1">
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
                {...listeners}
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
        <div className="flex min-w-0 flex-col" inert={editing}>
          {children}
        </div>
      </section>
      {editing && (
        <WidthBorder
          name={name}
          span={block.span}
          max={widest}
          onResize={(delta) => onChange((layout) => resize(layout, block.id, delta))}
        />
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
    if (!line) return;
    event.preventDefault();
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
