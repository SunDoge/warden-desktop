import { ComponentsProvider } from "@wabou/components";
import { ColorThemeProvider } from "@wabou/core";
import { createComponent, createContext, type JSX, useContext } from "solid-js";

export type WardenTheme = "light" | "dark";

interface WardenThemeContextValue {
  theme: () => WardenTheme;
  setTheme(theme: WardenTheme): void;
}

const defaultThemeContext: WardenThemeContextValue = {
  theme: () => "dark",
  setTheme: () => undefined,
};
const WardenThemeContext =
  createContext<WardenThemeContextValue>(defaultThemeContext);

export function WardenThemeProvider(props: {
  theme: WardenTheme;
  setTheme(theme: WardenTheme): void;
  children: JSX.Element;
}): JSX.Element {
  return createComponent(WardenThemeContext.Provider, {
    value: { theme: () => props.theme, setTheme: props.setTheme },
    get children() {
      return createComponent(ColorThemeProvider, {
        get theme() {
          return props.theme;
        },
        transition: { duration: 0.28, easing: "ease-out", colorSpace: "oklab" },
        get children() {
          return createComponent(ComponentsProvider, {
            get theme() {
              return props.theme;
            },
            get children() {
              return props.children;
            },
          });
        },
      });
    },
  });
}

export function useWardenTheme(): WardenThemeContextValue {
  return useContext(WardenThemeContext) ?? defaultThemeContext;
}
