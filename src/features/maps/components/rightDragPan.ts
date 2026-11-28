import type L from "leaflet";

/** A right press that moves less than this is a click (the map's menu), not a pan. */
const PAN_THRESHOLD = 4;
/** How long after a pan its own context menu event can still arrive. */
const MENU_GRACE_MS = 500;

/**
 * In the map editor, a drag with the right button moves the view (#624),
 * wherever it starts (background, zone, pin), so that the left button
 * stays for working. A right click that does not move still opens the
 * map's menu; after a pan, the context menu that Windows sends on release
 * is swallowed. The view moves at most once a frame. Returns the cleanup.
 */
export function rightDragPan(map: L.Map): () => void {
  const element = map.getContainer();
  let held: {
    pointerId: number;
    start: { x: number; y: number };
    last: { x: number; y: number };
    panning: boolean;
  } | null = null;
  // Moves not applied to the view yet, in screen pixels.
  let pending = { x: 0, y: 0 };
  let frame: number | null = null;
  let swallowMenu = false;
  let grace: ReturnType<typeof setTimeout> | undefined;

  const apply = () => {
    frame = null;
    if (pending.x === 0 && pending.y === 0) return;
    map.panBy([-pending.x, -pending.y], { animate: false });
    pending = { x: 0, y: 0 };
  };

  const end = () => {
    if (!held) return;
    const { pointerId, panning } = held;
    held = null;
    if (frame !== null) cancelAnimationFrame(frame);
    apply();
    element.classList.remove("bz-map-panning");
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
    if (panning) {
      swallowMenu = true;
      clearTimeout(grace);
      grace = setTimeout(() => {
        swallowMenu = false;
      }, MENU_GRACE_MS);
    }
  };

  const onDown = (event: PointerEvent) => {
    swallowMenu = false;
    if (event.button !== 2) return;
    const at = { x: event.clientX, y: event.clientY };
    held = { pointerId: event.pointerId, start: at, last: at, panning: false };
  };

  const onMove = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.pointerId) return;
    // The button was let go outside the window.
    if ((event.buttons & 2) === 0) {
      end();
      return;
    }
    const far =
      Math.hypot(event.clientX - held.start.x, event.clientY - held.start.y) >= PAN_THRESHOLD;
    if (!held.panning && !far) return;
    if (!held.panning) {
      held.panning = true;
      element.setPointerCapture?.(event.pointerId);
      element.classList.add("bz-map-panning");
    }
    pending = {
      x: pending.x + event.clientX - held.last.x,
      y: pending.y + event.clientY - held.last.y,
    };
    held.last = { x: event.clientX, y: event.clientY };
    frame ??= requestAnimationFrame(apply);
  };

  const onUp = (event: PointerEvent) => {
    if (held && event.pointerId === held.pointerId) end();
  };

  const onContextMenu = (event: MouseEvent) => {
    if (!swallowMenu && !held?.panning) return;
    swallowMenu = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  element.addEventListener("pointerdown", onDown, true);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("contextmenu", onContextMenu, true);
  return () => {
    end();
    clearTimeout(grace);
    element.removeEventListener("pointerdown", onDown, true);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", onUp);
    element.removeEventListener("pointercancel", onUp);
    element.removeEventListener("contextmenu", onContextMenu, true);
  };
}
