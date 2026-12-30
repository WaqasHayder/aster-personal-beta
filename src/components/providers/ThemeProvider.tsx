"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light" | "system";
export type FontSizeMode = "compact" | "default" | "comfortable";

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: "dark" | "light";
  fontSize: FontSizeMode;
  reducedMotion: boolean;
  setTheme: (mode: ThemeMode) => void;
  setFontSize: (size: FontSizeMode) => void;
  setReducedMotion: (reduced: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  resolvedTheme: "dark",
  fontSize: "default",
  reducedMotion: false,
  setTheme: () => {},
  setFontSize: () => {},
  setReducedMotion: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const [fontSize, setFontSizeState] = useState<FontSizeMode>("default");
  const [reducedMotion, setReducedMotionState] = useState(false);

  useEffect(() => {
    const savedTheme = (localStorage.getItem("aster_theme") as ThemeMode) || "dark";
    const savedFont = (localStorage.getItem("aster_font_size") as FontSizeMode) || "default";
    const savedMotion = localStorage.getItem("aster_reduced_motion") === "true";
    setThemeState(savedTheme);
    setFontSizeState(savedFont);
    setReducedMotionState(savedMotion);
  }, []);

  useEffect(() => {
    const apply = () => {
      let effective: "dark" | "light" = "dark";
      if (theme === "system") {
        effective = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      } else {
        effective = theme;
      }
      setResolvedTheme(effective);
      document.documentElement.setAttribute("data-theme", effective);
      document.documentElement.setAttribute("data-font-size", fontSize);
      document.documentElement.setAttribute("data-reduced-motion", String(reducedMotion));
    };

    apply();

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme, fontSize, reducedMotion]);

  const setTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    localStorage.setItem("aster_theme", mode);
  };

  const setFontSize = (size: FontSizeMode) => {
    setFontSizeState(size);
    localStorage.setItem("aster_font_size", size);
  };

  const setReducedMotion = (reduced: boolean) => {
    setReducedMotionState(reduced);
    localStorage.setItem("aster_reduced_motion", String(reduced));
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        fontSize,
        reducedMotion,
        setTheme,
        setFontSize,
        setReducedMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
