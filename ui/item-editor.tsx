import { Button, Input, Spinner, TextArea } from "@wabou/components";
import {
  createShortcuts,
  Modal,
  ScrollArea,
  Text,
  View,
} from "@wabou/primitives";
import CreditCard from "lucide-solid/icons/credit-card";
import KeyRound from "lucide-solid/icons/key-round";
import Save from "lucide-solid/icons/save";
import Sparkles from "lucide-solid/icons/sparkles";
import StickyNote from "lucide-solid/icons/sticky-note";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  onMount,
  Show,
} from "solid-js";
import {
  type EditableItemKind,
  type ItemDetails,
  type ItemDraft,
  type PasswordGeneratorOptions,
  type VaultFolder,
  validateItemDraft,
} from "./model";
import { useWardenTheme } from "./theme";

interface ItemEditorProps {
  item?: ItemDetails;
  initialFolderId?: string;
  folders: readonly VaultFolder[];
  busy: boolean;
  generatePassword(
    options: PasswordGeneratorOptions,
  ): Promise<string | undefined>;
  onSave(draft: ItemDraft): void | Promise<void>;
  onCancel(): void;
}

function Field(props: { label: string; children: JSX.Element }) {
  return (
    <View class="flex flex-col gap-2">
      <Text class="text-xs font-medium text-slate-400">{props.label}</Text>
      {props.children}
    </View>
  );
}

export function ItemEditor(props: ItemEditorProps) {
  const { theme } = useWardenTheme();
  let nameInput: HTMLInputElement | undefined;
  const [kind, setKind] = createSignal<EditableItemKind>("login");
  const [name, setName] = createSignal("");
  const [notes, setNotes] = createSignal("");
  const [favorite, setFavorite] = createSignal(false);
  const [folderId, setFolderId] = createSignal("");
  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [uri, setUri] = createSignal("");
  const [totp, setTotp] = createSignal("");
  const [cardholderName, setCardholderName] = createSignal("");
  const [cardBrand, setCardBrand] = createSignal("");
  const [cardNumber, setCardNumber] = createSignal("");
  const [cardExpMonth, setCardExpMonth] = createSignal("");
  const [cardExpYear, setCardExpYear] = createSignal("");
  const [cardCode, setCardCode] = createSignal("");
  const [initialDraft, setInitialDraft] = createSignal("");
  const [validationError, setValidationError] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [discardConfirm, setDiscardConfirm] = createSignal(false);
  const [generatorOpen, setGeneratorOpen] = createSignal(false);
  const [generatedPassword, setGeneratedPassword] = createSignal("");
  const [generatorLength, setGeneratorLength] = createSignal(20);
  const [generatorLowercase, setGeneratorLowercase] = createSignal(true);
  const [generatorUppercase, setGeneratorUppercase] = createSignal(true);
  const [generatorNumbers, setGeneratorNumbers] = createSignal(true);
  const [generatorSpecial, setGeneratorSpecial] = createSignal(true);
  const [generatorAvoidAmbiguous, setGeneratorAvoidAmbiguous] =
    createSignal(true);

  const draft = (): ItemDraft => ({
    kind: kind(),
    name: name(),
    notes: notes(),
    favorite: favorite(),
    folderId: folderId() || undefined,
    username: username(),
    password: password(),
    uri: uri(),
    totp: totp(),
    cardholderName: cardholderName(),
    cardBrand: cardBrand(),
    cardNumber: cardNumber(),
    cardExpMonth: cardExpMonth(),
    cardExpYear: cardExpYear(),
    cardCode: cardCode(),
  });
  const dirty = createMemo(() => JSON.stringify(draft()) !== initialDraft());

  onMount(() => Promise.resolve().then(() => nameInput?.focus()));

  createEffect(() => {
    const item = props.item;
    setKind(
      item?.kind === "note" || item?.kind === "card" ? item.kind : "login",
    );
    setName(item?.name ?? "");
    setNotes(item?.notes ?? "");
    setFavorite(item?.favorite ?? false);
    setFolderId(item?.folderId ?? props.initialFolderId ?? "");
    setUsername(item?.username ?? "");
    setPassword(item?.password ?? "");
    setUri(item?.uris[0] ?? "");
    setTotp(item?.totp ?? "");
    setCardholderName(item?.cardholderName ?? "");
    setCardBrand(item?.cardBrand ?? "");
    setCardNumber(item?.cardNumber ?? "");
    setCardExpMonth(item?.cardExpMonth ?? "");
    setCardExpYear(item?.cardExpYear ?? "");
    setCardCode(item?.cardCode ?? "");
    setInitialDraft(JSON.stringify(draft()));
    setValidationError("");
  });

  const kinds: ReadonlyArray<{ id: EditableItemKind; label: string }> = [
    { id: "login", label: "Login" },
    { id: "note", label: "Secure note" },
    { id: "card", label: "Card" },
  ];

  function icon(value: EditableItemKind) {
    if (value === "note") return <StickyNote size={15} />;
    if (value === "card") return <CreditCard size={15} />;
    return <KeyRound size={15} />;
  }

  async function save() {
    if (props.busy || saving()) return;
    const result = validateItemDraft(draft());
    if (!result.success) {
      setValidationError(result.error);
      return;
    }
    setValidationError("");
    setSaving(true);
    try {
      await props.onSave(result.draft);
    } finally {
      setSaving(false);
    }
  }

  function requestCancel() {
    if (dirty()) setDiscardConfirm(true);
    else props.onCancel();
  }

  function generatorOptions(): PasswordGeneratorOptions {
    return {
      length: generatorLength(),
      lowercase: generatorLowercase(),
      uppercase: generatorUppercase(),
      numbers: generatorNumbers(),
      special: generatorSpecial(),
      avoidAmbiguous: generatorAvoidAmbiguous(),
    };
  }

  async function regeneratePassword() {
    setGeneratedPassword("");
    const generated = await props.generatePassword(generatorOptions());
    if (generated) setGeneratedPassword(generated);
  }

  function openGenerator() {
    setGeneratorOpen(true);
    void regeneratePassword();
  }

  function toggleCharacterSet(
    current: boolean,
    setter: (value: boolean) => void,
  ) {
    const enabledCount = [
      generatorLowercase(),
      generatorUppercase(),
      generatorNumbers(),
      generatorSpecial(),
    ].filter(Boolean).length;
    if (current && enabledCount === 1) return;
    setter(!current);
    setGeneratedPassword("");
  }

  const shortcuts = createShortcuts({
    "Primary+S": () => void save(),
    Escape: requestCancel,
  });

  return (
    <View
      class="min-w-0 flex-1 flex flex-col"
      onKeyDown={shortcuts.bindings.onKeyDown}
    >
      <View
        class={
          theme() === "dark"
            ? "h-16 shrink-0 border-b border-slate-800 px-3 flex items-center gap-1"
            : "h-16 shrink-0 border-b border-slate-200 bg-white px-3 flex items-center gap-1"
        }
      >
        <View class="min-w-0 flex-1">
          <Text
            class={
              theme() === "dark"
                ? "w-full truncate text-lg font-semibold text-slate-100"
                : "w-full truncate text-lg font-semibold text-slate-900"
            }
          >
            {props.item ? "Edit item" : "New item"}
          </Text>
        </View>
        <Button
          size="sm"
          variant="ghost"
          disabled={props.busy}
          onClick={requestCancel}
        >
          <Text>Cancel</Text>
        </Button>
        <Button
          size="sm"
          disabled={props.busy || saving() || !dirty()}
          onClick={() => void save()}
        >
          <View class="flex items-center gap-2">
            <Save size={15} />
            <Text>{saving() ? "Saving…" : "Save"}</Text>
          </View>
        </Button>
      </View>
      <ScrollArea class="min-h-0 flex-1">
        <View class="w-full max-w-[760px] mx-auto p-6 flex flex-col gap-5">
          <Show when={validationError()}>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-red-900 bg-slate-900 px-4 py-3"
                  : "rounded-lg border border-red-200 bg-red-50 px-4 py-3"
              }
            >
              <Text class="text-sm text-red-500">{validationError()}</Text>
            </View>
          </Show>
          <Field label="Type">
            <View class="flex flex-wrap gap-2">
              <For each={kinds}>
                {(entry) => (
                  <Button
                    size="sm"
                    variant={kind() === entry.id ? "secondary" : "outline"}
                    disabled={Boolean(props.item) || props.busy}
                    onClick={() => setKind(entry.id)}
                  >
                    <View class="flex items-center gap-2">
                      {icon(entry.id)}
                      <Text>{entry.label}</Text>
                    </View>
                  </Button>
                )}
              </For>
            </View>
          </Field>
          <Field label="Name">
            <Input
              ref={(element) => {
                nameInput = element;
              }}
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Button
            class="justify-start"
            variant={favorite() ? "secondary" : "outline"}
            disabled={props.busy}
            onClick={() => setFavorite(!favorite())}
          >
            {favorite() ? "★ Favorite" : "☆ Add to favorites"}
          </Button>

          <Field label="Folder">
            <View class="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={folderId() ? "outline" : "secondary"}
                disabled={props.busy}
                onClick={() => setFolderId("")}
              >
                No folder
              </Button>
              <For each={props.folders}>
                {(folder) => (
                  <Button
                    size="sm"
                    variant={folderId() === folder.id ? "secondary" : "outline"}
                    disabled={props.busy}
                    onClick={() => setFolderId(folder.id)}
                  >
                    {folder.name}
                  </Button>
                )}
              </For>
            </View>
          </Field>

          <Show when={kind() === "login"}>
            <Field label="Username">
              <Input
                value={username()}
                onInput={(event) => setUsername(event.currentTarget.value)}
              />
            </Field>
            <Field label="Password">
              <View class="flex items-center gap-2">
                <View class="min-w-0 flex-1">
                  <Input
                    type="password"
                    value={password()}
                    onInput={(event) => setPassword(event.currentTarget.value)}
                  />
                </View>
                <Button
                  variant="outline"
                  disabled={props.busy}
                  onClick={openGenerator}
                >
                  <View class="flex items-center gap-2">
                    <Sparkles size={15} />
                    <Text>Generate</Text>
                  </View>
                </Button>
              </View>
            </Field>
            <Field label="Website">
              <Input
                placeholder="https://example.com"
                value={uri()}
                onInput={(event) => setUri(event.currentTarget.value)}
              />
            </Field>
            <Field label="Authenticator key">
              <Input
                type="password"
                value={totp()}
                onInput={(event) => setTotp(event.currentTarget.value)}
              />
            </Field>
          </Show>

          <Show when={kind() === "card"}>
            <Field label="Cardholder name">
              <Input
                value={cardholderName()}
                onInput={(event) =>
                  setCardholderName(event.currentTarget.value)
                }
              />
            </Field>
            <View class="flex flex-wrap gap-3">
              <View class="min-w-[120px] flex-1">
                <Field label="Brand">
                  <Input
                    value={cardBrand()}
                    onInput={(event) => setCardBrand(event.currentTarget.value)}
                  />
                </Field>
              </View>
              <View class="min-w-[120px] flex-1">
                <Field label="Number">
                  <Input
                    type="password"
                    value={cardNumber()}
                    onInput={(event) =>
                      setCardNumber(event.currentTarget.value)
                    }
                  />
                </Field>
              </View>
            </View>
            <View class="flex flex-wrap gap-3">
              <View class="min-w-[120px] flex-1">
                <Field label="Expiry month">
                  <Input
                    value={cardExpMonth()}
                    onInput={(event) =>
                      setCardExpMonth(event.currentTarget.value)
                    }
                  />
                </Field>
              </View>
              <View class="min-w-[120px] flex-1">
                <Field label="Expiry year">
                  <Input
                    value={cardExpYear()}
                    onInput={(event) =>
                      setCardExpYear(event.currentTarget.value)
                    }
                  />
                </Field>
              </View>
              <View class="min-w-[120px] flex-1">
                <Field label="Security code">
                  <Input
                    type="password"
                    value={cardCode()}
                    onInput={(event) => setCardCode(event.currentTarget.value)}
                  />
                </Field>
              </View>
            </View>
          </Show>

          <Field label={kind() === "note" ? "Secure note" : "Notes"}>
            <TextArea
              class="h-32"
              value={notes()}
              onInput={(event) => setNotes(event.currentTarget.value)}
            />
          </Field>
        </View>
      </ScrollArea>
      <View
        class={
          theme() === "dark"
            ? "h-9 shrink-0 border-t border-slate-800 px-5 flex items-center"
            : "h-9 shrink-0 border-t border-slate-200 bg-white px-5 flex items-center"
        }
      >
        <Text class="text-xs text-slate-600">⌘/Ctrl+S save · Esc cancel</Text>
      </View>
      <Modal
        open={generatorOpen()}
        onOpenChange={setGeneratorOpen}
        aria-label="Password generator"
        contentClass={
          theme() === "dark"
            ? "w-96 rounded-xl border border-slate-700 bg-slate-900 p-5"
            : "w-96 rounded-xl border border-slate-200 bg-white p-5"
        }
      >
        <View class="flex flex-col gap-5">
          <View class="flex flex-col gap-1">
            <Text
              class={
                theme() === "dark"
                  ? "text-lg font-semibold text-slate-100"
                  : "text-lg font-semibold text-slate-900"
              }
            >
              Password generator
            </Text>
            <Text class="w-full whitespace-normal text-xs text-slate-500">
              Generated locally with the pinned Bitwarden Rust SDK.
            </Text>
          </View>
          <View
            class={
              theme() === "dark"
                ? "rounded-lg border border-slate-700 bg-slate-950 p-4 flex flex-col gap-1"
                : "rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col gap-1"
            }
          >
            <Text class="text-xs text-slate-500">Preview</Text>
            <Show
              when={props.busy && !generatedPassword()}
              fallback={
                <Text
                  class={
                    theme() === "dark"
                      ? "w-full whitespace-normal text-base font-medium text-slate-100"
                      : "w-full whitespace-normal text-base font-medium text-slate-900"
                  }
                >
                  {generatedPassword() || "Generate to preview these options."}
                </Text>
              }
            >
              <View class="flex items-center gap-2 text-slate-400">
                <Spinner class="w-5 h-5" />
                <Text class="text-sm">Generating locally…</Text>
              </View>
            </Show>
          </View>
          <View class="flex items-center gap-3">
            <Text class="text-sm text-slate-400">Length</Text>
            <View class="flex-1" />
            <Button
              size="icon"
              variant="outline"
              disabled={props.busy || generatorLength() <= 5}
              aria-label="Decrease password length"
              onClick={() => {
                setGeneratorLength(generatorLength() - 1);
                setGeneratedPassword("");
              }}
            >
              −
            </Button>
            <Text
              class={
                theme() === "dark"
                  ? "w-20 text-center text-sm text-slate-200"
                  : "w-20 text-center text-sm text-slate-800"
              }
            >
              {generatorLength()} characters
            </Text>
            <Button
              size="icon"
              variant="outline"
              disabled={props.busy || generatorLength() >= 128}
              aria-label="Increase password length"
              onClick={() => {
                setGeneratorLength(generatorLength() + 1);
                setGeneratedPassword("");
              }}
            >
              +
            </Button>
          </View>
          <View class="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={generatorLowercase() ? "secondary" : "outline"}
              disabled={props.busy}
              onClick={() =>
                toggleCharacterSet(generatorLowercase(), setGeneratorLowercase)
              }
            >
              Lowercase
            </Button>
            <Button
              size="sm"
              variant={generatorUppercase() ? "secondary" : "outline"}
              disabled={props.busy}
              onClick={() =>
                toggleCharacterSet(generatorUppercase(), setGeneratorUppercase)
              }
            >
              Uppercase
            </Button>
            <Button
              size="sm"
              variant={generatorNumbers() ? "secondary" : "outline"}
              disabled={props.busy}
              onClick={() =>
                toggleCharacterSet(generatorNumbers(), setGeneratorNumbers)
              }
            >
              Numbers
            </Button>
            <Button
              size="sm"
              variant={generatorSpecial() ? "secondary" : "outline"}
              disabled={props.busy}
              onClick={() =>
                toggleCharacterSet(generatorSpecial(), setGeneratorSpecial)
              }
            >
              Symbols
            </Button>
            <Button
              size="sm"
              variant={generatorAvoidAmbiguous() ? "secondary" : "outline"}
              disabled={props.busy}
              onClick={() => {
                setGeneratorAvoidAmbiguous(!generatorAvoidAmbiguous());
                setGeneratedPassword("");
              }}
            >
              Avoid ambiguous
            </Button>
          </View>
          <View class="flex items-center gap-2">
            <Button
              variant="outline"
              disabled={props.busy}
              onClick={() => void regeneratePassword()}
            >
              Generate again
            </Button>
            <View class="flex-1" />
            <Button variant="ghost" onClick={() => setGeneratorOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={props.busy || !generatedPassword()}
              onClick={() => {
                setPassword(generatedPassword());
                setGeneratorOpen(false);
              }}
            >
              Use password
            </Button>
          </View>
        </View>
      </Modal>
      <Modal
        open={discardConfirm()}
        onOpenChange={(open) => setDiscardConfirm(open)}
        aria-label="Discard unsaved changes"
        contentClass={
          theme() === "dark"
            ? "w-96 rounded-xl border border-slate-700 bg-slate-900 p-5"
            : "w-96 rounded-xl border border-slate-200 bg-white p-5"
        }
        children={
          <View class="flex flex-col gap-4">
            <View class="flex flex-col gap-2">
              <Text
                class={
                  theme() === "dark"
                    ? "text-lg font-semibold text-slate-100"
                    : "text-lg font-semibold text-slate-900"
                }
              >
                Discard changes?
              </Text>
              <Text class="w-full whitespace-normal text-sm text-slate-400">
                Your edits to this vault item have not been saved.
              </Text>
            </View>
            <View class="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setDiscardConfirm(false)}
              >
                Keep editing
              </Button>
              <Button variant="destructive" onClick={props.onCancel}>
                Discard
              </Button>
            </View>
          </View>
        }
      />
    </View>
  );
}
