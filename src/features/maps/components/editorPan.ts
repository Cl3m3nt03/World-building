import type L from "leaflet";

/** A press that moves less than this is a click (the right one opens the map's menu), not a pan. */
const PAN_THRESHOLD = 4;
/** How long after a right-button pan its own context menu event can still arrive. */
const MENU_GRACE_MS = 500;

/** The button that moves the view: right, middle, or left while Space is held. */
type PanButton = "right" | "middle" | "space";

/** A field, or something else that takes Space for itself. */
function takesSpace(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLButtonElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/**
 * How the view moves in the map editor (#624): the left button is for
 * working, so Leaflet's own drag is off there (MapView) and the view moves
 * with a drag of the right button, the middle one, or the left one while
 * Space is held, wherever it starts (background, zone, pin). A right click
 * that does not move still opens the map's menu; after a right-button pan,
 * the context menu Windows sends on release is swallowed. A press with
 * Space held never reaches the map (no vertex, no text placed). The view
 * moves at most once a frame. Returns the cleanup.
 */
export function editorPan(map: L.Map): () => void {
  const element = map.getContainer();
  let held: {
    button: PanButton;
    pointerId: number;
    start: { x: number; y: number };
    last: { x: number; y: number };
    panning: boolean;
  } | null = null;
  // Moves not applied to the view yet, in screen pixels.
  let pending = { x: 0, y: 0 };
  let frame: number | null = null;
  let spaceHeld = false;
  let swallowMenu = false;
  let swallowClick = false;
  let grace: ReturnType<typeof setTimeout> | undefined;

  const apply = () => {
    frame = null;
    if (pending.x === 0 && pending.y === 0) return;
    map.panBy([-pending.x, -pending.y], { animate: false });
    pending = { x: 0, y: 0 };
  };

  const end = () => {
    if (!held) return;
    const { pointerId, panning, button } = held;
    held = null;
    if (frame !== null) cancelAnimationFrame(frame);
    apply();
    element.classList.remove("bz-map-panning");
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
    if (button === "right" && panning) {
      swallowMenu = true;
      clearTimeout(grace);
      grace = setTimeout(() => {
        swallowMenu = false;
      }, MENU_GRACE_MS);
    }
    if (button === "space") {
      // The click that follows the release must not place anything.
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      }, 0);
    }
  };

  const onDown = (event: PointerEvent) => {
    swallowMenu = false;
    const button: PanButton | null =
      event.button === 2
        ? "right"
        : event.button === 1
          ? "middle"
          : event.button === 0 && spaceHeld
            ? "space"
            : null;
    if (!button || held) return;
    if (button !== "right") {
      // Nothing else gets this press: no vertex grabbed, no browser autoscroll.
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    const at = { x: event.clientX, y: event.clientY };
    held = { button, pointerId: event.pointerId, start: at, last: at, panning: false };
  };

  const onMove = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.pointerId) return;
    // The button was let go outside the window.
    if (event.buttons === 0) {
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

  const onClick = (event: MouseEvent) => {
    if (!swallowClick && !spaceHeld) return;
    swallowClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const setSpace = (down: boolean) => {
    spaceHeld = down;
    element.classList.toggle("bz-map-space", down);
  };
  // Space held over the map (the map, or nothing, has the focus) turns the left button into a pan.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== " " || takesSpace(event.target)) return;
    const target = event.target;
    // Nothing focused (the window or the page's body), or the map itself.
    const onMap = !(target instanceof Node) || target === document.body || element.contains(target);
    if (!onMap) return;
    // The page must not scroll.
    event.preventDefault();
    if (!spaceHeld) setSpace(true);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " " && spaceHeld) setSpace(false);
  };
  const onBlur = () => {
    if (spaceHeld) setSpace(false);
  };

  element.addEventListener("pointerdown", onDown, true);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("contextmenu", onContextMenu, true);
  element.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  return () => {
    end();
    clearTimeout(grace);
    setSpace(false);
    element.removeEventListener("pointerdown", onDown, true);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", onUp);
    element.removeEventListener("pointercancel", onUp);
    element.removeEventListener("contextmenu", onContextMenu, true);
    element.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
  };
}
