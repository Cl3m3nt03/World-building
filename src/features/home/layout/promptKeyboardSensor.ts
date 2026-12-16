import { KeyboardSensor, type KeyboardSensorProps } from "@dnd-kit/core";
import { flushSync } from "react-dom";

/** The keys dnd-kit's keyboard sensor acts on while something is carried. */
const CARRY_KEYS = [
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "Enter",
  "Tab",
  "Escape",
];

/**
 * dnd-kit's keyboard sensor, without losing the keys pressed right after the
 * pick up (#699). dnd-kit listens to the keys from a timer, so that the key
 * that picks up does not drop at once. On a slow computer, the next key can
 * come before that timer: the arrow was lost, and the block dropped in place
 * or stayed carried. Those keys are kept, then given to dnd-kit, in order,
 * as soon as it listens.
 */
export class PromptKeyboardSensor extends KeyboardSensor {
  constructor(props: KeyboardSensorProps) {
    super(props);
    const { target } = props.event;
    const page = (target instanceof Node && target.ownerDocument) || document;
    const early: KeyboardEvent[] = [];
    const keep = (event: KeyboardEvent) => {
      if (!CARRY_KEYS.includes(event.code)) return;
      event.preventDefault();
      event.stopPropagation();
      early.push(event);
    };
    // Captured: the key that picks up has passed the document already.
    page.addEventListener("keydown", keep, true);
    // Set after dnd-kit's own timer (in `super`), so it runs after it.
    setTimeout(() => {
      page.removeEventListener("keydown", keep, true);
      for (const { key, code } of early) {
        // Each key starts from where the one before has led.
        flushSync(() => {
          page.dispatchEvent(
            new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true }),
          );
        });
      }
    });
  }
}
