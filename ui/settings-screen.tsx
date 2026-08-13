import { Button } from "@wabou/components";
import { ScrollArea, Text, View } from "@wabou/primitives";
import BugOff from "lucide-solid/icons/bug-off";
import Clipboard from "lucide-solid/icons/clipboard";
import Clock3 from "lucide-solid/icons/clock-3";
import Info from "lucide-solid/icons/info";
import Moon from "lucide-solid/icons/moon";
import Server from "lucide-solid/icons/server";
import ShieldCheck from "lucide-solid/icons/shield-check";
import Sun from "lucide-solid/icons/sun";
import UserRound from "lucide-solid/icons/user-round";
import type { JSX } from "solid-js";
import type { SecurityPreferences } from "./model";
import { useWardenTheme } from "./theme";

interface SettingsScreenProps {
  email: string;
  themeSaving: boolean;
  securityPreferences: SecurityPreferences;
  securitySaving: boolean;
  setSecurityPreferences(
    preferences: SecurityPreferences,
  ): void | Promise<void>;
}

interface SettingRowProps {
  icon: JSX.Element;
  title: string;
  description: string;
  value: string;
  control?: JSX.Element;
  border?: boolean;
}

function SettingRow(props: SettingRowProps) {
  const { theme } = useWardenTheme();
  return (
    <View
      class={
        props.border
          ? theme() === "dark"
            ? "p-4 flex items-center gap-4 border-t border-slate-800"
            : "p-4 flex items-center gap-4 border-t border-slate-200"
          : "p-4 flex items-center gap-4"
      }
    >
      <View
        class={
          theme() === "dark"
            ? "w-9 h-9 shrink-0 rounded-md bg-slate-800 text-slate-400 flex items-center justify-center"
            : "w-9 h-9 shrink-0 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center"
        }
      >
        {props.icon}
      </View>
      <View class="min-w-0 flex-1 flex flex-col gap-1">
        <Text
          class={
            theme() === "dark"
              ? "w-full truncate text-sm font-medium text-slate-100"
              : "w-full truncate text-sm font-medium text-slate-900"
          }
        >
          {props.title}
        </Text>
        <Text
          class={
            theme() === "dark"
              ? "w-full whitespace-normal text-xs text-slate-500"
              : "w-full whitespace-normal text-xs text-slate-500"
          }
        >
          {props.description}
        </Text>
      </View>
      {props.control ?? (
        <Text
          class={
            theme() === "dark"
              ? "min-w-16 max-w-48 shrink-0 truncate text-right text-sm text-slate-300"
              : "min-w-16 max-w-48 shrink-0 truncate text-right text-sm text-slate-700"
          }
        >
          {props.value}
        </Text>
      )}
    </View>
  );
}

export function SettingsScreen(props: SettingsScreenProps) {
  const { theme, setTheme } = useWardenTheme();
  const autoLockOptions = [60, 300, 900, 1800] as const;
  const clipboardOptions = [0, 15, 30, 60] as const;

  function nextOption<const T extends readonly number[]>(
    options: T,
    current: T[number],
  ): T[number] {
    const index = options.indexOf(current);
    return options[(index + 1) % options.length] ?? current;
  }

  function autoLockLabel(seconds: number) {
    if (seconds === 60) return "1 minute";
    if (seconds === 300) return "5 minutes";
    if (seconds === 900) return "15 minutes";
    return "30 minutes";
  }

  function clipboardLabel(seconds: number) {
    return seconds === 0 ? "Never" : `${seconds} seconds`;
  }
  return (
    <View
      class={
        theme() === "dark"
          ? "min-w-0 flex-1 flex flex-col bg-canvas text-slate-100"
          : "min-w-0 flex-1 flex flex-col bg-canvas text-slate-900"
      }
    >
      <View
        class={
          theme() === "dark"
            ? "h-16 shrink-0 border-b border-slate-800 px-6 flex items-center gap-2"
            : "h-16 shrink-0 border-b border-slate-200 px-6 flex items-center gap-2"
        }
      >
        <Text
          class={
            theme() === "dark"
              ? "text-lg font-semibold text-slate-100"
              : "text-lg font-semibold text-slate-900"
          }
        >
          Settings
        </Text>
        <Text class="text-sm text-slate-500">
          Desktop preferences and security policy
        </Text>
      </View>
      <ScrollArea class="min-h-0 flex-1" contentClass="p-8">
        <View class="w-full max-w-[760px] mx-auto flex flex-col gap-7">
          <View class="flex flex-col gap-3">
            <Text
              class={
                theme() === "dark"
                  ? "text-sm font-semibold text-slate-200"
                  : "text-sm font-semibold text-slate-800"
              }
            >
              Appearance
            </Text>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-slate-800 bg-slate-900 p-4 flex items-center gap-4"
                  : "rounded-lg border border-slate-200 bg-white p-4 flex items-center gap-4"
              }
            >
              <View
                class={
                  theme() === "dark"
                    ? "w-9 h-9 rounded-md bg-slate-800 text-slate-400 flex items-center justify-center"
                    : "w-9 h-9 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center"
                }
              >
                {theme() === "dark" ? <Moon size={17} /> : <Sun size={17} />}
              </View>
              <View class="min-w-0 flex-1 flex flex-col gap-1">
                <Text
                  class={
                    theme() === "dark"
                      ? "text-sm font-medium text-slate-100"
                      : "text-sm font-medium text-slate-900"
                  }
                >
                  Color theme
                </Text>
                <Text class="text-xs text-slate-500">
                  Applied immediately and saved on this device.
                </Text>
              </View>
              <Button
                variant="outline"
                disabled={props.themeSaving}
                onClick={() => setTheme(theme() === "dark" ? "light" : "dark")}
              >
                {props.themeSaving
                  ? "Saving…"
                  : theme() === "dark"
                    ? "Use light"
                    : "Use dark"}
              </Button>
            </View>
          </View>
          <View class="flex flex-col gap-3">
            <View class="flex flex-col gap-1">
              <Text
                class={
                  theme() === "dark"
                    ? "text-sm font-semibold text-slate-200"
                    : "text-sm font-semibold text-slate-800"
                }
              >
                Security
              </Text>
              <Text class="text-xs text-slate-500">
                Choose how quickly local decrypted state is discarded.
              </Text>
            </View>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-slate-800 bg-slate-900"
                  : "rounded-lg border border-slate-200 bg-white"
              }
            >
              <SettingRow
                icon={<Clock3 size={17} />}
                title="Auto-lock"
                description="Drop the native SDK session and rendered vault."
                value={autoLockLabel(props.securityPreferences.autoLockSeconds)}
                control={
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={props.securitySaving}
                    onClick={() =>
                      props.setSecurityPreferences({
                        ...props.securityPreferences,
                        autoLockSeconds: nextOption(
                          autoLockOptions,
                          props.securityPreferences.autoLockSeconds,
                        ),
                      })
                    }
                  >
                    {autoLockLabel(props.securityPreferences.autoLockSeconds)}
                  </Button>
                }
              />
              <SettingRow
                border
                icon={<Clipboard size={17} />}
                title="Clear clipboard"
                description="Clear only the credential this app copied."
                value={clipboardLabel(
                  props.securityPreferences.clipboardClearSeconds,
                )}
                control={
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={props.securitySaving}
                    onClick={() =>
                      props.setSecurityPreferences({
                        ...props.securityPreferences,
                        clipboardClearSeconds: nextOption(
                          clipboardOptions,
                          props.securityPreferences.clipboardClearSeconds,
                        ),
                      })
                    }
                  >
                    {clipboardLabel(
                      props.securityPreferences.clipboardClearSeconds,
                    )}
                  </Button>
                }
              />
              <SettingRow
                border
                icon={<BugOff size={17} />}
                title="Developer tools"
                description="Keep decrypted data out of debug snapshots."
                value="Disabled"
              />
            </View>
          </View>

          <View class="flex flex-col gap-3">
            <Text
              class={
                theme() === "dark"
                  ? "text-sm font-semibold text-slate-200"
                  : "text-sm font-semibold text-slate-800"
              }
            >
              Account
            </Text>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-slate-800 bg-slate-900"
                  : "rounded-lg border border-slate-200 bg-white"
              }
            >
              <SettingRow
                icon={<UserRound size={17} />}
                title="Signed-in account"
                description="Current native SDK session."
                value={props.email}
              />
              <SettingRow
                border
                icon={<Server size={17} />}
                title="Vault access"
                description="Sync and decrypt with the pinned Rust SDK."
                value="Personal vault CRUD"
              />
            </View>
          </View>

          <View class="flex flex-col gap-3">
            <Text
              class={
                theme() === "dark"
                  ? "text-sm font-semibold text-slate-200"
                  : "text-sm font-semibold text-slate-800"
              }
            >
              About
            </Text>
            <View
              class={
                theme() === "dark"
                  ? "rounded-lg border border-slate-800 bg-slate-900"
                  : "rounded-lg border border-slate-200 bg-white"
              }
            >
              <SettingRow
                icon={<ShieldCheck size={17} />}
                title="Warden Desktop"
                description="Experimental native desktop proof of capability."
                value="0.1.0"
              />
              <SettingRow
                border
                icon={<Info size={17} />}
                title="Bitwarden SDK"
                description="Pinned dependency revision; internal and unstable upstream API."
                value="fbd21679"
              />
            </View>
          </View>
        </View>
      </ScrollArea>
    </View>
  );
}
