import { expect, test } from "bun:test";
import type { Host } from "@wabou/core";
import {
  createPreferencesClient,
  createVaultClient,
} from "./generated/host-bindings";

function fakeHost(
  saveTheme: (request: string) => string | PromiseLike<string>,
): Host {
  return {
    preferences: {
      loadLogin: () => '{"ok":true,"value":null}',
      loadSecurity: () =>
        '{"ok":true,"value":{"autoLockSeconds":300,"clipboardClearSeconds":30}}',
      loadTheme: () => '{"ok":true,"value":"dark"}',
      saveLogin: () => '{"ok":true,"value":true}',
      saveSecurity: () => Promise.resolve('{"ok":true,"value":true}'),
      saveTheme,
    },
  } as unknown as Host;
}

test("preferences client normalizes a synchronous native result", async () => {
  let request = "";
  const client = createPreferencesClient(
    fakeHost((value) => {
      request = value;
      return '{"ok":true,"value":true}';
    }),
  );

  await expect(client.saveTheme("light")).resolves.toBe(true);
  expect(request).toBe('"light"');
});

test("preferences client rejects a native result envelope error", async () => {
  const client = createPreferencesClient(
    fakeHost(() => '{"ok":false,"error":"disk full"}'),
  );

  await expect(client.saveTheme("dark")).rejects.toThrow("disk full");
});

test("vault client derives multi-argument and DTO encoding from Rust", async () => {
  const calls: unknown[][] = [];
  const client = createVaultClient({
    vault: {
      updateItem: (...args: unknown[]) => {
        calls.push(args);
        return JSON.stringify({
          ok: true,
          value: {
            snapshot: {
              email: "demo@example.com",
              items: [],
              folders: [],
              decryptFailures: 0,
            },
          },
        });
      },
    },
  } as unknown as Host);

  const outcome = await client.updateItem("item-1", {
    kind: "login",
    name: "Example",
    favorite: false,
  });

  expect(outcome.snapshot.email).toBe("demo@example.com");
  expect(calls).toEqual([
    ["item-1", '{"kind":"login","name":"Example","favorite":false}'],
  ]);
});
