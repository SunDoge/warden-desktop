import { describe, expect, test } from "bun:test";
import * as v from "valibot";
import {
  adjacentSelection,
  clipboardCopyNotice,
  filterVaultItems,
  formatAuthenticatorCode,
  formatSecurityDuration,
  matches,
  preferredItemSelection,
  preferredSelection,
  remainingTotpSeconds,
  securityPreferencesSchema,
  unwrap,
  type VaultSnapshot,
  validateFolderName,
  validateItemDraft,
  validateLoginPreferences,
  validateNative,
  vaultSnapshotSchema,
} from "./model";

test("generated clients still pass native values through Valibot", () => {
  expect(
    validateNative(securityPreferencesSchema, {
      autoLockSeconds: 300,
      clipboardClearSeconds: 30,
    }),
  ).toEqual({ autoLockSeconds: 300, clipboardClearSeconds: 30 });
  expect(() =>
    validateNative(securityPreferencesSchema, {
      autoLockSeconds: 301,
      clipboardClearSeconds: 30,
    }),
  ).toThrow("invalid data");
});

test("security durations use readable units", () => {
  expect(formatSecurityDuration(15)).toBe("15 seconds");
  expect(formatSecurityDuration(60)).toBe("1 minute");
  expect(formatSecurityDuration(300)).toBe("5 minutes");
});

test("clipboard feedback reflects the active clearing policy", () => {
  expect(clipboardCopyNotice(0)).toBe(
    "Copied to clipboard. Automatic clearing is disabled.",
  );
  expect(clipboardCopyNotice(15)).toBe(
    "Copied. The clipboard clears after 15 seconds if unchanged.",
  );
});

test("authenticator codes are grouped without changing non-numeric codes", () => {
  expect(formatAuthenticatorCode("123456")).toBe("123 456");
  expect(formatAuthenticatorCode("12345678")).toBe("1234 5678");
  expect(formatAuthenticatorCode("7W6CJ")).toBe("7W6CJ");
});

test("authenticator countdown clamps at the native expiry", () => {
  const code = { code: "123456", period: 30, expiresAt: 1_030 };
  expect(remainingTotpSeconds(code, 1_000_000)).toBe(30);
  expect(remainingTotpSeconds(code, 1_029_100)).toBe(1);
  expect(remainingTotpSeconds(code, 1_031_000)).toBe(0);
});

describe("native response boundary", () => {
  test("unwraps successful responses", () => {
    expect(unwrap(v.number(), '{"ok":true,"value":7}')).toBe(7);
  });

  test("does not discard native errors", () => {
    expect(() =>
      unwrap(v.unknown(), '{"ok":false,"error":"Vault is locked."}'),
    ).toThrow("Vault is locked.");
  });

  test("rejects a successful envelope with invalid native data", () => {
    expect(() =>
      unwrap(
        vaultSnapshotSchema,
        '{"ok":true,"value":{"email":"person@example.test","items":[],"decryptFailures":"zero"}}',
      ),
    ).toThrow("The native vault returned invalid data");
  });

  test("rejects malformed response envelopes", () => {
    expect(() => unwrap(v.unknown(), '{"value":7}')).toThrow(
      "The native vault returned an invalid response.",
    );
  });
});

test("security preferences accept only native-supported policies", () => {
  expect(
    v.safeParse(securityPreferencesSchema, {
      autoLockSeconds: 900,
      clipboardClearSeconds: 15,
    }).success,
  ).toBe(true);
  expect(
    v.safeParse(securityPreferencesSchema, {
      autoLockSeconds: 2,
      clipboardClearSeconds: 30,
    }).success,
  ).toBe(false);
});

test("item drafts reject missing names and malformed card expiry", () => {
  const draft = {
    kind: "login",
    name: "  ",
    favorite: false,
  } as const;
  expect(validateItemDraft(draft)).toEqual({
    success: false,
    error: "Enter a name for this item.",
  });
  expect(
    validateItemDraft({
      ...draft,
      kind: "card",
      name: "Travel card",
      cardExpMonth: "13",
    }),
  ).toEqual({
    success: false,
    error: "Expiry month must be between 1 and 12.",
  });
  expect(validateItemDraft({ ...draft, name: "  Example  " })).toMatchObject({
    success: true,
    draft: { name: "Example" },
  });
});

test("folder names are trimmed and unique without regard to case", () => {
  const folders = [
    { id: "personal", name: "Personal" },
    { id: "work", name: "Wörk" },
  ];
  expect(validateFolderName(folders, "   ")).toEqual({
    success: false,
    error: "Enter a folder name.",
  });
  expect(validateFolderName(folders, " personal ")).toEqual({
    success: false,
    error: "A folder with this name already exists.",
  });
  expect(validateFolderName(folders, "WÖRK", "work")).toEqual({
    success: true,
    name: "WÖRK",
  });
  expect(validateFolderName(folders, " Projects ")).toEqual({
    success: true,
    name: "Projects",
  });
});

test("login preferences are normalized and require self-hosted URLs", () => {
  expect(
    validateLoginPreferences({ region: "us", email: " person@example.test " }),
  ).toEqual({
    success: true,
    preferences: { region: "us", email: "person@example.test" },
  });
  expect(
    validateLoginPreferences({ region: "self-hosted", email: "person@test" }),
  ).toEqual({
    success: false,
    error: "Enter your self-hosted server URL.",
  });
  expect(
    validateLoginPreferences({
      region: "self-hosted",
      serverUrl: " https://vault.example.test ",
      email: " person@example.test ",
    }),
  ).toEqual({
    success: true,
    preferences: {
      region: "self-hosted",
      serverUrl: "https://vault.example.test",
      email: "person@example.test",
    },
  });
});

test("vault search is case insensitive", () => {
  const item = {
    id: "1",
    name: "Example Login",
    subtitle: "alice@example.com",
    kind: "login",
    favorite: false,
    hasUsername: true,
    hasPassword: true,
    hasTotp: false,
  };
  expect(matches(item, "ALICE")).toBe(true);
  expect(matches(item, "missing")).toBe(false);
});

test("filtered vault selection stays inside the active view", () => {
  const items = [
    {
      id: "finance-first",
      name: "Bank",
      subtitle: "Checking",
      kind: "login",
      favorite: true,
      hasUsername: true,
      hasPassword: true,
      hasTotp: false,
      folderId: "finance",
    },
    {
      id: "outside",
      name: "Mail",
      subtitle: "Personal",
      kind: "login",
      favorite: false,
      hasUsername: true,
      hasPassword: true,
      hasTotp: false,
    },
    {
      id: "finance-second",
      name: "Card portal",
      subtitle: "Finance",
      kind: "login",
      favorite: false,
      hasUsername: true,
      hasPassword: true,
      hasTotp: false,
      folderId: "finance",
    },
  ];
  const afterDelete = items.filter((item) => item.id !== "finance-first");
  const visible = filterVaultItems(afterDelete, "folder:finance", "");
  expect(preferredItemSelection(visible, "outside")).toBe("finance-second");
  expect(filterVaultItems(items, "favorite", "bank")).toHaveLength(1);
  expect(filterVaultItems(items, "folder:missing", "")).toEqual([]);
});

test("vault selection is retained or falls back to the first item", () => {
  const snapshot = {
    email: "person@example.test",
    decryptFailures: 0,
    folders: [],
    items: [{ id: "first" }, { id: "second" }].map((item) => ({
      ...item,
      name: item.id,
      subtitle: "",
      kind: "login",
      favorite: false,
      hasUsername: true,
      hasPassword: true,
      hasTotp: false,
    })),
  } satisfies VaultSnapshot;

  expect(preferredSelection(snapshot, "second")).toBe("second");
  expect(preferredSelection(snapshot, "removed")).toBe("first");
  expect(preferredSelection({ ...snapshot, items: [] })).toBeUndefined();
});

test("adjacent vault selection clamps and chooses a useful edge", () => {
  const items = ["first", "second", "third"].map((id) => ({
    id,
    name: id,
    subtitle: "",
    kind: "login",
    favorite: false,
    hasUsername: false,
    hasPassword: false,
    hasTotp: false,
  }));
  expect(adjacentSelection(items, undefined, 1)).toBe("first");
  expect(adjacentSelection(items, undefined, -1)).toBe("third");
  expect(adjacentSelection(items, "first", -1)).toBe("first");
  expect(adjacentSelection(items, "second", 1)).toBe("third");
  expect(adjacentSelection(items, "third", 1)).toBe("third");
});
