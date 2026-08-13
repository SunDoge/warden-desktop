import { Spinner } from "@wabou/components";
import { createAnimationFrame, Text, View } from "@wabou/primitives";
import { createSignal, type JSX } from "solid-js";
import { useWardenTheme } from "./theme";

export function BusyOverlay(props: { message: string }) {
  const { theme } = useWardenTheme();
  return (
    <View
      class={
        theme() === "dark"
          ? "absolute inset-0 z-[100] bg-slate-950/80 flex items-center justify-center p-8"
          : "absolute inset-0 z-[100] bg-white/80 flex items-center justify-center p-8"
      }
    >
      <View
        class={
          theme() === "dark"
            ? "rounded-xl border border-slate-700 bg-slate-900 px-6 py-5 flex items-center gap-4 shadow-lg"
            : "rounded-xl border border-slate-200 bg-white px-6 py-5 flex items-center gap-4 shadow-lg"
        }
      >
        <Spinner class="w-8 h-8" />
        <View class="flex flex-col gap-1">
          <Text
            class={
              theme() === "dark"
                ? "text-sm font-semibold text-slate-100"
                : "text-sm font-semibold text-slate-900"
            }
          >
            Please wait
          </Text>
          <Text class="text-xs text-slate-400">{props.message}</Text>
        </View>
      </View>
    </View>
  );
}

export function Entrance(props: { class?: string; children: JSX.Element }) {
  const [progress, setProgress] = createSignal(0);
  let started: number | undefined;

  createAnimationFrame((timestamp) => {
    started ??= timestamp;
    const linear = Math.min(1, (timestamp - started) / 180);
    const eased = 1 - (1 - linear) ** 3;
    setProgress(eased);
    return linear < 1;
  });

  return (
    <View
      class={props.class}
      style={{ opacity: progress() }}
      transform={[1, 0, 0, 1, 0, 10 * (1 - progress())]}
    >
      {props.children}
    </View>
  );
}
