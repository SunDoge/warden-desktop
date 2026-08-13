import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";

export function createDelayedVisibility(
  active: Accessor<boolean>,
  delayMs = 180,
): Accessor<boolean> {
  const [visible, setVisible] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancelTimer = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };

  createEffect(() => {
    cancelTimer();
    if (!active()) {
      setVisible(false);
      return;
    }

    timer = setTimeout(() => {
      timer = undefined;
      if (active()) setVisible(true);
    }, delayMs);
  });

  onCleanup(cancelTimer);
  return visible;
}
