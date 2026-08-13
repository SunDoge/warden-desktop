import { expect, test } from "bun:test";
import { createExclusiveOperationRunner } from "./exclusive-operation";

test("exclusive operations reject overlap and release after completion", async () => {
  const activeStates: boolean[] = [];
  let finishFirst: ((value: string) => void) | undefined;
  const runExclusive = createExclusiveOperationRunner((active) =>
    activeStates.push(active),
  );

  const first = runExclusive(
    () =>
      new Promise<string>((resolve) => {
        finishFirst = resolve;
      }),
  );
  expect(await runExclusive(async () => "overlap")).toEqual({
    started: false,
  });

  finishFirst?.("first");
  expect(await first).toEqual({ started: true, value: "first" });
  expect(await runExclusive(async () => "next")).toEqual({
    started: true,
    value: "next",
  });
  expect(activeStates).toEqual([true, false, true, false]);
});

test("exclusive operations release after errors", async () => {
  const runExclusive = createExclusiveOperationRunner(() => undefined);
  await expect(
    runExclusive(async () => {
      throw new Error("failed");
    }),
  ).rejects.toThrow("failed");
  expect(await runExclusive(async () => "recovered")).toEqual({
    started: true,
    value: "recovered",
  });
});
