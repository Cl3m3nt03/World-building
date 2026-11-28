import L from "leaflet";
import { typeColor } from "@/features/card-types";
import type { MapZone, ZonePattern } from "@/lib/bindings";
import {
  PATTERN_SCALE,
  PATTERN_TILE,
  patternKey,
  patternScaleOf,
  patternShapes,
} from "../patterns";
import { KEYBOARD_STEP } from "../pins";
import {
  centroid,
  hitZone,
  MIN_VERTICES,
  type Point,
  withVertexAfter,
  withVertexAt,
} from "../zones";

/**
 * Leaflet drawing of the zones (M4 step 4.6): SVG polygons filled with a
 * colour or a pattern, a label at their centre, and for the selected zone
 * its vertices to move, add and remove (#622). Kept out of MapView, which
 * calls `sync` when the zones change.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/** The `<defs>` holding the fill patterns, in a hidden SVG of the page. */
function patternDefs(): SVGDefsElement {
  const existing = document.getElementById("bz-map-patterns");
  if (existing?.firstElementChild instanceof SVGDefsElement) return existing.firstElementChild;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("id", "bz-map-patterns");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  const defs = document.createElementNS(SVG_NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return defs;
}

/**
 * Id of the fill pattern `pattern` in `color` at `scale` (#625), created on
 * first use: a tile of {@link PATTERN_TILE} px scaled by `scale`.
 */
export function patternId(
  pattern: Exclude<ZonePattern, "solid">,
  color: string,
  scale: number = PATTERN_SCALE.default,
): string {
  const id = patternKey(pattern, color, scale);
  if (document.getElementById(id)) return id;
  const element = document.createElementNS(SVG_NS, "pattern");
  element.setAttribute("id", id);
  element.setAttribute("patternUnits", "userSpaceOnUse");
  element.setAttribute("width", String(PATTERN_TILE));
  element.setAttribute("height", String(PATTERN_TILE));
  if (scale !== 1) element.setAttribute("patternTransform", `scale(${scale})`);
  for (const shape of patternShapes(pattern)) {
    const child = document.createElementNS(SVG_NS, shape.tag);
    if (shape.tag === "path") {
      child.setAttribute("d", shape.d);
      child.setAttribute("stroke-width", String(shape.strokeWidth));
    } else {
      child.setAttribute("cx", String(shape.cx));
      child.setAttribute("cy", String(shape.cy));
      child.setAttribute("r", String(shape.r));
    }
    child.style.stroke = typeColor(color);
    child.style.fill = typeColor(color);
    element.appendChild(child);
  }
  patternDefs().appendChild(element);
  return id;
}

/** Paints a zone's polygon: fill (colour or pattern), opacity, outline. */
function paint(polygon: L.Polygon, zone: MapZone, selected: boolean) {
  const path = polygon.getElement() as SVGPathElement | undefined;
  if (!path) return;
  const color = typeColor(zone.fillColor);
  path.style.stroke = color;
  path.style.strokeWidth = selected ? "3" : "2";
  path.style.strokeDasharray = selected ? "6 4" : "";
  path.style.fillOpacity = String(zone.opacity ?? 0.35);
  path.style.fill =
    zone.pattern === "solid"
      ? color
      : `url(#${patternId(zone.pattern, zone.fillColor, patternScaleOf(zone))})`;
}

export type ZoneHandlers = {
  onZoneClick?: (id: string) => void;
  onVertexMove?: (id: string, index: number, x: number, y: number) => void;
  onVertexInsert?: (id: string, index: number, x: number, y: number) => void;
  onVertexRemove?: (id: string, index: number) => void;
  /** A vertex moved with the arrow keys (presses in a row make one undo step). */
  onVertexNudge?: (id: string, index: number, x: number, y: number) => void;
  /** Accessible name of the vertex `index` (from 0) of a zone of `count`. */
  vertexLabel?: (index: number, count: number) => string;
};

type Drawn = { zone: MapZone; polygon: L.Polygon; label: L.Tooltip | null };

/** How near the pointer must be to grab a vertex, in screen pixels (more than its 12 px disc). */
const VERTEX_REACH = 10;
/** How near the pointer must be to an edge to add a vertex on it, in screen pixels. */
const EDGE_REACH = 6;
/** A press that moves less than this is a click, not a drag (screen pixels). */
const DRAG_THRESHOLD = 3;

/** A vertex of the selected zone being dragged, or added and dragged from an edge. */
type Drag = {
  zoneId: string;
  pointerId: number;
  /** The zone's vertices as drawn during the drag (relative to the image). */
  points: Point[];
  index: number;
  /** The edge pressed to add the vertex (from vertex `insertedAfter`), or null for a vertex moved. */
  insertedAfter: number | null;
  start: { x: number; y: number };
  moved: boolean;
  /** The latest pointer position, drawn at the next frame. */
  pointer: { clientX: number; clientY: number };
};

/** Where the pointer is over the map, for the hover drawn at the next frame. */
type PointerAt = { clientX: number; clientY: number; target: EventTarget | null };

/**
 * Draws the zones of a map, kept in step with each call, and edits the
 * selected one's shape (#622). Its vertices are dragged with the pointer
 * captured, the polygon redrawn at each animation frame straight on the
 * Leaflet layers (no React render until the release, which hands over one
 * change: one undo step). A press on one of its edges adds a vertex there,
 * dragged at once. The pointer is matched against the shape in screen
 * pixels, so the reach of a vertex or an edge does not change with the zoom.
 * A vertex pressed (or reached with Tab) is selected: it has the focus, the
 * arrows move it and Delete removes it, as does Alt+click (#624).
 */
export class ZoneLayers {
  private drawn = new Map<string, Drawn>();
  private handles: L.Marker[] = [];
  /** The zone whose vertices the handles show. */
  private handlesOf: string | null = null;
  private selected: MapZone | null = null;
  private ghost: L.Marker | null = null;
  private hovered: number | null = null;
  private drag: Drag | null = null;
  private hover: PointerAt | null = null;
  private frame: number | null = null;
  /** Zones drawn with a shape handed over but not synced back yet: redrawn at the next sync. */
  private reshaped = new Set<string>();
  /** The vertex to give the focus to once the handles are rebuilt (after an insert or a removal). */
  private focusAfterSync: number | null = null;
  /** A drag just ended: the click that follows it must not reach the map. */
  private swallowClick = false;
  private element: HTMLElement;

  constructor(
    private map: L.Map,
    private toLatLng: (x: number, y: number) => L.LatLng,
    private toRelative: (latlng: L.LatLng) => { x: number; y: number },
    private handlers: () => ZoneHandlers,
    /** Whether the selected zone's shape can be edited now (no tool waiting for a click). */
    private editable: () => boolean = () => true,
  ) {
    this.element = map.getContainer();
    this.element.addEventListener("pointerdown", this.onPointerDown, true);
    this.element.addEventListener("pointermove", this.onPointerMove);
    this.element.addEventListener("pointerup", this.onPointerUp);
    this.element.addEventListener("pointercancel", this.onPointerCancel);
    this.element.addEventListener("lostpointercapture", this.onPointerCancel);
    this.element.addEventListener("pointerleave", this.onPointerLeave);
    this.element.addEventListener("click", this.onClick, true);
    map.on("movestart zoomstart", this.clearHover);
  }

  private latlngs(points: Point[]) {
    return points.map(([x, y]) => this.toLatLng(x, y));
  }

  /** Size of the image the shapes were last placed for (they move when it changes). */
  private placedFor = "";

  /** `size` identifies the image size: the shapes are placed again when it changes. */
  sync(zones: MapZone[], selectedId: string | null, labelOf: (zone: MapZone) => string, size = "") {
    const resized = size !== this.placedFor;
    this.placedFor = size;
    const ids = new Set(zones.map((zone) => zone.id));
    for (const [id, drawn] of this.drawn) {
      if (!ids.has(id)) {
        drawn.polygon.remove();
        this.drawn.delete(id);
      }
    }
    for (const zone of zones) {
      let drawn = this.drawn.get(zone.id);
      if (!drawn) {
        const polygon = L.polygon(this.latlngs(zone.points as Point[]), {
          interactive: true,
          bubblingMouseEvents: false,
        }).addTo(this.map);
        polygon.on("click", () => this.handlers().onZoneClick?.(zone.id));
        drawn = { zone, polygon, label: null };
        this.drawn.set(zone.id, drawn);
      } else if (resized || drawn.zone.points !== zone.points || this.reshaped.has(zone.id)) {
        drawn.polygon.setLatLngs(this.latlngs(zone.points as Point[]));
      }
      this.reshaped.delete(zone.id);
      drawn.zone = zone;
      paint(drawn.polygon, zone, zone.id === selectedId);
      const text = labelOf(zone);
      drawn.polygon.getElement()?.setAttribute("aria-label", text);
      drawn.polygon.unbindTooltip();
      drawn.label = null;
      if (zone.label) {
        const content = document.createElement("span");
        content.textContent = zone.label;
        content.style.fontFamily = zone.labelStyle.font;
        content.style.fontSize = `${zone.labelStyle.size ?? 18}px`;
        const [cx, cy] = centroid(zone.points as Point[]);
        drawn.polygon.bindTooltip(content, {
          permanent: true,
          direction: "center",
          className: "bz-zone-label",
        });
        drawn.polygon.openTooltip(this.toLatLng(cx, cy));
        drawn.label = drawn.polygon.getTooltip() ?? null;
      }
    }
    const selected = zones.find((zone) => zone.id === selectedId) ?? null;
    // The zone dragged went away (deleted, undone, hidden): the drag ends.
    if (this.drag && this.drag.zoneId !== selected?.id) this.endDrag(false);
    this.selected = selected;
    // A render during a drag (a save that returns, a card renamed) keeps the drag going.
    if (this.drag) this.drawDrag();
    else this.syncHandles(resized);
  }

  /** The vertices of the selected zone as drawn now (relative). */
  private points(): Point[] {
    return this.drag?.points ?? ((this.selected?.points ?? []) as Point[]);
  }

  /** One handle per vertex of the selected zone, kept when only their places change. */
  private syncHandles(resized = false) {
    const zone = this.selected;
    const points = this.points();
    if (!zone) {
      for (const handle of this.handles) handle.remove();
      this.handles = [];
      this.handlesOf = null;
      this.clearHover();
      return;
    }
    if (this.handlesOf === zone.id && this.handles.length === points.length && !resized) {
      points.forEach(([x, y], index) => {
        this.handles[index]?.setLatLng(this.toLatLng(x, y));
      });
      return;
    }
    for (const handle of this.handles) handle.remove();
    this.handlesOf = zone.id;
    this.handles = points.map(([x, y], index) => {
      const handle = L.marker(this.toLatLng(x, y), {
        icon: L.divIcon({ className: "bz-map-vertex", iconSize: [12, 12] }),
        // The map matches the pointer itself (see `hit`): the handles let it through.
        interactive: false,
        // Tab reaches each vertex: the arrows move it, Delete removes it (#624).
        keyboard: true,
        // Selecting a vertex near the edge of the view must not move the view.
        autoPanOnFocus: false,
        zIndexOffset: 1000,
      }).addTo(this.map);
      const element = handle.getElement();
      element?.setAttribute(
        "aria-label",
        this.handlers().vertexLabel?.(index, points.length) ?? String(index + 1),
      );
      element?.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown ArrowLeft ArrowRight Delete");
      element?.addEventListener("keydown", (event) => this.onVertexKey(index, event));
      element?.addEventListener("focus", () => element.classList.add("bz-selected"));
      element?.addEventListener("blur", () => element.classList.remove("bz-selected"));
      return handle;
    });
    this.hovered = null;
    if (this.focusAfterSync !== null) {
      this.focusVertex(Math.min(this.focusAfterSync, this.handles.length - 1));
      this.focusAfterSync = null;
    }
  }

  /** Selects the vertex `index`: its handle takes the focus (Delete and the arrows act on it). */
  private focusVertex(index: number) {
    this.handles[index]?.getElement()?.focus({ preventScroll: true });
  }

  /** Keys on a focused vertex: arrows move it (Shift for more), Delete removes it, Escape leaves it. */
  private onVertexKey(index: number, event: KeyboardEvent) {
    // The map's own arrows must not move the view meanwhile; Ctrl+Z and Ctrl+Y go on to the page.
    if (!(event.ctrlKey || event.metaKey)) event.stopPropagation();
    const zone = this.selected;
    const points = this.points();
    const point = points[index];
    if (!zone || !point || this.drag) return;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    if (step && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const factor = (event.shiftKey ? 5 : 1) * KEYBOARD_STEP;
      const [x, y] = withVertexAt(points, index, [
        point[0] + step[0] * factor,
        point[1] + step[1] * factor,
      ])[index] as Point;
      this.handlers().onVertexNudge?.(zone.id, index, x, y);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      this.removeVertex(index);
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.element.focus({ preventScroll: true });
    }
  }

  /** Removes the vertex `index` (a zone keeps 3), the focus going to its neighbour. */
  private removeVertex(index: number) {
    const zone = this.selected;
    const count = this.points().length;
    if (!zone || count <= MIN_VERTICES) return;
    const focused = this.handles.some((handle) => handle.getElement() === document.activeElement);
    if (focused) this.focusAfterSync = Math.min(index, count - 2);
    this.handlers().onVertexRemove?.(zone.id, index);
  }

  /** The dragged shape as it is now: its polygon, its label and its handles. */
  private drawDrag() {
    const drag = this.drag;
    const drawn = drag ? this.drawn.get(drag.zoneId) : undefined;
    if (!drag || !drawn) return;
    drawn.polygon.setLatLngs(this.latlngs(drag.points));
    const [cx, cy] = centroid(drag.points);
    drawn.label?.setLatLng(this.toLatLng(cx, cy));
    this.syncHandles();
    this.setHovered(drag.index);
    this.handles[drag.index]?.getElement()?.classList.add("bz-active");
  }

  /** What the pointer is over on the selected zone, when its shape can be edited now. */
  private hit(event: PointerAt) {
    if (!this.selected || !this.editable()) return null;
    const at = this.map.mouseEventToContainerPoint(event as MouseEvent);
    const screen = this.points().map(([x, y]): Point => {
      const point = this.map.latLngToContainerPoint(this.toLatLng(x, y));
      return [point.x, point.y];
    });
    const hit = hitZone(screen, [at.x, at.y], VERTEX_REACH, EDGE_REACH);
    // A pin or a text drawn over an edge keeps its clicks; vertices are drawn over them.
    const overMarker = event.target instanceof Element && event.target.closest(".bz-map-pin");
    return hit?.kind === "edge" && overMarker ? null : hit;
  }

  /** The point of the image under the pointer (relative, kept on the image). */
  private relativeAt(event: { clientX: number; clientY: number }): Point {
    const point = this.toRelative(this.map.mouseEventToLatLng(event as MouseEvent));
    return [Math.min(1, Math.max(0, point.x)), Math.min(1, Math.max(0, point.y))];
  }

  /** The point of the image at the screen point `point` of the map (relative). */
  private relativeOf([x, y]: Point): Point {
    const point = this.toRelative(this.map.containerPointToLatLng(L.point(x, y)));
    return [point.x, point.y];
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.drag) return;
    const hit = this.hit(event);
    const zone = this.selected;
    if (!hit || !zone) return;
    // Alt+click on a vertex removes it (#624); Alt on an edge adds nothing.
    if (event.altKey) {
      if (hit.kind !== "vertex") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.suppressNextClick();
      this.removeVertex(hit.index);
      return;
    }
    // Neither Leaflet (it would move the view) nor the page (a text selection) gets the press.
    event.preventDefault();
    event.stopImmediatePropagation();
    this.element.setPointerCapture?.(event.pointerId);
    const current = this.points();
    this.drag = {
      zoneId: zone.id,
      pointerId: event.pointerId,
      // A vertex added on the edge, where the ghost showed it.
      points:
        hit.kind === "edge"
          ? withVertexAfter(current, hit.index, this.relativeOf(hit.point))
          : current,
      index: hit.kind === "edge" ? hit.index + 1 : hit.index,
      insertedAfter: hit.kind === "edge" ? hit.index : null,
      start: { x: event.clientX, y: event.clientY },
      moved: false,
      pointer: { clientX: event.clientX, clientY: event.clientY },
    };
    this.ghost?.remove();
    this.ghost = null;
    this.setCursor("dragging");
    window.addEventListener("keydown", this.onKeyDown, true);
    this.drawDrag();
  };

  private onPointerMove = (event: PointerEvent) => {
    const drag = this.drag;
    if (drag) {
      if (event.pointerId !== drag.pointerId) return;
      drag.pointer = { clientX: event.clientX, clientY: event.clientY };
      const far =
        Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) >= DRAG_THRESHOLD;
      if (!drag.moved && !far) return;
      drag.moved = true;
    } else {
      // A button held means Leaflet is moving the view: no hover meanwhile.
      if (event.buttons !== 0) return;
      this.hover = { clientX: event.clientX, clientY: event.clientY, target: event.target };
    }
    this.frame ??= requestAnimationFrame(this.onFrame);
  };

  /** Once a frame at most: the dragged vertex follows the pointer, or the hover shows. */
  private onFrame = () => {
    this.frame = null;
    const drag = this.drag;
    if (drag) {
      if (!drag.moved) return;
      drag.points = withVertexAt(drag.points, drag.index, this.relativeAt(drag.pointer));
      this.drawDrag();
      return;
    }
    if (!this.hover) return;
    const hit = this.hit(this.hover);
    this.setHovered(hit?.kind === "vertex" ? hit.index : null);
    if (hit?.kind === "edge") {
      const at = this.map.containerPointToLatLng(L.point(hit.point[0], hit.point[1]));
      if (this.ghost) this.ghost.setLatLng(at);
      else {
        this.ghost = L.marker(at, {
          icon: L.divIcon({ className: "bz-map-vertex bz-map-vertex-ghost", iconSize: [12, 12] }),
          interactive: false,
          keyboard: false,
          zIndexOffset: 1000,
        }).addTo(this.map);
      }
    } else {
      this.ghost?.remove();
      this.ghost = null;
    }
    this.setCursor(hit ? hit.kind : null);
  };

  private onPointerUp = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) drag.points = withVertexAt(drag.points, drag.index, this.relativeAt(event));
    this.endDrag(true);
  };

  private onPointerCancel = (event: PointerEvent) => {
    if (this.drag && event.pointerId === this.drag.pointerId) this.endDrag(false);
  };

  /** Escape during a drag puts the shape back as it was. */
  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !this.drag) return;
    event.preventDefault();
    event.stopPropagation();
    this.endDrag(false);
  };

  /** Ends the drag: `commit` hands the new shape over (one change), else it goes back. */
  private endDrag(commit: boolean) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    window.removeEventListener("keydown", this.onKeyDown, true);
    if (this.element.hasPointerCapture?.(drag.pointerId)) {
      this.element.releasePointerCapture(drag.pointerId);
    }
    for (const handle of this.handles) handle.getElement()?.classList.remove("bz-active");
    this.setCursor(null);
    const point = drag.points[drag.index];
    // The vertex pressed is the selected one: Delete and the arrows act on it.
    // (Its handle already exists: an inserted one was added when the press began.)
    if (commit) this.focusVertex(drag.index);
    if (commit && point && (drag.insertedAfter !== null || drag.moved)) {
      this.suppressNextClick();
      this.reshaped.add(drag.zoneId);
      const handlers = this.handlers();
      if (drag.insertedAfter !== null) {
        handlers.onVertexInsert?.(drag.zoneId, drag.insertedAfter, point[0], point[1]);
      } else {
        handlers.onVertexMove?.(drag.zoneId, drag.index, point[0], point[1]);
      }
      return;
    }
    // Nothing handed over: the shape goes back to the zone's own vertices.
    const drawn = this.drawn.get(drag.zoneId);
    if (drawn) {
      const points = drawn.zone.points as Point[];
      drawn.polygon.setLatLngs(this.latlngs(points));
      const [cx, cy] = centroid(points);
      drawn.label?.setLatLng(this.toLatLng(cx, cy));
    }
    this.syncHandles();
  }

  /** The click that follows a press handled here must not reach the map. */
  private suppressNextClick() {
    this.swallowClick = true;
    setTimeout(() => {
      this.swallowClick = false;
    }, 0);
  }

  private onClick = (event: MouseEvent) => {
    if (!this.swallowClick) return;
    this.swallowClick = false;
    event.stopImmediatePropagation();
  };

  private onPointerLeave = () => {
    if (!this.drag) this.clearHover();
  };

  private clearHover = () => {
    this.hover = null;
    this.setHovered(null);
    this.ghost?.remove();
    this.ghost = null;
    if (!this.drag) this.setCursor(null);
  };

  /** The halo on the vertex `index` (hovered or dragged), off the others. */
  private setHovered(index: number | null) {
    if (this.hovered === index) return;
    if (this.hovered !== null) {
      this.handles[this.hovered]?.getElement()?.classList.remove("bz-hover");
    }
    this.hovered = index;
    if (index !== null) this.handles[index]?.getElement()?.classList.add("bz-hover");
  }

  /** The pointer's look over the map: grab a vertex, add one on an edge, or dragging. */
  private setCursor(state: "vertex" | "edge" | "dragging" | null) {
    this.element.classList.toggle("bz-zone-vertex-hover", state === "vertex");
    this.element.classList.toggle("bz-zone-edge-hover", state === "edge");
    this.element.classList.toggle("bz-zone-dragging", state === "dragging");
  }

  remove() {
    this.endDrag(false);
    this.element.removeEventListener("pointerdown", this.onPointerDown, true);
    this.element.removeEventListener("pointermove", this.onPointerMove);
    this.element.removeEventListener("pointerup", this.onPointerUp);
    this.element.removeEventListener("pointercancel", this.onPointerCancel);
    this.element.removeEventListener("lostpointercapture", this.onPointerCancel);
    this.element.removeEventListener("pointerleave", this.onPointerLeave);
    this.element.removeEventListener("click", this.onClick, true);
    this.map.off("movestart zoomstart", this.clearHover);
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    for (const drawn of this.drawn.values()) drawn.polygon.remove();
    for (const handle of this.handles) handle.remove();
    this.ghost?.remove();
    this.drawn.clear();
    this.handles = [];
  }
}

/**
 * The zone being traced: its vertices, a dashed line to the pointer, and
 * the first vertex, lit when hovered, which closes the shape on a click.
 */
export class ZoneTrace {
  private line: L.Polyline;
  private preview: L.Polyline;
  private first: L.CircleMarker | null = null;

  constructor(
    private map: L.Map,
    private toLatLng: (x: number, y: number) => L.LatLng,
    private onClose: () => void,
  ) {
    this.line = L.polyline([], { className: "bz-map-trace", interactive: false }).addTo(map);
    this.preview = L.polyline([], {
      className: "bz-map-trace",
      dashArray: "6 6",
      interactive: false,
    }).addTo(map);
  }

  update(points: Point[], pointer: L.LatLng | null) {
    const latlngs = points.map(([x, y]) => this.toLatLng(x, y));
    this.line.setLatLngs(latlngs);
    const last = latlngs.at(-1);
    this.preview.setLatLngs(last && pointer ? [last, pointer] : []);
    const start = latlngs[0];
    if (!start) {
      this.first?.remove();
      this.first = null;
      return;
    }
    if (!this.first) {
      this.first = L.circleMarker(start, {
        radius: 7,
        className: "bz-map-trace-start",
        bubblingMouseEvents: false,
      }).addTo(this.map);
      this.first.on("mouseover", () => this.first?.getElement()?.classList.add("bz-ready"));
      this.first.on("mouseout", () => this.first?.getElement()?.classList.remove("bz-ready"));
      this.first.on("click", () => this.onClose());
    } else {
      this.first.setLatLng(start);
    }
    // Closing needs 3 vertices.
    this.first.getElement()?.classList.toggle("bz-closable", points.length >= 3);
  }

  remove() {
    this.line.remove();
    this.preview.remove();
    this.first?.remove();
  }
}
