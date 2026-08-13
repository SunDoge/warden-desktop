import "@wabou/core";
import "virtual:wabou-stylesheet";

import { View } from "@wabou/primitives";
import { mount, useHost } from "@wabou/core";
import {
  createEffect,
  createResource,
  createSignal,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { createDelayedVisibility } from "./delayed-visibility";
import { createExclusiveOperationRunner } from "./exclusive-operation";
import {
  createPreferencesClient,
  createVaultClient,
} from "./generated/host-bindings";
import { LoginScreen, type Region } from "./login-screen";
import type {
  ItemDraft,
  LoginOutcome,
  LoginPreferences,
  PasswordGeneratorOptions,
  SecurityPreferences,
  TotpCode,
  TwoFactorOption,
  VaultSnapshot,
} from "./model";
import {
  booleanSchema,
  clipboardCopyNotice,
  formatSecurityDuration,
  itemDetailsSchema,
  loginOutcomeSchema,
  mutationOutcomeSchema,
  preferredSelection,
  remainingTotpSeconds,
  stringSchema,
  totpCodeSchema,
  validateNative,
  validateLoginPreferences,
  vaultSnapshotSchema,
} from "./model";
import { BusyOverlay, Entrance } from "./motion";
import { type WardenTheme, WardenThemeProvider } from "./theme";
import { TwoFactorScreen } from "./two-factor-screen";
import { VaultScreen } from "./vault-screen";

function App() {
  const host = useHost();
  const preferenceClient = createPreferencesClient(host);
  const vaultClient = createVaultClient(host);
  const [region, setRegion] = createSignal<Region>("us");
  const [serverUrl, setServerUrl] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [snapshot, setSnapshot] = createSignal<VaultSnapshot>();
  const [twoFactor, setTwoFactor] = createSignal<TwoFactorOption[]>();
  const [twoFactorProvider, setTwoFactorProvider] = createSignal("");
  const [twoFactorCode, setTwoFactorCode] = createSignal("");
  const [selectedId, setSelectedId] = createSignal<string>();
  const [query, setQuery] = createSignal("");
  const [operationBusy, setOperationBusy] = createSignal(false);
  const [busyMessage, setBusyMessage] = createSignal("Working…");
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [clock, setClock] = createSignal(Date.now());
  const [theme, setTheme] = createSignal<WardenTheme>("dark");
  const [themeSaving, setThemeSaving] = createSignal(false);
  const [securityPreferences, setSecurityPreferences] =
    createSignal<SecurityPreferences>({
      autoLockSeconds: 300,
      clipboardClearSeconds: 30,
    });
  const [securitySaving, setSecuritySaving] = createSignal(false);

  const [savedPreferences] = createResource(async () => {
    try {
      return {
        ok: true as const,
        value: await preferenceClient.loadLogin(),
      };
    } catch (cause) {
      return {
        ok: false as const,
        error:
          cause instanceof Error
            ? cause.message
            : "Could not load saved preferences.",
      };
    }
  });
  const [savedTheme] = createResource(async () => {
    try {
      return await preferenceClient.loadTheme();
    } catch {
      return null;
    }
  });
  const [savedSecurity] = createResource(async () => {
    try {
      return await preferenceClient.loadSecurity();
    } catch {
      return undefined;
    }
  });
  const [selection, { refetch: refetchSelection }] = createResource(
    selectedId,
    async (id) => {
      setError("");
      setNotice("");
      try {
        return {
          ok: true as const,
          id,
          value: validateNative(
            itemDetailsSchema,
            await vaultClient.details(id),
          ),
        };
      } catch (cause) {
        return {
          ok: false as const,
          id,
          error:
            cause instanceof Error ? cause.message : "Unknown vault error.",
        };
      }
    },
  );
  const totpItemId = () => {
    const result = selection();
    return result?.ok && result.id === selectedId() && result.value.hasTotp
      ? result.id
      : undefined;
  };
  const [totpResult, { refetch: refetchTotp }] = createResource(
    totpItemId,
    async (id) => {
      try {
        return {
          ok: true as const,
          id,
          value: validateNative(totpCodeSchema, await vaultClient.totp(id)),
        };
      } catch (cause) {
        return {
          ok: false as const,
          id,
          error:
            cause instanceof Error
              ? cause.message
              : "Could not generate the authenticator code.",
        };
      }
    },
  );
  const selected = () => {
    const result = selection();
    return result?.ok && result.id === selectedId() ? result.value : undefined;
  };
  const totpCode = (): TotpCode | undefined => {
    const result = totpResult();
    return result?.ok && result.id === selectedId() ? result.value : undefined;
  };
  const totpError = () => {
    const result = totpResult();
    return result && !result.ok && result.id === selectedId()
      ? result.error
      : "";
  };
  const totpSecondsRemaining = () => {
    const value = totpCode();
    if (!value) return 0;
    return remainingTotpSeconds(value, clock());
  };
  const busy = () => operationBusy();
  const busyOverlayVisible = createDelayedVisibility(busy);
  const runExclusive = createExclusiveOperationRunner(setOperationBusy);

  createEffect(() => {
    const result = savedPreferences();
    if (!result) return;
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const saved = result.value;
    if (!saved) return;
    setRegion(saved.region);
    setServerUrl(saved.serverUrl ?? "");
    setEmail(saved.email);
  });

  createEffect(() => {
    const result = selection();
    if (result && !result.ok && result.id === selectedId()) {
      setError(result.error);
    }
  });

  createEffect(() => {
    const value = totpCode();
    if (value && clock() >= value.expiresAt * 1_000 && !totpResult.loading) {
      void refetchTotp();
    }
  });

  createEffect(() => {
    const saved = savedTheme();
    if (saved) setTheme(saved);
  });

  createEffect(() => {
    const saved = savedSecurity();
    if (saved) setSecurityPreferences(saved as SecurityPreferences);
  });

  async function changeTheme(next: WardenTheme) {
    if (themeSaving() || next === theme()) return;
    const previous = theme();
    setError("");
    setTheme(next);
    setThemeSaving(true);
    try {
      await preferenceClient.saveTheme(next);
      setNotice("Appearance updated.");
    } catch (cause) {
      setTheme(previous);
      setError(
        cause instanceof Error ? cause.message : "Could not save the theme.",
      );
    } finally {
      setThemeSaving(false);
    }
  }

  async function changeSecurityPreferences(next: SecurityPreferences) {
    if (securitySaving()) return;
    const previous = securityPreferences();
    setError("");
    setSecurityPreferences(next);
    setSecuritySaving(true);
    try {
      await preferenceClient.saveSecurity(next);
      setNotice("Security preferences updated.");
    } catch (cause) {
      setSecurityPreferences(previous);
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save security preferences.",
      );
    } finally {
      setSecuritySaving(false);
    }
  }

  onMount(() => {
    const clockTimer = setInterval(() => setClock(Date.now()), 1_000);
    const timer = setInterval(async () => {
      if (!snapshot()) return;
      try {
        if (validateNative(booleanSchema, await vaultClient.isLocked())) {
          setSnapshot(undefined);
          setSelectedId(undefined);
          setQuery("");
          setError(
            `Vault locked after ${formatSecurityDuration(
              securityPreferences().autoLockSeconds,
            )} of inactivity.`,
          );
        }
      } catch {
        // Other actions surface bridge errors; status polling stays quiet.
      }
    }, 15_000);
    onCleanup(() => {
      clearInterval(clockTimer);
      clearInterval(timer);
    });
  });

  async function run<T>(
    message: string,
    operation: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      const result = await runExclusive(async () => {
        setBusyMessage(message);
        setError("");
        setNotice("");
        return operation();
      });
      return result.started ? result.value : undefined;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unknown vault error.");
      return undefined;
    }
  }

  async function login() {
    const validation = validateLoginPreferences({
      region: region(),
      serverUrl: region() === "self-hosted" ? serverUrl() : undefined,
      email: email(),
    });
    if (!validation.success) {
      setError(validation.error);
      return;
    }
    const preferences = validation.preferences;
    const result = await run("Unlocking and decrypting your vault…", async () =>
      validateNative(
        loginOutcomeSchema,
        await vaultClient.login({
          region: preferences.region,
          serverUrl: preferences.serverUrl,
          email: preferences.email,
        }),
      ),
    );
    if (result) {
      applyLoginOutcome(result);
      try {
        await preferenceClient.saveLogin({
          ...preferences,
        } satisfies LoginPreferences);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? `Signed in, but preferences were not saved: ${cause.message}`
            : "Signed in, but preferences were not saved.",
        );
      }
    }
  }

  function applyLoginOutcome(outcome: LoginOutcome) {
    if (outcome.status === "authenticated") {
      setSnapshot(outcome.snapshot);
      setSelectedId(preferredSelection(outcome.snapshot, selectedId()));
      setTwoFactor(undefined);
      setTwoFactorCode("");
      return;
    }
    setTwoFactor(outcome.providers);
    setTwoFactorProvider(
      outcome.providers.find((provider) => provider.supported)?.id ?? "",
    );
    setTwoFactorCode("");
  }

  async function verifyTwoFactor() {
    const result = await run("Verifying your sign-in…", async () =>
      validateNative(
        loginOutcomeSchema,
        await vaultClient.submitTwoFactor({
          provider: twoFactorProvider(),
          token: twoFactorCode().trim(),
        }),
      ),
    );
    if (result) applyLoginOutcome(result);
  }

  async function sendTwoFactorEmail() {
    const sent = await run("Requesting an email verification code…", async () =>
      validateNative(booleanSchema, await vaultClient.sendTwoFactorEmail()),
    );
    if (sent) setNotice("Verification code sent. Check your email.");
  }

  async function cancelTwoFactor() {
    const cancelled = await run("Cancelling two-step login…", async () =>
      validateNative(booleanSchema, await vaultClient.cancelTwoFactor()),
    );
    if (!cancelled) return;
    setTwoFactor(undefined);
    setTwoFactorProvider("");
    setTwoFactorCode("");
    setNotice("");
    setError("");
  }

  async function refresh() {
    const result = await run("Synchronizing your vault…", async () =>
      validateNative(vaultSnapshotSchema, await vaultClient.refresh()),
    );
    if (result) {
      setSnapshot(result);
      setSelectedId(preferredSelection(result, selectedId()));
      setNotice("Vault synchronized.");
    }
  }

  function selectItem(id: string | undefined) {
    setSelectedId(id);
  }

  async function copy(
    field: "username" | "password" | "totp" | "cardNumber" | "cardCode",
  ) {
    const item = selected();
    if (!item) return;
    const copied = await run("Copying securely…", async () =>
      validateNative(booleanSchema, await vaultClient.copy(item.id, field)),
    );
    if (copied) {
      const timeout = securityPreferences().clipboardClearSeconds;
      setNotice(clipboardCopyNotice(timeout));
    }
  }

  async function loadEditableItem(id: string) {
    return run("Decrypting editable fields…", async () =>
      validateNative(itemDetailsSchema, await vaultClient.editDetails(id)),
    );
  }

  async function generatePassword(options: PasswordGeneratorOptions) {
    return run("Generating a secure password…", async () =>
      validateNative(stringSchema, await vaultClient.generatePassword(options)),
    );
  }

  async function createItem(draft: ItemDraft) {
    const result = await run("Encrypting and saving this item…", async () =>
      validateNative(
        mutationOutcomeSchema,
        await vaultClient.createItem(draft),
      ),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    if (result.id) setSelectedId(result.id);
    setNotice("Vault item created.");
    return true;
  }

  async function createFolder(name: string) {
    const result = await run("Creating folder…", async () =>
      validateNative(
        mutationOutcomeSchema,
        await vaultClient.createFolder(name),
      ),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    setNotice("Folder created.");
    return true;
  }

  async function renameFolder(id: string, name: string) {
    const result = await run("Renaming folder…", async () =>
      validateNative(
        mutationOutcomeSchema,
        await vaultClient.renameFolder(id, name),
      ),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    setNotice("Folder renamed.");
    return true;
  }

  async function deleteFolder(id: string) {
    const result = await run("Deleting folder…", async () =>
      validateNative(mutationOutcomeSchema, await vaultClient.deleteFolder(id)),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    setNotice("Folder deleted. Its items remain in the vault.");
    return true;
  }

  async function updateItem(id: string, draft: ItemDraft) {
    const result = await run("Encrypting and saving your changes…", async () =>
      validateNative(
        mutationOutcomeSchema,
        await vaultClient.updateItem(id, draft),
      ),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    if (selectedId() === id) await refetchSelection();
    setNotice("Vault item updated.");
    return true;
  }

  async function setFavorite(id: string, favorite: boolean) {
    const result = await run("Updating favorite…", async () =>
      validateNative(
        mutationOutcomeSchema,
        await vaultClient.setFavorite(id, favorite),
      ),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    if (selectedId() === id) await refetchSelection();
    setNotice(favorite ? "Added to favorites." : "Removed from favorites.");
    return true;
  }

  function openWebsite(uri: string) {
    setError("");
    if (host.system.openUrl(uri)) return;
    setError(
      "Could not open this website. Only HTTP and HTTPS links are allowed.",
    );
  }

  async function deleteItem(id: string) {
    const result = await run("Moving this item to trash…", async () =>
      validateNative(mutationOutcomeSchema, await vaultClient.deleteItem(id)),
    );
    if (!result) return false;
    setSnapshot(result.snapshot);
    setSelectedId(preferredSelection(result.snapshot));
    setNotice("Vault item moved to trash.");
    return true;
  }

  async function lock() {
    const locked = await run("Locking your vault…", async () =>
      validateNative(booleanSchema, await vaultClient.lock()),
    );
    if (!locked) return;
    setSnapshot(undefined);
    setSelectedId(undefined);
    setQuery("");
    setNotice("");
    setError("");
  }

  return (
    <WardenThemeProvider theme={theme()} setTheme={changeTheme}>
      <View
        class={
          theme() === "dark"
            ? "h-full w-full bg-slate-950 text-slate-100"
            : "h-full w-full bg-slate-50 text-slate-900"
        }
      >
        <Show
          when={snapshot()}
          fallback={
            <Show
              when={twoFactor()}
              fallback={
                <Entrance class="h-full w-full">
                  <LoginScreen
                    region={region()}
                    serverUrl={serverUrl()}
                    email={email()}
                    busy={busy()}
                    themeSaving={themeSaving()}
                    error={error()}
                    setRegion={setRegion}
                    setServerUrl={setServerUrl}
                    setEmail={setEmail}
                    login={login}
                  />
                </Entrance>
              }
            >
              {(providers) => (
                <Entrance class="h-full w-full">
                  <TwoFactorScreen
                    providers={providers()}
                    provider={twoFactorProvider()}
                    code={twoFactorCode()}
                    busy={busy()}
                    error={error()}
                    notice={notice()}
                    setProvider={setTwoFactorProvider}
                    setCode={setTwoFactorCode}
                    verify={verifyTwoFactor}
                    sendEmail={sendTwoFactorEmail}
                    cancel={cancelTwoFactor}
                  />
                </Entrance>
              )}
            </Show>
          }
        >
          {(currentSnapshot) => (
            <Entrance class="h-full w-full">
              <VaultScreen
                snapshot={currentSnapshot}
                selected={selected}
                selectedId={selectedId}
                selectionLoading={() => selection.loading}
                totp={totpCode}
                totpError={totpError}
                totpLoading={() => totpResult.loading}
                totpSecondsRemaining={totpSecondsRemaining}
                query={query}
                busy={busy}
                error={error}
                notice={notice}
                setQuery={setQuery}
                refresh={refresh}
                lock={lock}
                selectItem={selectItem}
                copy={copy}
                loadEditableItem={loadEditableItem}
                generatePassword={generatePassword}
                createItem={createItem}
                createFolder={createFolder}
                renameFolder={renameFolder}
                deleteFolder={deleteFolder}
                updateItem={updateItem}
                setFavorite={setFavorite}
                deleteItem={deleteItem}
                openWebsite={openWebsite}
                securityPreferences={securityPreferences}
                themeSaving={themeSaving}
                securitySaving={securitySaving}
                setSecurityPreferences={changeSecurityPreferences}
              />
            </Entrance>
          )}
        </Show>
        <Show when={busyOverlayVisible()}>
          <BusyOverlay message={busyMessage()} />
        </Show>
      </View>
    </WardenThemeProvider>
  );
}

mount(() => <App />);
