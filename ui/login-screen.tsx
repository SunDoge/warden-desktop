import { Button, Input } from "@wabou/components";
import { PasswordInput, Text, View } from "@wabou/primitives";
import type { Handle } from "@wabou/core";
import Moon from "lucide-solid/icons/moon";
import ShieldCheck from "lucide-solid/icons/shield-check";
import Sun from "lucide-solid/icons/sun";
import { For, onMount, Show } from "solid-js";
import { useWardenTheme } from "./theme";

export type Region = "us" | "eu" | "self-hosted";

export interface LoginScreenProps {
  region: Region;
  serverUrl: string;
  email: string;
  busy: boolean;
  themeSaving: boolean;
  error: string;
  setRegion(value: Region): void;
  setServerUrl(value: string): void;
  setEmail(value: string): void;
  login(): void;
}

export function LoginScreen(props: LoginScreenProps) {
  const { theme, setTheme } = useWardenTheme();
  let emailInput: HTMLInputElement | undefined;
  let passwordInput: Handle | undefined;

  onMount(() => {
    Promise.resolve().then(() => {
      if (props.email) passwordInput?.focus();
      else emailInput?.focus();
    });
  });

  function unlockFromKeyboard(event: { key: string; preventDefault(): void }) {
    if (event.key !== "Enter" || props.busy) return;
    event.preventDefault();
    props.login();
  }

  return (
    <View class="h-full w-full bg-canvas text-primary flex items-center justify-center p-8">
      <View class="w-[460px] rounded-xl border border-subtle bg-surface p-8 flex flex-col gap-6">
        <View class="flex items-center gap-3 text-blue-500">
          <ShieldCheck size={26} />
          <Text
            class={
              theme() === "dark"
                ? "text-xl font-semibold text-slate-100"
                : "text-xl font-semibold text-slate-900"
            }
          >
            Warden
          </Text>
        </View>
        <View class="flex flex-col gap-5">
          <View class="flex flex-col gap-2">
            <View class="flex items-center">
              <Text
                class={
                  theme() === "dark"
                    ? "text-2xl font-semibold text-slate-100"
                    : "text-2xl font-semibold text-slate-900"
                }
              >
                Unlock your vault
              </Text>
              <View class="flex-1" />
              <Button
                size="sm"
                variant="ghost"
                disabled={props.themeSaving || props.busy}
                aria-label={
                  theme() === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                onClick={() => setTheme(theme() === "dark" ? "light" : "dark")}
              >
                <View class="flex items-center gap-2">
                  {theme() === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                  <Text>
                    {props.themeSaving
                      ? "Saving…"
                      : theme() === "dark"
                        ? "Light mode"
                        : "Dark mode"}
                  </Text>
                </View>
              </Button>
            </View>
            <Text class="text-sm text-slate-500">
              Sign in to access your encrypted vault on this device.
            </Text>
          </View>

          <View class="flex flex-col gap-2">
            <Text class="text-xs font-medium text-slate-400">Server</Text>
            <View class="flex gap-2">
              <For each={["us", "eu", "self-hosted"] as Region[]}>
                {(value) => (
                  <Button
                    class="flex-1"
                    size="sm"
                    variant={props.region === value ? "secondary" : "outline"}
                    disabled={props.busy}
                    onClick={() => props.setRegion(value)}
                  >
                    {value === "self-hosted"
                      ? "Self-hosted"
                      : value.toUpperCase()}
                  </Button>
                )}
              </For>
            </View>
            <Show when={props.region === "self-hosted"}>
              <Input
                placeholder="https://vault.example.com"
                disabled={props.busy}
                value={props.serverUrl}
                onInput={(event) =>
                  props.setServerUrl(event.currentTarget.value)
                }
              />
            </Show>
          </View>

          <View class="flex flex-col gap-2">
            <Text class="text-xs font-medium text-slate-400">Email</Text>
            <Input
              ref={(element) => {
                emailInput = element;
              }}
              placeholder="name@example.com"
              disabled={props.busy}
              value={props.email}
              onInput={(event) => props.setEmail(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                passwordInput?.focus();
              }}
            />
          </View>
          <View class="flex flex-col gap-2">
            <Text class="text-xs font-medium text-slate-400">
              Master password
            </Text>
            <PasswordInput
              ref={(handle: Handle) => {
                passwordInput = handle;
              }}
              secret="master-password"
              aria-label="Master password"
              class={
                theme() === "dark"
                  ? "h-9 w-full px-3 rounded-md border text-sm border-slate-600 bg-slate-950 text-slate-100"
                  : "h-9 w-full px-3 rounded-md border text-sm border-slate-300 bg-white text-slate-900"
              }
              placeholder="Master password"
              disabled={props.busy}
              onKeyDown={unlockFromKeyboard}
            />
          </View>
          <Show when={props.error}>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-red-900 bg-slate-900 px-3 py-3"
                  : "rounded-lg border border-red-200 bg-red-50 px-3 py-3"
              }
            >
              <Text class="w-full whitespace-normal text-sm text-red-500">
                {props.error}
              </Text>
            </View>
          </Show>
          <Button disabled={props.busy} onClick={props.login}>
            {props.busy ? "Unlocking…" : "Unlock vault"}
          </Button>
          <Text class="w-full text-center text-xs text-slate-600">
            Your master password is handled by the native secure input.
          </Text>
        </View>
      </View>
    </View>
  );
}
