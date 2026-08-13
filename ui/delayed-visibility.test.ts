import { describe, expect, test } from "bun:test";
import { createRoot, createSignal } from "solid-js";
import { createDelayedVisibility } from "./delayed-visibility";

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

describe("createDelayedVisibility", () => {
  test("does not show for work that finishes before the delay", async () => {
    await createRoot(async (dispose) => {
      const [active, setActive] = createSignal(false);
      const visible = createDelayedVisibility(active, 20);

      setActive(true);
      await wait(5);
      setActive(false);
      await wait(25);

      expect(visible()).toBe(false);
      dispose();
    });
  });

  test("shows delayed and hides immediately when work finishes", async () => {
    await createRoot(async (dispose) => {
      const [active, setActive] = createSignal(false);
      const visible = createDelayedVisibility(active, 10);

      setActive(true);
      expect(visible()).toBe(false);
      await wait(15);
      expect(visible()).toBe(true);

      setActive(false);
      expect(visible()).toBe(false);
      dispose();
    });
  });
});
