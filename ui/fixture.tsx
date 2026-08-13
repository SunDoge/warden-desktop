import "@wabou/core";
import "virtual:wabou-stylesheet";

import { PasswordInput, Text, View } from "@wabou/primitives";
import { mount } from "@wabou/core";
import { createSignal } from "solid-js";
import { ItemEditor } from "./item-editor";
import { LoginScreen } from "./login-screen";
import type {
  ItemDetails,
  SecurityPreferences,
  TotpCode,
  VaultItem,
  VaultSnapshot,
} from "./model";
import { BusyOverlay, Entrance } from "./motion";
import { type WardenTheme, WardenThemeProvider } from "./theme";
import { TwoFactorScreen } from "./two-factor-screen";
import { VaultScreen } from "./vault-screen";

const items: VaultItem[] = [
  {
    id: "github",
    name: "GitHub",
    subtitle: "octocat@example.test",
    kind: "login",
    favorite: true,
    hasUsername: true,
    hasPassword: true,
    hasTotp: true,
    folderId: "work",
  },
  {
    id: "bank",
    name: "Example Community Bank",
    subtitle: "checking •••• 4821",
    kind: "card",
    favorite: false,
    hasUsername: false,
    hasPassword: false,
    hasTotp: false,
    folderId: "finance",
  },
  {
    id: "note",
    name: "Emergency kit",
    subtitle: "Secure note",
    kind: "note",
    favorite: false,
    hasUsername: false,
    hasPassword: false,
    hasTotp: false,
  },
  ...Array.from(
    { length: 12 },
    (_, index): VaultItem => ({
      id: `fixture-${index}`,
      name: `Fixture login ${index + 1}`,
      subtitle: `person${index + 1}@example.test`,
      kind: "login",
      favorite: false,
      hasUsername: true,
      hasPassword: true,
      hasTotp: index % 3 === 0,
    }),
  ),
];
const fallbackItem = items[0];
if (!fallbackItem) throw new Error("The vault fixture requires an item.");

const snapshot: VaultSnapshot = {
  email: "fixture@example.test",
  items,
  folders: [
    { id: "finance", name: "Finance" },
    { id: "work", name: "Work" },
    { id: "archive", name: "Personal recovery archive" },
  ],
  decryptFailures: 1,
};

const fixtureTotp: TotpCode = {
  code: "123456",
  period: 30,
  expiresAt: 2_000_000_000,
};

function detailsFor(id: string, includeSecrets = false): ItemDetails {
  const item = items.find((candidate) => candidate.id === id) ?? fallbackItem;
  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    username: item.hasUsername ? item.subtitle : undefined,
    uris: item.kind === "login" ? [`https://${item.id}.example.test`] : [],
    favorite: item.favorite,
    hasPassword: item.hasPassword,
    hasTotp: item.hasTotp,
    hasCardNumber: item.kind === "card",
    hasCardCode: item.kind === "card",
    notes:
      item.kind === "note"
        ? "A synthetic secure note used by the UI fixture. It is intentionally long enough to verify that private notes wrap inside narrow detail panes without colliding with actions or escaping the scroll area."
        : undefined,
    password:
      includeSecrets && item.hasPassword ? "synthetic-password" : undefined,
    totp: includeSecrets && item.hasTotp ? "JBSWY3DPEHPK3PXP" : undefined,
    cardholderName: item.kind === "card" ? "Fixture User" : undefined,
    cardBrand: item.kind === "card" ? "Visa" : undefined,
    cardNumber:
      item.kind === "card"
        ? includeSecrets
          ? "4111111111114821"
          : "4821"
        : undefined,
    cardExpMonth: item.kind === "card" ? "12" : undefined,
    cardExpYear: item.kind === "card" ? "2030" : undefined,
    cardCode: item.kind === "card" && includeSecrets ? "123" : undefined,
    editable: true,
    folderId: item.folderId,
  };
}

function VaultFixture(props: {
  selectionLoading?: boolean;
  error?: string;
  email?: string;
  themeSaving?: boolean;
  busy?: boolean;
}) {
  const [fixtureSnapshot, setFixtureSnapshot] = createSignal<VaultSnapshot>(
    props.email ? { ...snapshot, email: props.email } : snapshot,
  );
  const [selected, setSelected] = createSignal<ItemDetails | undefined>(
    detailsFor(fallbackItem.id),
  );
  const [query, setQuery] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [securityPreferences, setSecurityPreferences] =
    createSignal<SecurityPreferences>({
      autoLockSeconds: 300,
      clipboardClearSeconds: 30,
    });

  return (
    <VaultScreen
      snapshot={fixtureSnapshot}
      selected={() => (props.selectionLoading ? undefined : selected())}
      selectedId={() => selected()?.id}
      selectionLoading={() => props.selectionLoading ?? false}
      totp={() => (selected()?.hasTotp ? fixtureTotp : undefined)}
      totpError={() => ""}
      totpLoading={() => false}
      totpSecondsRemaining={() => 18}
      query={query}
      busy={() => props.busy ?? false}
      error={() => props.error ?? ""}
      notice={notice}
      setQuery={setQuery}
      refresh={() => setNotice("Fixture vault synchronized.")}
      lock={() => setNotice("Fixture lock requested.")}
      selectItem={(id) => setSelected(id ? detailsFor(id) : undefined)}
      copy={(field) => setNotice(`Fixture ${field} copy requested.`)}
      loadEditableItem={async (id) => detailsFor(id, true)}
      generatePassword={async () => "Fixture-Password-42!"}
      createFolder={async (name) => {
        const id = `fixture-folder-${name.toLowerCase().replaceAll(" ", "-")}`;
        setFixtureSnapshot((current) => ({
          ...current,
          folders: [...current.folders, { id, name }].sort((left, right) =>
            left.name.localeCompare(right.name),
          ),
        }));
        setNotice("Fixture folder created.");
        return true;
      }}
      renameFolder={async (id, name) => {
        setFixtureSnapshot((current) => ({
          ...current,
          folders: current.folders
            .map((folder) => (folder.id === id ? { ...folder, name } : folder))
            .sort((left, right) => left.name.localeCompare(right.name)),
        }));
        setNotice("Fixture folder renamed.");
        return true;
      }}
      deleteFolder={async (id) => {
        setFixtureSnapshot((current) => ({
          ...current,
          folders: current.folders.filter((folder) => folder.id !== id),
          items: current.items.map((item) =>
            item.folderId === id ? { ...item, folderId: undefined } : item,
          ),
        }));
        setSelected((current) =>
          current?.folderId === id
            ? { ...current, folderId: undefined }
            : current,
        );
        setNotice("Fixture folder deleted; its items were ungrouped.");
        return true;
      }}
      createItem={async () => {
        setNotice("Fixture create requested.");
        return true;
      }}
      updateItem={async () => {
        setNotice("Fixture update requested.");
        return true;
      }}
      setFavorite={async (id, favorite) => {
        setFixtureSnapshot((current) => ({
          ...current,
          items: current.items.map((item) =>
            item.id === id ? { ...item, favorite } : item,
          ),
        }));
        setSelected((current) =>
          current?.id === id ? { ...current, favorite } : current,
        );
        setNotice(
          favorite ? "Fixture favorite added." : "Fixture favorite removed.",
        );
        return true;
      }}
      deleteItem={async (id) => {
        setFixtureSnapshot((current) => ({
          ...current,
          items: current.items.filter((item) => item.id !== id),
        }));
        setSelected(undefined);
        setNotice("Fixture delete requested.");
        return true;
      }}
      openWebsite={(uri) => setNotice(`Fixture opened ${uri}`)}
      securityPreferences={securityPreferences}
      themeSaving={() => props.themeSaving ?? false}
      securitySaving={() => false}
      setSecurityPreferences={(preferences) => {
        setSecurityPreferences(preferences);
        setNotice("Fixture security preferences updated.");
      }}
    />
  );
}

function TwoFactorFixture() {
  const [provider, setProvider] = createSignal("authenticator");
  const [code, setCode] = createSignal("");
  const [notice, setNotice] = createSignal("");
  return (
    <TwoFactorScreen
      providers={[
        {
          id: "authenticator",
          label: "Authenticator app",
          supported: true,
        },
        {
          id: "email",
          label: "Email",
          hint: "f••••••@example.test",
          supported: true,
        },
        { id: "duo", label: "Duo", supported: false },
      ]}
      provider={provider()}
      code={code()}
      busy={false}
      error=""
      notice={notice()}
      setProvider={setProvider}
      setCode={setCode}
      verify={() => setNotice("Fixture verification requested.")}
      sendEmail={() => setNotice("Fixture email code sent.")}
      cancel={() => setNotice("Fixture cancellation requested.")}
    />
  );
}

function MotionFixture() {
  return (
    <View class="h-full w-full bg-slate-950">
      <Entrance class="h-full w-full flex items-center justify-center">
        <View class="rounded-xl border border-slate-800 bg-slate-900 p-6">
          <Text class="text-lg font-semibold text-slate-100">
            Animation fixture
          </Text>
        </View>
      </Entrance>
      <BusyOverlay message="Unlocking and decrypting your vault…" />
    </View>
  );
}

function PasswordFixture() {
  return (
    <View class="h-full w-full bg-slate-950 flex items-center justify-center p-8">
      <View class="w-96 flex flex-col gap-2">
        <Text class="text-xs font-medium text-slate-400">Master password</Text>
        <View class="h-10 rounded-md border border-slate-700 bg-slate-950 px-3 items-center">
          <PasswordInput
            secret="fixture-password"
            aria-label="Master password"
            class="w-full text-base text-slate-100"
            placeholder="Master password"
          />
        </View>
      </View>
    </View>
  );
}

function CardEditorFixture(props: { theme: WardenTheme }) {
  const [theme, setTheme] = createSignal<WardenTheme>(props.theme);
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <View
        class={
          theme() === "dark"
            ? "h-full w-full bg-slate-950 text-slate-100"
            : "h-full w-full bg-slate-50 text-slate-900"
        }
      >
        <ItemEditor
          item={detailsFor("bank", true)}
          folders={snapshot.folders}
          busy={false}
          generatePassword={async () => "Fixture-Password-42!"}
          onSave={() => undefined}
          onCancel={() => undefined}
        />
      </View>
    </WardenThemeProvider>
  );
}

function GeneratorLoadingFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  const [busy, setBusy] = createSignal(false);
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <View class="h-full w-full bg-slate-950 text-slate-100">
        <ItemEditor
          item={detailsFor("github", true)}
          folders={snapshot.folders}
          busy={busy()}
          generatePassword={() => {
            setBusy(true);
            return new Promise<string | undefined>(() => undefined);
          }}
          onSave={() => undefined}
          onCancel={() => undefined}
        />
      </View>
    </WardenThemeProvider>
  );
}

function LoginFixture(props: {
  error?: string;
  busy?: boolean;
  themeSaving?: boolean;
}) {
  const [region, setRegion] = createSignal<"us" | "eu" | "self-hosted">("us");
  const [serverUrl, setServerUrl] = createSignal("");
  const [email, setEmail] = createSignal("person@example.test");
  return (
    <LoginScreen
      region={region()}
      serverUrl={serverUrl()}
      email={email()}
      busy={props.busy ?? false}
      themeSaving={props.themeSaving ?? false}
      error={props.error ?? ""}
      setRegion={setRegion}
      setServerUrl={setServerUrl}
      setEmail={setEmail}
      login={() => setEmail("submitted@example.test")}
    />
  );
}

function LightVaultFixture(props: { selectionLoading?: boolean } = {}) {
  const [theme, setTheme] = createSignal<WardenTheme>("light");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture selectionLoading={props.selectionLoading} />
    </WardenThemeProvider>
  );
}

function LightVaultErrorFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("light");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture error="The vault could not be synchronized. Check your connection and try again." />
    </WardenThemeProvider>
  );
}

function DarkVaultFixture(props: { selectionLoading?: boolean }) {
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture selectionLoading={props.selectionLoading} />
    </WardenThemeProvider>
  );
}

function DarkVaultErrorFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture error="The vault could not be synchronized. Check your connection and try again." />
    </WardenThemeProvider>
  );
}

function SettingsSavingFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture
        themeSaving
        email="a.very.long.disposable.account.name@example.test"
      />
    </WardenThemeProvider>
  );
}

function BusyVaultFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <VaultFixture busy />
    </WardenThemeProvider>
  );
}

function LightLoginFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("light");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <LoginFixture />
    </WardenThemeProvider>
  );
}

function LightTwoFactorFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("light");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <TwoFactorFixture />
    </WardenThemeProvider>
  );
}

function LightLoginErrorFixture() {
  const [theme, setTheme] = createSignal<WardenTheme>("light");
  return (
    <WardenThemeProvider theme={theme()} setTheme={setTheme}>
      <LoginFixture error="The email or master password is incorrect." />
    </WardenThemeProvider>
  );
}

mount(() => {
  if (__wabou_window_id === 2) return <TwoFactorFixture />;
  if (__wabou_window_id === 3) return <MotionFixture />;
  if (__wabou_window_id === 4) return <PasswordFixture />;
  if (__wabou_window_id === 5) return <LoginFixture />;
  if (__wabou_window_id === 6) return <LightVaultFixture />;
  if (__wabou_window_id === 7) return <LightLoginFixture />;
  if (__wabou_window_id === 8) return <DarkVaultFixture selectionLoading />;
  if (__wabou_window_id === 9) return <LightTwoFactorFixture />;
  if (__wabou_window_id === 10) return <LightLoginErrorFixture />;
  if (__wabou_window_id === 11) return <DarkVaultErrorFixture />;
  if (__wabou_window_id === 12) return <LightVaultErrorFixture />;
  if (__wabou_window_id === 13) return <LightVaultFixture selectionLoading />;
  if (__wabou_window_id === 14) return <CardEditorFixture theme="dark" />;
  if (__wabou_window_id === 15) return <CardEditorFixture theme="light" />;
  if (__wabou_window_id === 16) return <GeneratorLoadingFixture />;
  if (__wabou_window_id === 17) return <SettingsSavingFixture />;
  if (__wabou_window_id === 18) return <LoginFixture busy />;
  if (__wabou_window_id === 19) return <LoginFixture themeSaving />;
  if (__wabou_window_id === 20) return <BusyVaultFixture />;
  return <DarkVaultFixture />;
});
