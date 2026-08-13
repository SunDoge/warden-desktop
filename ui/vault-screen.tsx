import { Button, Input, Spinner } from "@wabou/components";
import {
  createNotifications,
  createShortcuts,
  Modal,
  NotificationRegion,
  ScrollArea,
  Text,
  View,
} from "@wabou/primitives";
import CheckCircle2 from "lucide-solid/icons/check-circle-2";
import CircleAlert from "lucide-solid/icons/circle-alert";
import Clock3 from "lucide-solid/icons/clock-3";
import Copy from "lucide-solid/icons/copy";
import CreditCard from "lucide-solid/icons/credit-card";
import ExternalLink from "lucide-solid/icons/external-link";
import Eye from "lucide-solid/icons/eye";
import EyeOff from "lucide-solid/icons/eye-off";
import Folder from "lucide-solid/icons/folder";
import KeyRound from "lucide-solid/icons/key-round";
import LayoutGrid from "lucide-solid/icons/layout-grid";
import LockKeyhole from "lucide-solid/icons/lock-keyhole";
import MoreHorizontal from "lucide-solid/icons/more-horizontal";
import Pencil from "lucide-solid/icons/pencil";
import Plus from "lucide-solid/icons/plus";
import RefreshCw from "lucide-solid/icons/refresh-cw";
import SearchX from "lucide-solid/icons/search-x";
import Settings from "lucide-solid/icons/settings";
import ShieldCheck from "lucide-solid/icons/shield-check";
import Star from "lucide-solid/icons/star";
import StickyNote from "lucide-solid/icons/sticky-note";
import Trash2 from "lucide-solid/icons/trash-2";
import X from "lucide-solid/icons/x";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
} from "solid-js";
import { ItemEditor } from "./item-editor";
import type {
  ItemDetails,
  ItemDraft,
  PasswordGeneratorOptions,
  SecurityPreferences,
  TotpCode,
  VaultFolder,
  VaultSnapshot,
} from "./model";
import {
  adjacentSelection,
  filterVaultItems,
  formatAuthenticatorCode,
  preferredItemSelection,
  type VaultItemFilter,
  validateFolderName,
} from "./model";
import { SettingsScreen } from "./settings-screen";
import { useWardenTheme } from "./theme";

export interface VaultScreenProps {
  snapshot: Accessor<VaultSnapshot>;
  selected: Accessor<ItemDetails | undefined>;
  selectedId: Accessor<string | undefined>;
  selectionLoading: Accessor<boolean>;
  totp: Accessor<TotpCode | undefined>;
  totpError: Accessor<string>;
  totpLoading: Accessor<boolean>;
  totpSecondsRemaining: Accessor<number>;
  query: Accessor<string>;
  busy: Accessor<boolean>;
  error: Accessor<string>;
  notice: Accessor<string>;
  setQuery(value: string): void;
  refresh(): void;
  lock(): void;
  selectItem(id: string | undefined): void;
  copy(
    field: "username" | "password" | "totp" | "cardNumber" | "cardCode",
  ): void;
  loadEditableItem(id: string): Promise<ItemDetails | undefined>;
  generatePassword(
    options: PasswordGeneratorOptions,
  ): Promise<string | undefined>;
  createItem(draft: ItemDraft): Promise<boolean>;
  createFolder(name: string): Promise<boolean>;
  renameFolder(id: string, name: string): Promise<boolean>;
  deleteFolder(id: string): Promise<boolean>;
  updateItem(id: string, draft: ItemDraft): Promise<boolean>;
  setFavorite(id: string, favorite: boolean): Promise<boolean>;
  deleteItem(id: string): Promise<boolean>;
  openWebsite(uri: string): void;
  securityPreferences: Accessor<SecurityPreferences>;
  themeSaving: Accessor<boolean>;
  securitySaving: Accessor<boolean>;
  setSecurityPreferences(
    preferences: SecurityPreferences,
  ): void | Promise<void>;
}

function DetailSkeleton(props: { theme: "light" | "dark" }) {
  return (
    <View
      class="w-full max-w-[720px] flex flex-col gap-6"
      role="status"
      aria-label="Loading item details"
    >
      <View class="flex flex-col gap-2">
        <View
          class={
            props.theme === "dark"
              ? "w-40 h-7 rounded-md bg-slate-800"
              : "w-40 h-7 rounded-md bg-slate-200"
          }
        />
        <View
          class={
            props.theme === "dark"
              ? "w-20 h-4 rounded-md bg-slate-800"
              : "w-20 h-4 rounded-md bg-slate-200"
          }
        />
        <View
          class={
            props.theme === "dark"
              ? "w-28 h-3 rounded-md bg-slate-800"
              : "w-28 h-3 rounded-md bg-slate-200"
          }
        />
      </View>
      <For each={[0, 1, 2]}>
        {() => (
          <View
            class={
              props.theme === "dark"
                ? "h-20 rounded-lg border border-slate-800 p-4 flex items-center gap-4"
                : "h-20 rounded-lg border border-slate-200 bg-white p-4 flex items-center gap-4"
            }
          >
            <View class="min-w-0 flex-1 flex flex-col gap-3">
              <View
                class={
                  props.theme === "dark"
                    ? "w-20 h-3 rounded-md bg-slate-800"
                    : "w-20 h-3 rounded-md bg-slate-200"
                }
              />
              <View
                class={
                  props.theme === "dark"
                    ? "w-48 max-w-full h-4 rounded-md bg-slate-800"
                    : "w-48 max-w-full h-4 rounded-md bg-slate-200"
                }
              />
            </View>
            <View
              class={
                props.theme === "dark"
                  ? "w-9 h-9 shrink-0 rounded-md bg-slate-800"
                  : "w-9 h-9 shrink-0 rounded-md bg-slate-200"
              }
            />
          </View>
        )}
      </For>
    </View>
  );
}

export function VaultScreen(props: VaultScreenProps) {
  const { theme } = useWardenTheme();
  const notifications = createNotifications({
    defaultDuration: 4_500,
    limit: 3,
  });
  let announcedNotice = "";
  let announcedError = "";
  let searchInput: HTMLInputElement | undefined;
  let newFolderInput: HTMLInputElement | undefined;
  let managedFolderInput: HTMLInputElement | undefined;
  type CategoryFilter = "all" | "login" | "note" | "card" | "favorite";
  type Section = "vault" | "settings";
  const [filter, setFilter] = createSignal<VaultItemFilter>("all");
  const [section, setSection] = createSignal<Section>("vault");
  const [editor, setEditor] = createSignal<"new" | "edit">();
  const [editableItem, setEditableItem] = createSignal<ItemDetails>();
  const [revealedPassword, setRevealedPassword] = createSignal<string>();
  const [passwordRevealing, setPasswordRevealing] = createSignal(false);
  const [confirmDelete, setConfirmDelete] = createSignal(false);
  const [folderDialog, setFolderDialog] = createSignal(false);
  const [folderName, setFolderName] = createSignal("");
  const [managedFolder, setManagedFolder] = createSignal<VaultFolder>();
  const [managedFolderName, setManagedFolderName] = createSignal("");
  const [confirmFolderDelete, setConfirmFolderDelete] = createSignal(false);
  const newFolderValidation = createMemo(() =>
    validateFolderName(props.snapshot().folders, folderName()),
  );
  const managedFolderValidation = createMemo(() =>
    validateFolderName(
      props.snapshot().folders,
      managedFolderName(),
      managedFolder()?.id,
    ),
  );
  const newFolderError = () => {
    const validation = newFolderValidation();
    return validation.success ? "" : validation.error;
  };
  const managedFolderError = () => {
    const validation = managedFolderValidation();
    return validation.success ? "" : validation.error;
  };
  const canRenameFolder = () => {
    const folder = managedFolder();
    const validation = managedFolderValidation();
    return Boolean(
      folder && validation.success && validation.name !== folder.name,
    );
  };
  const managedFolderItemCount = () => {
    const folder = managedFolder();
    return folder ? folderItemCount(folder.id) : 0;
  };

  function showOperationNotification(
    message: string,
    kind: "success" | "error",
  ) {
    notifications.show({
      "aria-label": message,
      priority: kind === "error" ? "assertive" : "polite",
      duration: kind === "error" ? 7_000 : undefined,
      content: ({ dismiss }) => (
        <View
          class={
            kind === "error"
              ? theme() === "dark"
                ? "w-80 rounded-lg border border-red-900 bg-slate-900 p-3 flex items-center gap-3 shadow-lg"
                : "w-80 rounded-lg border border-red-200 bg-white p-3 flex items-center gap-3 shadow-lg"
              : theme() === "dark"
                ? "w-80 rounded-lg border border-slate-700 bg-slate-900 p-3 flex items-center gap-3 shadow-lg"
                : "w-80 rounded-lg border border-slate-200 bg-white p-3 flex items-center gap-3 shadow-lg"
          }
        >
          {kind === "error" ? (
            <CircleAlert class="shrink-0 text-red-500" size={18} />
          ) : (
            <CheckCircle2 class="shrink-0 text-sky-400" size={18} />
          )}
          <Text
            class={
              theme() === "dark"
                ? "w-full min-w-0 flex-1 whitespace-normal text-sm text-slate-100"
                : "w-full min-w-0 flex-1 whitespace-normal text-sm text-slate-900"
            }
          >
            {message}
          </Text>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Dismiss notification"
            onClick={dismiss}
          >
            <X size={15} />
          </Button>
        </View>
      ),
    });
  }

  createEffect(() => {
    const message = props.notice();
    if (!message) {
      announcedNotice = "";
      return;
    }
    if (message === announcedNotice) return;
    announcedNotice = message;
    showOperationNotification(message, "success");
  });

  createEffect(() => {
    const message = props.error();
    if (!message) {
      announcedError = "";
      return;
    }
    if (message === announcedError) return;
    announcedError = message;
    showOperationNotification(message, "error");
  });
  const visibleItems = createMemo(() =>
    filterVaultItems(props.snapshot().items, filter(), props.query()),
  );
  createEffect(() => {
    const current = props.selectedId();
    const next = preferredItemSelection(visibleItems(), current);
    if (next !== current) props.selectItem(next);
  });
  createEffect(() => {
    props.selectedId();
    setRevealedPassword(undefined);
    setPasswordRevealing(false);
  });
  const activeFolder = createMemo(() => {
    const selected = filter();
    if (!selected.startsWith("folder:")) return undefined;
    const id = selected.slice("folder:".length);
    return props.snapshot().folders.find((folder) => folder.id === id);
  });

  const navItems: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
    { id: "all", label: "All items" },
    { id: "favorite", label: "Favorites" },
    { id: "login", label: "Logins" },
    { id: "note", label: "Secure notes" },
    { id: "card", label: "Cards" },
  ];

  function filterIcon(id: CategoryFilter) {
    if (id === "favorite") return <Star size={16} />;
    if (id === "login") return <KeyRound size={16} />;
    if (id === "note") return <StickyNote size={16} />;
    if (id === "card") return <CreditCard size={16} />;
    return <LayoutGrid size={16} />;
  }

  function itemKindLabel(kind: ItemDetails["kind"]) {
    if (kind === "login") return "Login";
    if (kind === "card") return "Card";
    return "Secure note";
  }

  function itemIcon(kind: string) {
    if (kind === "note") return <StickyNote size={16} />;
    if (kind === "card") return <CreditCard size={16} />;
    return <KeyRound size={16} />;
  }

  function selectFilter(next: VaultItemFilter) {
    setFilter(next);
    setSection("vault");
    const items = filterVaultItems(props.snapshot().items, next, props.query());
    props.selectItem(preferredItemSelection(items, props.selectedId()));
  }

  function filterTitle() {
    const folder = activeFolder();
    if (folder) return folder.name;
    return navItems.find((item) => item.id === filter())?.label ?? "My vault";
  }

  function folderItemCount(id: string) {
    return props.snapshot().items.filter((item) => item.folderId === id).length;
  }

  function totpProgress() {
    const value = props.totp();
    if (!value || value.period <= 0) return 0;
    return Math.max(
      0,
      Math.min(100, (props.totpSecondsRemaining() / value.period) * 100),
    );
  }

  async function togglePasswordVisibility() {
    if (revealedPassword() !== undefined) {
      setRevealedPassword(undefined);
      return;
    }
    const selected = props.selected();
    if (!selected || passwordRevealing()) return;
    const selectedId = selected.id;
    setPasswordRevealing(true);
    try {
      const editable = await props.loadEditableItem(selectedId);
      if (
        props.selectedId() === selectedId &&
        editable?.password !== undefined
      ) {
        setRevealedPassword(editable.password);
      }
    } finally {
      setPasswordRevealing(false);
    }
  }

  function openFolderCreator() {
    if (props.busy()) return;
    setFolderDialog(true);
    Promise.resolve().then(() => newFolderInput?.focus());
  }

  function openFolderManager(folder: VaultFolder) {
    if (props.busy()) return;
    setManagedFolder(folder);
    setManagedFolderName(folder.name);
    setConfirmFolderDelete(false);
    Promise.resolve().then(() => managedFolderInput?.focus());
  }

  async function submitFolderCreate() {
    const validation = newFolderValidation();
    if (!validation.success || props.busy()) return;
    if (await props.createFolder(validation.name)) {
      setFolderName("");
      setFolderDialog(false);
    }
  }

  async function submitFolderRename() {
    const folder = managedFolder();
    const validation = managedFolderValidation();
    if (
      !folder ||
      !validation.success ||
      validation.name === folder.name ||
      props.busy()
    )
      return;
    if (await props.renameFolder(folder.id, validation.name))
      setManagedFolder(undefined);
  }

  function focusSearch() {
    if (editor()) return;
    setSection("vault");
    Promise.resolve().then(() => searchInput?.focus());
  }

  function openNewItem() {
    if (editor() || props.busy()) return;
    setEditableItem(undefined);
    setSection("vault");
    setEditor("new");
  }

  function moveSelection(direction: -1 | 1) {
    const next = adjacentSelection(
      visibleItems(),
      props.selectedId(),
      direction,
    );
    if (next) props.selectItem(next);
  }

  const shortcuts = createShortcuts({
    "Primary+F": focusSearch,
    "Primary+K": focusSearch,
    "Primary+N": openNewItem,
    "Primary+R": () => {
      if (!editor() && !props.busy()) props.refresh();
    },
  });

  return (
    <View
      class="h-full w-full flex bg-canvas text-primary"
      onKeyDown={shortcuts.bindings.onKeyDown}
    >
      <View class="w-56 shrink-0 border-r border-subtle bg-surface p-3 flex flex-col gap-5">
        <View class="px-2 py-2 flex flex-col gap-2">
          <View class="flex items-center gap-2 text-sky-400">
            <ShieldCheck size={20} />
            <Text
              class={
                theme() === "dark"
                  ? "text-lg font-semibold text-slate-100"
                  : "text-lg font-semibold text-slate-900"
              }
            >
              Warden
            </Text>
          </View>
          <Text class="text-xs text-slate-500">Desktop vault</Text>
        </View>
        <ScrollArea class="min-h-0 flex-1">
          <View class="flex flex-col gap-5">
            <View class="flex flex-col gap-1">
              <Text class="px-2 pb-2 text-xs font-medium text-slate-500">
                VAULT
              </Text>
              <For each={navItems}>
                {(item) => (
                  <Button
                    class={
                      filter() === item.id
                        ? theme() === "dark"
                          ? "w-full justify-start bg-slate-700 text-slate-100"
                          : "w-full justify-start bg-sky-50 text-sky-700"
                        : theme() === "dark"
                          ? "w-full justify-start text-slate-300"
                          : "w-full justify-start text-slate-700"
                    }
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      selectFilter(item.id);
                    }}
                  >
                    <View class="flex items-center gap-2">
                      {filterIcon(item.id)}
                      <Text>{item.label}</Text>
                    </View>
                  </Button>
                )}
              </For>
            </View>
            <View class="flex flex-col gap-1">
              <View class="px-2 pb-2 flex items-center">
                <Text class="text-xs font-medium text-slate-500">FOLDERS</Text>
                <View class="flex-1" />
                <Button
                  class={
                    theme() === "dark" ? "text-slate-300" : "text-slate-600"
                  }
                  size="icon"
                  variant="ghost"
                  aria-label="Create folder"
                  disabled={props.busy()}
                  onClick={openFolderCreator}
                >
                  <Plus size={14} />
                </Button>
              </View>
              <For each={props.snapshot().folders}>
                {(folder) => {
                  const id = `folder:${folder.id}` as const;
                  return (
                    <View class="flex items-center gap-1">
                      <Button
                        class={
                          filter() === id
                            ? theme() === "dark"
                              ? "min-w-0 flex-1 justify-start bg-slate-700 text-slate-100"
                              : "min-w-0 flex-1 justify-start bg-sky-50 text-sky-700"
                            : theme() === "dark"
                              ? "min-w-0 flex-1 justify-start text-slate-300"
                              : "min-w-0 flex-1 justify-start text-slate-700"
                        }
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          selectFilter(id);
                        }}
                      >
                        <View class="w-full min-w-0 flex items-center gap-2">
                          <Folder size={16} />
                          <Text class="min-w-0 flex-1 truncate">
                            {folder.name}
                          </Text>
                        </View>
                      </Button>
                      <Text class="text-xs text-slate-500">
                        {String(folderItemCount(folder.id))}
                      </Text>
                      <Button
                        class={
                          theme() === "dark"
                            ? "w-7 h-7 shrink-0 text-slate-400"
                            : "w-7 h-7 shrink-0 text-slate-500"
                        }
                        size="icon"
                        variant="ghost"
                        aria-label={`Manage ${folder.name}`}
                        disabled={props.busy()}
                        onClick={() => openFolderManager(folder)}
                      >
                        <MoreHorizontal size={14} />
                      </Button>
                    </View>
                  );
                }}
              </For>
            </View>
          </View>
        </ScrollArea>
        <Button
          class={
            section() === "settings"
              ? theme() === "dark"
                ? "w-full justify-start bg-slate-700 text-slate-100"
                : "w-full justify-start bg-sky-50 text-sky-700"
              : theme() === "dark"
                ? "w-full justify-start text-slate-300"
                : "w-full justify-start text-slate-700"
          }
          size="sm"
          variant="ghost"
          onClick={() => setSection("settings")}
        >
          <View class="flex items-center gap-2">
            <Settings size={16} />
            <Text>Settings</Text>
          </View>
        </Button>
        <View
          class={
            theme() === "dark"
              ? "border-t border-slate-800 pt-3 flex flex-col gap-2"
              : "border-t border-slate-200 pt-3 flex flex-col gap-2"
          }
        >
          <Text class="w-full truncate px-2 text-xs text-slate-500">
            {props.snapshot().email}
          </Text>
          <Button
            class={
              theme() === "dark"
                ? "w-full justify-start text-slate-300"
                : "w-full justify-start text-slate-700"
            }
            size="sm"
            variant="ghost"
            disabled={props.busy()}
            onClick={props.lock}
          >
            <View class="flex items-center gap-2">
              <LockKeyhole size={16} />
              <Text>Lock vault</Text>
            </View>
          </Button>
        </View>
      </View>
      <Show
        when={section() === "vault"}
        fallback={
          <SettingsScreen
            email={props.snapshot().email}
            themeSaving={props.themeSaving()}
            securityPreferences={props.securityPreferences()}
            securitySaving={props.securitySaving()}
            setSecurityPreferences={props.setSecurityPreferences}
          />
        }
      >
        <View class="w-72 shrink-0 border-r border-subtle bg-surface flex flex-col">
          <View
            class={
              theme() === "dark"
                ? "p-4 border-b border-slate-800 flex flex-col gap-3"
                : "p-4 border-b border-slate-200 flex flex-col gap-3"
            }
          >
            <View class="flex items-center gap-2">
              <View class="min-w-0 flex-1">
                <Text
                  class={
                    theme() === "dark"
                      ? "w-full truncate text-lg font-semibold text-slate-100"
                      : "w-full truncate text-lg font-semibold text-slate-900"
                  }
                >
                  {filterTitle()}
                </Text>
              </View>
              <Button
                size="icon"
                variant="outline"
                aria-label="New item"
                disabled={props.busy()}
                onClick={openNewItem}
              >
                <Plus size={15} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Sync vault"
                disabled={props.busy()}
                onClick={props.refresh}
              >
                <RefreshCw size={15} />
              </Button>
            </View>
            <Input
              ref={(element) => {
                searchInput = element;
              }}
              placeholder="Search vault"
              value={props.query()}
              onInput={(event) => props.setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  moveSelection(1);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  moveSelection(-1);
                } else if (event.key === "Escape" && props.query()) {
                  event.preventDefault();
                  props.setQuery("");
                }
              }}
            />
            <View class="flex items-center gap-2">
              <Text class="text-xs text-slate-500">{`${visibleItems().length} items`}</Text>
              <View class="flex-1" />
              <Text class="text-xs text-slate-600">⌘/Ctrl+F · ↑↓</Text>
            </View>
          </View>
          <Show when={props.snapshot().decryptFailures > 0}>
            <View
              class={
                theme() === "dark"
                  ? "px-4 py-3 border-b border-slate-800 bg-slate-900"
                  : "px-4 py-3 border-b border-slate-200 bg-slate-100"
              }
            >
              <Text class="text-xs text-slate-400">
                {`${props.snapshot().decryptFailures} ${props.snapshot().decryptFailures === 1 ? "item" : "items"} could not be decrypted.`}
              </Text>
            </View>
          </Show>
          <ScrollArea class="min-h-0 flex-1">
            <View class="p-2 flex flex-col gap-1">
              <For each={visibleItems()}>
                {(item) => (
                  <Button
                    class="h-auto justify-start gap-3 px-3 py-3"
                    variant={
                      props.selectedId() === item.id ? "secondary" : "ghost"
                    }
                    onClick={() => props.selectItem(item.id)}
                  >
                    <View
                      class={
                        theme() === "dark"
                          ? "w-8 h-8 shrink-0 rounded-md bg-slate-900 text-slate-400 flex items-center justify-center"
                          : "w-8 h-8 shrink-0 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center"
                      }
                    >
                      {itemIcon(item.kind)}
                    </View>
                    <View class="min-w-0 flex-1 flex flex-col items-start gap-1">
                      <Text
                        class={
                          theme() === "dark"
                            ? "w-full truncate text-sm font-medium text-slate-100"
                            : "w-full truncate text-sm font-medium text-slate-900"
                        }
                      >
                        {item.name}
                      </Text>
                      <Text
                        class={
                          item.favorite
                            ? "w-full truncate text-xs text-sky-400"
                            : "w-full truncate text-xs text-slate-500"
                        }
                      >
                        {item.favorite
                          ? `Favorite · ${item.subtitle || item.kind}`
                          : item.subtitle || item.kind}
                      </Text>
                    </View>
                  </Button>
                )}
              </For>
              <Show when={visibleItems().length === 0}>
                <View class="px-4 py-8 flex flex-col items-center gap-3 text-slate-500">
                  {activeFolder() && !props.query() ? (
                    <Folder size={22} />
                  ) : (
                    <SearchX size={22} />
                  )}
                  <Text class="text-sm text-slate-400">
                    {props.query()
                      ? "No matching items"
                      : activeFolder()
                        ? "This folder is empty"
                        : "No items here"}
                  </Text>
                  <Text class="text-xs text-slate-500">
                    {props.query()
                      ? "Try another search or vault category."
                      : activeFolder()
                        ? "Create an item and assign it to this folder."
                        : "Create an item to start filling your vault."}
                  </Text>
                  <Show when={!props.query()}>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={props.busy()}
                      onClick={openNewItem}
                    >
                      <View class="flex items-center gap-2">
                        <Plus size={14} />
                        <Text>New item</Text>
                      </View>
                    </Button>
                  </Show>
                </View>
              </Show>
            </View>
          </ScrollArea>
        </View>
        <Show
          when={!editor()}
          fallback={
            <ItemEditor
              item={editor() === "edit" ? editableItem() : undefined}
              initialFolderId={
                editor() === "new" ? activeFolder()?.id : undefined
              }
              folders={props.snapshot().folders}
              generatePassword={props.generatePassword}
              busy={props.busy()}
              onCancel={() => {
                setEditableItem(undefined);
                setEditor(undefined);
              }}
              onSave={async (draft) => {
                const selected = editableItem();
                const saved =
                  editor() === "edit" && selected
                    ? await props.updateItem(selected.id, draft)
                    : await props.createItem(draft);
                if (saved) {
                  setEditableItem(undefined);
                  setEditor(undefined);
                }
              }}
            />
          }
        >
          <View class="min-w-0 flex-1 bg-canvas flex flex-col">
            <View
              class={
                theme() === "dark"
                  ? "h-16 shrink-0 border-b border-slate-800 px-6 flex items-center"
                  : "h-16 shrink-0 border-b border-slate-200 bg-white px-6 flex items-center"
              }
            >
              <View class="flex items-center gap-2 text-slate-500">
                <Eye size={16} />
                <Text class="text-sm">Item details</Text>
              </View>
              <View class="flex-1" />
              <Show when={props.selectionLoading()}>
                <View class="flex items-center gap-2 text-slate-500">
                  <Spinner class="w-5 h-5" />
                  <Text class="text-xs">Loading item…</Text>
                </View>
              </Show>
              <Show when={props.selected()?.editable}>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={props.busy()}
                  aria-label={
                    props.selected()?.favorite
                      ? "Remove from favorites"
                      : "Add to favorites"
                  }
                  onClick={() => {
                    const selected = props.selected();
                    if (selected)
                      void props.setFavorite(selected.id, !selected.favorite);
                  }}
                >
                  <Star
                    class={
                      props.selected()?.favorite
                        ? "text-sky-400"
                        : "text-slate-500"
                    }
                    size={16}
                  />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={props.busy()}
                  onClick={async () => {
                    const selected = props.selected();
                    if (!selected) return;
                    const editable = await props.loadEditableItem(selected.id);
                    if (editable) {
                      setEditableItem(editable);
                      setEditor("edit");
                    }
                  }}
                >
                  <View class="flex items-center gap-2">
                    <Pencil size={14} />
                    <Text>Edit</Text>
                  </View>
                </Button>
              </Show>
            </View>
            <ScrollArea class="min-h-0 flex-1">
              <View class="p-8">
                <Show
                  when={props.selected()}
                  fallback={
                    <Show
                      when={props.selectionLoading()}
                      fallback={
                        <View class="w-full h-full flex items-center justify-center">
                          <View
                            class={
                              theme() === "dark"
                                ? "w-full max-w-[360px] rounded-xl border border-slate-800 bg-slate-900 p-6 flex flex-col items-center gap-3"
                                : "w-full max-w-[360px] rounded-xl border border-slate-200 bg-white p-6 flex flex-col items-center gap-3"
                            }
                          >
                            <View class="w-12 h-12 rounded-lg bg-sky-950 text-sky-400 flex items-center justify-center">
                              <ShieldCheck size={24} />
                            </View>
                            <Text
                              class={
                                theme() === "dark"
                                  ? "text-base font-semibold text-slate-200"
                                  : "text-base font-semibold text-slate-900"
                              }
                            >
                              {visibleItems().length === 0
                                ? "Nothing to show"
                                : "Select an item"}
                            </Text>
                            <Text class="w-full whitespace-normal text-center text-sm text-slate-500">
                              {visibleItems().length === 0
                                ? "Create an item or choose another vault view."
                                : "Choose an item to inspect its encrypted fields."}
                            </Text>
                          </View>
                        </View>
                      }
                    >
                      <DetailSkeleton theme={theme()} />
                    </Show>
                  }
                >
                  {(details) => (
                    <View class="w-full max-w-[720px] flex flex-col gap-6">
                      <View class="flex flex-col gap-1">
                        <Text
                          class={
                            theme() === "dark"
                              ? "min-w-0 truncate text-2xl font-semibold text-slate-100"
                              : "min-w-0 truncate text-2xl font-semibold text-slate-900"
                          }
                        >
                          {details().name}
                        </Text>
                        <Text class="text-sm text-slate-500">
                          {itemKindLabel(details().kind)}
                        </Text>
                        <Show when={details().folderId}>
                          {(folderId) => (
                            <View class="flex items-center gap-2 text-slate-500">
                              <Folder size={14} />
                              <Text class="min-w-0 truncate text-xs text-slate-500">
                                {props
                                  .snapshot()
                                  .folders.find(
                                    (folder) => folder.id === folderId(),
                                  )?.name ?? "Unknown folder"}
                              </Text>
                            </View>
                          )}
                        </Show>
                      </View>
                      <Show when={details().username}>
                        <View
                          class={
                            theme() === "dark"
                              ? "rounded-lg border border-slate-800 p-4 flex items-center gap-4"
                              : "rounded-lg border border-slate-200 bg-white p-4 flex items-center gap-4"
                          }
                        >
                          <View class="min-w-0 flex-1 flex flex-col gap-1">
                            <Text class="text-xs text-slate-500">Username</Text>
                            <Text
                              class={
                                theme() === "dark"
                                  ? "min-w-0 truncate text-sm text-slate-100"
                                  : "min-w-0 truncate text-sm text-slate-900"
                              }
                            >
                              {details().username}
                            </Text>
                          </View>
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label="Copy username"
                            disabled={props.busy()}
                            onClick={() => props.copy("username")}
                          >
                            <Copy size={16} />
                          </Button>
                        </View>
                      </Show>
                      <Show when={details().hasPassword}>
                        <View
                          class={
                            theme() === "dark"
                              ? "rounded-lg border border-slate-800 p-4 flex items-center gap-4"
                              : "rounded-lg border border-slate-200 bg-white p-4 flex items-center gap-4"
                          }
                        >
                          <View class="min-w-0 flex-1 flex flex-col gap-1">
                            <Text class="text-xs text-slate-500">Password</Text>
                            <Text
                              class={
                                theme() === "dark"
                                  ? "w-full truncate text-sm text-slate-300"
                                  : "w-full truncate text-sm text-slate-700"
                              }
                            >
                              {revealedPassword() ?? "••••••••••••"}
                            </Text>
                          </View>
                          <View class="shrink-0 flex items-center gap-2">
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label={
                                revealedPassword() === undefined
                                  ? "Show password"
                                  : "Hide password"
                              }
                              aria-pressed={revealedPassword() !== undefined}
                              disabled={props.busy() || passwordRevealing()}
                              onClick={() => void togglePasswordVisibility()}
                            >
                              {revealedPassword() === undefined ? (
                                <Eye size={16} />
                              ) : (
                                <EyeOff size={16} />
                              )}
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label="Copy password"
                              disabled={props.busy()}
                              onClick={() => props.copy("password")}
                            >
                              <Copy size={16} />
                            </Button>
                          </View>
                        </View>
                      </Show>
                      <Show when={details().hasTotp}>
                        <View
                          class={
                            theme() === "dark"
                              ? "rounded-lg border border-slate-800 p-4 flex flex-col gap-3"
                              : "rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-3"
                          }
                        >
                          <View class="flex items-center gap-4">
                            <View class="min-w-0 flex-1 flex flex-col gap-1">
                              <View class="flex items-center gap-2 text-slate-500">
                                <Clock3 size={13} />
                                <Text class="min-w-0 flex-1 truncate text-xs text-slate-500">
                                  Authenticator code
                                </Text>
                                <Show when={props.totp()}>
                                  <Text class="shrink-0 text-xs text-slate-500">
                                    {`${props.totpSecondsRemaining()}s`}
                                  </Text>
                                </Show>
                              </View>
                              <Text
                                class={
                                  props.totpError()
                                    ? "text-sm text-red-500"
                                    : theme() === "dark"
                                      ? "text-lg font-mono font-semibold text-slate-100"
                                      : "text-lg font-mono font-semibold text-slate-900"
                                }
                                aria-label={
                                  props.totp()
                                    ? `Authenticator code ${props.totp()?.code}`
                                    : undefined
                                }
                              >
                                {props.totp()
                                  ? formatAuthenticatorCode(
                                      props.totp()?.code ?? "",
                                    )
                                  : props.totpError() || "Generating…"}
                              </Text>
                            </View>
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label="Copy authenticator code"
                              disabled={
                                props.busy() ||
                                props.totpLoading() ||
                                !props.totp()
                              }
                              onClick={() => props.copy("totp")}
                            >
                              <Copy size={16} />
                            </Button>
                          </View>
                          <Show when={props.totp()}>
                            <View
                              class={
                                theme() === "dark"
                                  ? "h-1 rounded-full bg-slate-800 overflow-hidden"
                                  : "h-1 rounded-full bg-slate-200 overflow-hidden"
                              }
                              role="progressbar"
                              aria-label="Authenticator code lifetime"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.round(totpProgress())}
                            >
                              <View
                                class="h-full rounded-full bg-sky-500"
                                style={{ width: `${totpProgress()}%` }}
                              />
                            </View>
                          </Show>
                        </View>
                      </Show>
                      <For each={details().uris}>
                        {(uri) => (
                          <View
                            class={
                              theme() === "dark"
                                ? "rounded-lg border border-slate-800 p-4 flex items-center gap-4"
                                : "rounded-lg border border-slate-200 bg-white p-4 flex items-center gap-4"
                            }
                          >
                            <View class="min-w-0 flex-1 flex flex-col gap-1">
                              <Text class="text-xs text-slate-500">
                                Website
                              </Text>
                              <Text
                                class={
                                  theme() === "dark"
                                    ? "w-full truncate text-sm text-slate-300"
                                    : "w-full truncate text-sm text-slate-700"
                                }
                              >
                                {uri}
                              </Text>
                            </View>
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label={`Open ${uri}`}
                              onClick={() => props.openWebsite(uri)}
                            >
                              <ExternalLink size={16} />
                            </Button>
                          </View>
                        )}
                      </For>
                      <Show when={details().notes}>
                        <View
                          class={
                            theme() === "dark"
                              ? "rounded-lg border border-slate-800 p-4 flex flex-col gap-1"
                              : "rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-1"
                          }
                        >
                          <Text class="text-xs text-slate-500">Notes</Text>
                          <Text
                            class={
                              theme() === "dark"
                                ? "w-full whitespace-normal text-sm text-slate-300"
                                : "w-full whitespace-normal text-sm text-slate-700"
                            }
                          >
                            {details().notes}
                          </Text>
                        </View>
                      </Show>
                      <Show when={details().kind === "card"}>
                        <View
                          class={
                            theme() === "dark"
                              ? "rounded-lg border border-slate-800 p-4 flex flex-col gap-2"
                              : "rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-2"
                          }
                        >
                          <Text class="text-xs text-slate-500">Card</Text>
                          <Text
                            class={
                              theme() === "dark"
                                ? "text-sm text-slate-100"
                                : "text-sm text-slate-900"
                            }
                          >
                            {details().cardholderName || "No cardholder"}
                          </Text>
                          <Text
                            class={
                              theme() === "dark"
                                ? "text-sm text-slate-300"
                                : "text-sm text-slate-700"
                            }
                          >
                            {details().cardBrand || "Card"} · ••••{" "}
                            {details().cardNumber?.slice(-4) || "—"}
                          </Text>
                          <Text class="text-xs text-slate-500">
                            Expires {details().cardExpMonth || "—"}/
                            {details().cardExpYear || "—"}
                          </Text>
                          <View class="pt-2 flex flex-wrap gap-2">
                            <Show when={details().hasCardNumber}>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={props.busy()}
                                onClick={() => props.copy("cardNumber")}
                              >
                                <View class="flex items-center gap-2">
                                  <Copy size={14} />
                                  <Text>Copy number</Text>
                                </View>
                              </Button>
                            </Show>
                            <Show when={details().hasCardCode}>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={props.busy()}
                                onClick={() => props.copy("cardCode")}
                              >
                                <View class="flex items-center gap-2">
                                  <Copy size={14} />
                                  <Text>Copy code</Text>
                                </View>
                              </Button>
                            </Show>
                          </View>
                        </View>
                      </Show>
                      <Show when={details().editable}>
                        <Show
                          when={confirmDelete()}
                          fallback={
                            <Button
                              variant="outline"
                              disabled={props.busy()}
                              onClick={() => setConfirmDelete(true)}
                            >
                              <View class="flex items-center gap-2">
                                <Trash2 size={15} />
                                <Text>Move to trash</Text>
                              </View>
                            </Button>
                          }
                        >
                          <View
                            class={
                              theme() === "dark"
                                ? "rounded-lg border border-red-900 bg-slate-900 p-4 flex flex-col gap-3"
                                : "rounded-lg border border-red-200 bg-red-50 p-4 flex flex-col gap-3"
                            }
                          >
                            <Text class="text-sm text-red-500">
                              Move this item to trash?
                            </Text>
                            <View class="flex gap-2">
                              <Button
                                variant="outline"
                                disabled={props.busy()}
                                onClick={() => setConfirmDelete(false)}
                              >
                                Cancel
                              </Button>
                              <Button
                                variant="destructive"
                                disabled={props.busy()}
                                onClick={async () => {
                                  if (await props.deleteItem(details().id))
                                    setConfirmDelete(false);
                                }}
                              >
                                Confirm delete
                              </Button>
                            </View>
                          </View>
                        </Show>
                      </Show>
                    </View>
                  )}
                </Show>
              </View>
            </ScrollArea>
          </View>
        </Show>
      </Show>
      <Modal
        open={folderDialog()}
        onOpenChange={(open) => {
          setFolderDialog(open);
          if (!open) setFolderName("");
        }}
        aria-label="Create folder"
        contentClass={
          theme() === "dark"
            ? "w-96 rounded-xl border border-slate-700 bg-slate-900 p-5"
            : "w-96 rounded-xl border border-slate-200 bg-white p-5"
        }
      >
        <View class="flex flex-col gap-4">
          <Text
            class={
              theme() === "dark"
                ? "text-lg font-semibold text-slate-100"
                : "text-lg font-semibold text-slate-900"
            }
          >
            New folder
          </Text>
          <Text class="w-full whitespace-normal text-sm text-slate-400">
            Organize related vault items without changing their encryption or
            sharing settings.
          </Text>
          <Input
            ref={(element) => {
              newFolderInput = element;
            }}
            aria-label="Folder name"
            placeholder="Folder name"
            value={folderName()}
            onInput={(event) => setFolderName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void submitFolderCreate();
            }}
          />
          <Show when={folderName() && newFolderError()}>
            <Text class="w-full whitespace-normal text-xs text-red-500">
              {newFolderError()}
            </Text>
          </Show>
          <View class="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFolderDialog(false)}>
              Cancel
            </Button>
            <Button
              disabled={props.busy() || !newFolderValidation().success}
              onClick={submitFolderCreate}
            >
              Create folder
            </Button>
          </View>
        </View>
      </Modal>
      <Modal
        open={Boolean(managedFolder())}
        onOpenChange={(open) => {
          if (!open) setManagedFolder(undefined);
        }}
        aria-label="Manage folder"
        contentClass={
          theme() === "dark"
            ? "w-96 rounded-xl border border-slate-700 bg-slate-900 p-5"
            : "w-96 rounded-xl border border-slate-200 bg-white p-5"
        }
      >
        <View class="flex flex-col gap-4">
          <Text
            class={
              theme() === "dark"
                ? "text-lg font-semibold text-slate-100"
                : "text-lg font-semibold text-slate-900"
            }
          >
            Manage folder
          </Text>
          <View
            class={
              theme() === "dark"
                ? "rounded-lg border border-slate-700 bg-slate-950 p-3 flex items-center gap-3"
                : "rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center gap-3"
            }
          >
            <View
              class={
                theme() === "dark"
                  ? "w-9 h-9 shrink-0 rounded-lg bg-slate-800 text-sky-400 flex items-center justify-center"
                  : "w-9 h-9 shrink-0 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center"
              }
            >
              <Folder size={18} />
            </View>
            <View class="min-w-0 flex-1 flex flex-col gap-1">
              <Text
                class={
                  theme() === "dark"
                    ? "w-full truncate text-sm font-medium text-slate-100"
                    : "w-full truncate text-sm font-medium text-slate-900"
                }
              >
                {managedFolder()?.name ?? "Folder"}
              </Text>
              <Text class="text-xs text-slate-500">
                {String(managedFolderItemCount())}{" "}
                {managedFolderItemCount() === 1 ? "item" : "items"}
              </Text>
            </View>
          </View>
          <Input
            ref={(element) => {
              managedFolderInput = element;
            }}
            aria-label="Folder name"
            value={managedFolderName()}
            onInput={(event) => setManagedFolderName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void submitFolderRename();
            }}
          />
          <Show when={managedFolderName() && managedFolderError()}>
            <Text class="w-full whitespace-normal text-xs text-red-500">
              {managedFolderError()}
            </Text>
          </Show>
          <Show
            when={confirmFolderDelete()}
            fallback={
              <View class="flex items-center gap-2">
                <Button
                  variant="destructive"
                  disabled={props.busy()}
                  onClick={() => setConfirmFolderDelete(true)}
                >
                  Delete
                </Button>
                <View class="flex-1" />
                <Button
                  variant="outline"
                  onClick={() => setManagedFolder(undefined)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={props.busy() || !canRenameFolder()}
                  onClick={submitFolderRename}
                >
                  Save
                </Button>
              </View>
            }
          >
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-red-900 bg-slate-950 p-4 flex flex-col gap-3"
                  : "rounded-lg border border-red-200 bg-red-50 p-4 flex flex-col gap-3"
              }
            >
              <Text class="w-full whitespace-normal text-sm text-red-500">
                Delete this folder? Its vault items will remain and move to no
                folder.
              </Text>
              <View class="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setConfirmFolderDelete(false)}
                >
                  Keep folder
                </Button>
                <Button
                  variant="destructive"
                  disabled={props.busy()}
                  onClick={async () => {
                    const folder = managedFolder();
                    if (folder && (await props.deleteFolder(folder.id))) {
                      if (filter() === `folder:${folder.id}`) setFilter("all");
                      setManagedFolder(undefined);
                    }
                  }}
                >
                  Delete folder
                </Button>
              </View>
            </View>
          </Show>
        </View>
      </Modal>
      <NotificationRegion
        notifications={notifications}
        placement="bottom-end"
      />
    </View>
  );
}
