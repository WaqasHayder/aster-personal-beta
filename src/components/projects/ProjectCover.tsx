"use client";

import React from "react";
import { cn } from "@/lib/utils";

export const COVER_STYLES = [
  {
    id: "emerald-aurora",
    label: "Emerald Aurora",
    description: "Luminous teal aurora over obsidian",
  },
  {
    id: "alpine-mist",
    label: "Alpine Mist",
    description: "Cool slate peaks with subtle seafoam glow",
  },
  {
    id: "obsidian-glass",
    label: "Obsidian Glass",
    description: "Deep graphite glass with specular edge",
  },
  {
    id: "forest-canopy",
    label: "Forest Canopy",
    description: "Rich pine depths with jade highlights",
  },
] as const;

export type CoverStyleId = (typeof COVER_STYLES)[number]["id"];

export function getCoverGradient(style: string): React.CSSProperties {
  switch (style) {
    case "alpine-mist":
      return {
        background:
          "radial-gradient(120% 100% at 85% 15%, rgba(56, 189, 248, 0.28) 0%, rgba(16, 185, 129, 0.16) 42%, rgba(8, 25, 29, 0.96) 100%), linear-gradient(135deg, #0b1f26 0%, #102b30 50%, #071519 100%)",
      };
    case "obsidian-glass":
      return {
        background:
          "radial-gradient(100% 90% at 20% 10%, rgba(148, 163, 184, 0.2) 0%, rgba(15, 23, 42, 0.12) 48%, rgba(4, 12, 13, 0.98) 100%), linear-gradient(145deg, #0d1617 0%, #162324 55%, #060e0e 100%)",
      };
    case "forest-canopy":
      return {
        background:
          "radial-gradient(110% 100% at 75% 85%, rgba(16, 217, 152, 0.26) 0%, rgba(5, 95, 70, 0.32) 45%, rgba(4, 24, 19, 0.98) 100%), linear-gradient(135deg, #041d17 0%, #0a3429 52%, #041310 100%)",
      };
    case "emerald-aurora":
    default:
      return {
        background:
          "radial-gradient(115% 95% at 82% 18%, rgba(0, 229, 171, 0.34) 0%, rgba(0, 158, 117, 0.16) 45%, rgba(4, 20, 18, 0.96) 100%), linear-gradient(135deg, #05221d 0%, #0a312a 48%, #041413 100%)",
      };
  }
}

export function ProjectCover({
  style = "emerald-aurora",
  className,
  children,
}: {
  style?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={getCoverGradient(style)}
    >
      {/* Subtle light mesh accent */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 80%, rgba(255,255,255,0.08), transparent 55%)",
        }}
      />
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
}
