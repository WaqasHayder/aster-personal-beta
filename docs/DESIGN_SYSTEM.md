# Aster AI — Design System Documentation

## Brand Identity
- **Product Name**: Aster AI (short brand: **Aster**)
- **Tagline**: *Make more possible.*
- **Logomark**: Original four-point celestial star (`src/components/brand/AsterLogo.tsx`) with consistent variants:
  - `AsterStar`: Primary mark & assistant avatar (16px–48px)
  - `AsterWordmark`: Star + medium-weight `Aster` wordmark
  - `AsterOrbitalStar`: Luminous hero & welcome-screen centerpiece with subtle orbital ring
  - `AsterLoadingSpinner`: Restrained rotating star indicator
  - `public/favicon.svg`: High-contrast dark emerald favicon

## Color Palette (`src/app/globals.css`)

### Dark Theme (Primary Approved Direction)
| Token | Hex / Value | Usage |
|---|---|---|
| `--bg-main` | `#031010` | Primary application canvas |
| `--bg-sidebar` | `#061312` | Unified collapsible sidebar |
| `--bg-surface` | `#081B19` | Cards, composer, tables |
| `--bg-elevated` | `#142B28` | Popovers, code pills, hover elevations |
| `--accent` | `#00E5AB` | Primary CTAs, active indicators, focus |
| `--text-primary` | `#F5F5F7` | High-contrast readable body & headings |
| `--text-secondary` | `#A6B7B3` | Subtitles, metadata, secondary labels |
| `--border-subtle` | `rgba(255,255,255,0.08)` | Hairline glass & panel borders |

### Light Theme (Independently Refined)
- Main background `#F7FAF9`, Sidebar `#EEF4F2`, Surface `#FFFFFF`, Elevated `#E7F0ED`, Accent `#009E75`, Primary text `#0B1917`, Secondary text `#425954`.

## Typography System
- **Sans Stack**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", Inter, "Segoe UI", sans-serif`
- **Code Stack**: `JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Scale & Weight Discipline**:
  - Landing Hero: `64–84px`, weight `500`
  - Welcome Heading: `36–40px`, weight `500`
  - Main Page Headings: `26–32px`, weight `500`
  - AI Response Headings: `18–22px`, weight `500`
  - AI Response Body (`.aster-prose`): `16px`, weight `400`, line-height `1.68`
  - Sidebar & Buttons: `14px`, weight `400` / `500`
  - Secondary Text: `13px`, weight `400`
- Ordinary AI responses are **never** bold by default.

## Motion & Accessibility
- Subtle orbital & reveal animations using short, natural easing curves.
- Full support for `prefers-reduced-motion` and the user's **Reduced Motion** preference (`data-reduced-motion="true"`).
- Keyboard navigation (`⌘K` / `Ctrl+K` search, `Enter` send / `Shift+Enter` newline, Escape to close modals) and visible focus states across all interactive elements.
