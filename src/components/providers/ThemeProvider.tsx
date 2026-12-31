"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light" | "system";
export type FontSizeMode = "compact" | "default" | "comfortable";
export type PaletteId = "emerald" | "obsidian" | "sage" | "sand" | "lavender" | "rose";

export interface AsterPaletteMeta {
  id: PaletteId;
  label: string;
  description: string;
  swatchDark: string;
  swatchLight: string;
}

export const ASTER_PALETTES: AsterPaletteMeta[] = [
  {
    id: "emerald",
    label: "Emerald",
    description: "Default signature Aster glow",
    swatchDark: "#00e5ab",
    swatchLight: "#009e75",
  },
  {
    id: "obsidian",
    label: "Obsidian",
    description: "Minimal black & silver",
    swatchDark: "#e4e4e7",
    swatchLight: "#18181b",
  },
  {
    id: "sage",
    label: "Soft Sage",
    description: "Calm botanical green",
    swatchDark: "#86bd9e",
    swatchLight: "#3f7a5c",
  },
  {
    id: "sand",
    label: "Warm Sand",
    description: "Soft stone & amber",
    swatchDark: "#d6a86c",
    swatchLight: "#9c682a",
  },
  {
    id: "lavender",
    label: "Soft Lavender",
    description: "Muted dusk violet",
    swatchDark: "#a796e8",
    swatchLight: "#624cb2",
  },
  {
    id: "rose",
    label: "Dusty Rose",
    description: "Subtle warm mauve",
    swatchDark: "#e098a8",
    swatchLight: "#a84c62",
  },
];

const VALID_PALETTE_IDS = new Set<string>(ASTER_PALETTES.map((p) => p.id));

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: "dark" | "light";
  palette: PaletteId;
  fontSize: FontSizeMode;
  reducedMotion: boolean;
  setTheme: (mode: ThemeMode) => void;
  setPalette: (id: PaletteId) => void;
  setFontSize: (size: FontSizeMode) => void;
  setReducedMotion: (reduced: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  resolvedTheme: "dark",
  palette: "emerald",
  fontSize: "default",
  reducedMotion: false,
  setTheme: () => {},
  setPalette: () => {},
  setFontSize: () => {},
  setReducedMotion: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const [palette, setPaletteState] = useState<PaletteId>("emerald");
  const [fontSize, setFontSizeState] = useState<FontSizeMode>("default");
  const [reducedMotion, setReducedMotionState] = useState(false);

  useEffect(() => {
    const savedTheme = (localStorage.getItem("aster_theme") as ThemeMode) || "dark";
    const savedPalette = localStorage.getItem("aster-palette") || "emerald";
    const savedFont = (localStorage.getItem("aster_font_size") as FontSizeMode) || "default";
    const savedMotion = localStorage.getItem("aster_reduced_motion") === "true";
    setThemeState(savedTheme);
    setPaletteState(VALID_PALETTE_IDS.has(savedPalette) ? (savedPalette as PaletteId) : "emerald");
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
      document.documentElement.setAttribute("data-palette", palette);
      document.documentElement.setAttribute("data-font-size", fontSize);
      document.documentElement.setAttribute("data-reduced-motion", String(reducedMotion));
    };

    apply();

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme, palette, fontSize, reducedMotion]);

  const setTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    localStorage.setItem("aster_theme", mode);
  };

  const setPalette = (id: PaletteId) => {
    const valid = VALID_PALETTE_IDS.has(id) ? id : "emerald";
    setPaletteState(valid);
    localStorage.setItem("aster-palette", valid);
    document.documentElement.setAttribute("data-palette", valid);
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
        palette,
        fontSize,
        reducedMotion,
        setTheme,
        setPalette,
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
