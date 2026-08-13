import * as v from "valibot";

export const vaultItemSchema = v.object({
  id: v.string(),
  name: v.string(),
  subtitle: v.string(),
  kind: v.string(),
  favorite: v.boolean(),
  hasUsername: v.boolean(),
  hasPassword: v.boolean(),
  hasTotp: v.boolean(),
  folderId: v.optional(v.string()),
});
export type VaultItem = v.InferOutput<typeof vaultItemSchema>;

export const vaultFolderSchema = v.object({
  id: v.string(),
  name: v.string(),
});
export type VaultFolder = v.InferOutput<typeof vaultFolderSchema>;

export function validateFolderName(
  folders: readonly VaultFolder[],
  value: string,
  currentId?: string,
): { success: true; name: string } | { success: false; error: string } {
  const name = value.trim();
  if (!name) return { success: false, error: "Enter a folder name." };

  const duplicate = folders.some(
    (folder) =>
      folder.id !== currentId &&
      folder.name.trim().localeCompare(name, undefined, {
        sensitivity: "accent",
      }) === 0,
  );
  if (duplicate) {
    return { success: false, error: "A folder with this name already exists." };
  }

  return { success: true, name };
}

export const vaultSnapshotSchema = v.object({
  email: v.string(),
  items: v.array(vaultItemSchema),
  folders: v.array(vaultFolderSchema),
  decryptFailures: v.number(),
});
export type VaultSnapshot = v.InferOutput<typeof vaultSnapshotSchema>;
export type VaultItemFilter =
  | "all"
  | "login"
  | "note"
  | "card"
  | "favorite"
  | `folder:${string}`;

export const twoFactorOptionSchema = v.object({
  id: v.picklist(["authenticator", "email", "yubikey", "duo", "webauthn"]),
  label: v.string(),
  hint: v.optional(v.string()),
  supported: v.boolean(),
});
export type TwoFactorOption = v.InferOutput<typeof twoFactorOptionSchema>;

export const loginOutcomeSchema = v.union([
  v.object({
    status: v.literal("authenticated"),
    snapshot: vaultSnapshotSchema,
  }),
  v.object({
    status: v.literal("twoFactorRequired"),
    providers: v.array(twoFactorOptionSchema),
  }),
]);
export type LoginOutcome = v.InferOutput<typeof loginOutcomeSchema>;

export const itemDetailsSchema = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.string(),
  username: v.optional(v.string()),
  password: v.optional(v.string()),
  uris: v.array(v.string()),
  notes: v.optional(v.string()),
  totp: v.optional(v.string()),
  cardholderName: v.optional(v.string()),
  cardBrand: v.optional(v.string()),
  cardNumber: v.optional(v.string()),
  cardExpMonth: v.optional(v.string()),
  cardExpYear: v.optional(v.string()),
  cardCode: v.optional(v.string()),
  favorite: v.boolean(),
  hasPassword: v.boolean(),
  hasTotp: v.boolean(),
  hasCardNumber: v.boolean(),
  hasCardCode: v.boolean(),
  editable: v.boolean(),
  folderId: v.optional(v.string()),
});
export type ItemDetails = v.InferOutput<typeof itemDetailsSchema>;

export const totpCodeSchema = v.object({
  code: v.string(),
  period: v.number(),
  expiresAt: v.number(),
});
export type TotpCode = v.InferOutput<typeof totpCodeSchema>;

export const editableItemKindSchema = v.picklist(["login", "note", "card"]);
export type EditableItemKind = v.InferOutput<typeof editableItemKindSchema>;

export interface ItemDraft {
  kind: EditableItemKind;
  name: string;
  notes?: string;
  favorite: boolean;
  username?: string;
  password?: string;
  uri?: string;
  totp?: string;
  cardholderName?: string;
  cardBrand?: string;
  cardNumber?: string;
  cardExpMonth?: string;
  cardExpYear?: string;
  cardCode?: string;
  folderId?: string;
}

export interface PasswordGeneratorOptions {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  numbers: boolean;
  special: boolean;
  avoidAmbiguous: boolean;
}

export const securityPreferencesSchema = v.object({
  autoLockSeconds: v.union([
    v.literal(60),
    v.literal(300),
    v.literal(900),
    v.literal(1800),
  ]),
  clipboardClearSeconds: v.union([
    v.literal(0),
    v.literal(15),
    v.literal(30),
    v.literal(60),
  ]),
});
export type SecurityPreferences = v.InferOutput<
  typeof securityPreferencesSchema
>;

const optionalDraftText = v.optional(v.string());
export const itemDraftSchema = v.pipe(
  v.object({
    kind: editableItemKindSchema,
    name: v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1, "Enter a name for this item."),
    ),
    notes: optionalDraftText,
    favorite: v.boolean(),
    username: optionalDraftText,
    password: optionalDraftText,
    uri: optionalDraftText,
    totp: optionalDraftText,
    cardholderName: optionalDraftText,
    cardBrand: optionalDraftText,
    cardNumber: optionalDraftText,
    cardExpMonth: optionalDraftText,
    cardExpYear: optionalDraftText,
    cardCode: optionalDraftText,
    folderId: optionalDraftText,
  }),
  v.check(
    (draft) =>
      draft.kind !== "card" ||
      !draft.cardExpMonth?.trim() ||
      /^(?:0?[1-9]|1[0-2])$/.test(draft.cardExpMonth.trim()),
    "Expiry month must be between 1 and 12.",
  ),
  v.check(
    (draft) =>
      draft.kind !== "card" ||
      !draft.cardExpYear?.trim() ||
      /^\d{2}(?:\d{2})?$/.test(draft.cardExpYear.trim()),
    "Expiry year must use two or four digits.",
  ),
);

export function validateItemDraft(
  draft: ItemDraft,
): { success: true; draft: ItemDraft } | { success: false; error: string } {
  const result = v.safeParse(itemDraftSchema, draft);
  if (!result.success) {
    return {
      success: false,
      error: result.issues[0]?.message ?? "Check this item.",
    };
  }
  return { success: true, draft: result.output };
}

export const mutationOutcomeSchema = v.object({
  snapshot: vaultSnapshotSchema,
  id: v.optional(v.string()),
});
export type MutationOutcome = v.InferOutput<typeof mutationOutcomeSchema>;

export const loginPreferencesSchema = v.object({
  region: v.picklist(["us", "eu", "self-hosted"]),
  serverUrl: v.optional(v.pipe(v.string(), v.trim(), v.url())),
  email: v.pipe(v.string(), v.trim(), v.email()),
});
export type LoginPreferences = v.InferOutput<typeof loginPreferencesSchema>;

export function validateLoginPreferences(
  input: LoginPreferences,
):
  | { success: true; preferences: LoginPreferences }
  | { success: false; error: string } {
  const normalized = {
    ...input,
    email: input.email.trim(),
    serverUrl:
      input.region === "self-hosted" ? input.serverUrl?.trim() : undefined,
  };
  if (!normalized.email) {
    return { success: false, error: "Enter your email address." };
  }
  if (input.region === "self-hosted" && !normalized.serverUrl) {
    return { success: false, error: "Enter your self-hosted server URL." };
  }
  const result = v.safeParse(loginPreferencesSchema, normalized);
  if (!result.success) {
    return {
      success: false,
      error:
        input.region === "self-hosted" && normalized.serverUrl
          ? "Enter a valid server URL and email address."
          : "Enter a valid email address.",
    };
  }
  return { success: true, preferences: result.output };
}

export const optionalLoginPreferencesSchema = v.nullable(
  loginPreferencesSchema,
);
export const booleanSchema = v.boolean();
export const stringSchema = v.string();
export const themeSchema = v.picklist(["light", "dark"]);
export const optionalThemeSchema = v.nullable(themeSchema);
export type Theme = v.InferOutput<typeof themeSchema>;

const envelopeSchema = v.union([
  v.object({ ok: v.literal(true), value: v.unknown() }),
  v.object({ ok: v.literal(false), error: v.optional(v.string()) }),
]);

export function unwrap<
  const TSchema extends v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>,
>(schema: TSchema, raw: string): v.InferOutput<TSchema> {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new Error("The native vault returned an invalid response.");
  }

  const envelope = v.safeParse(envelopeSchema, decoded);
  if (!envelope.success) {
    throw new Error("The native vault returned an invalid response.");
  }
  if (!envelope.output.ok) {
    throw new Error(
      envelope.output.error || "The native vault operation failed.",
    );
  }

  const value = v.safeParse(schema, envelope.output.value);
  if (!value.success) {
    const details = value.issues.map((issue) => issue.message).join("; ");
    throw new Error(`The native vault returned invalid data: ${details}`);
  }
  return value.output;
}

export function validateNative<
  const TSchema extends v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>,
>(schema: TSchema, value: unknown): v.InferOutput<TSchema> {
  const parsed = v.safeParse(schema, value);
  if (!parsed.success) {
    const details = parsed.issues.map((issue) => issue.message).join("; ");
    throw new Error(`The native vault returned invalid data: ${details}`);
  }
  return parsed.output;
}

export function matches(item: VaultItem, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return (
    needle.length === 0 ||
    item.name.toLocaleLowerCase().includes(needle) ||
    item.subtitle.toLocaleLowerCase().includes(needle)
  );
}

export function filterVaultItems(
  items: readonly VaultItem[],
  filter: VaultItemFilter,
  query: string,
): VaultItem[] {
  return items.filter((item) => {
    const categoryMatches = filter.startsWith("folder:")
      ? item.folderId === filter.slice("folder:".length)
      : filter === "all" ||
        (filter === "favorite" ? item.favorite : item.kind === filter);
    return categoryMatches && matches(item, query);
  });
}

export function formatSecurityDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds === 60) return "1 minute";
  return `${seconds / 60} minutes`;
}

export function clipboardCopyNotice(seconds: number): string {
  if (seconds === 0) {
    return "Copied to clipboard. Automatic clearing is disabled.";
  }
  return `Copied. The clipboard clears after ${formatSecurityDuration(
    seconds,
  )} if unchanged.`;
}

export function formatAuthenticatorCode(code: string): string {
  if (!/^\d+$/.test(code) || code.length < 6 || code.length % 2 !== 0) {
    return code;
  }
  const middle = code.length / 2;
  return `${code.slice(0, middle)} ${code.slice(middle)}`;
}

export function remainingTotpSeconds(
  code: TotpCode,
  nowMilliseconds: number,
): number {
  return Math.max(0, Math.ceil(code.expiresAt - nowMilliseconds / 1_000));
}

/** Keep the current item when possible, otherwise choose a useful default. */
export function preferredItemSelection(
  items: readonly VaultItem[],
  current?: string,
): string | undefined {
  if (current && items.some((item) => item.id === current)) return current;
  return items[0]?.id;
}

export function preferredSelection(
  snapshot: VaultSnapshot,
  current?: string,
): string | undefined {
  return preferredItemSelection(snapshot.items, current);
}

export function adjacentSelection(
  items: readonly VaultItem[],
  current: string | undefined,
  direction: -1 | 1,
): string | undefined {
  if (items.length === 0) return undefined;
  const currentIndex = items.findIndex((item) => item.id === current);
  if (currentIndex < 0) {
    return direction > 0 ? items[0]?.id : items.at(-1)?.id;
  }
  const nextIndex = Math.max(
    0,
    Math.min(items.length - 1, currentIndex + direction),
  );
  return items[nextIndex]?.id;
}
