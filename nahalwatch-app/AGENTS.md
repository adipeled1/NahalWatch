# NahalWatch — Agent Instructions

This folder (`nahalwatch-app/`) is the Next.js app. Project docs, the poster and the station-locations
sheet live in `../documentation/`; the project overview is `../README.md`.

NahalWatch is a public, no-login, news-style PWA that answers
"is this stream safe to swim in today?" for Israeli streams, using ~30 years of
monitoring samples (data/raw/*.xlsx) plus ecological models (logistic growth,
Lotka–Volterra). Hebrew, RTL, mobile-first; installable to the home screen.

## Stack
- Next.js (App Router) + React, TypeScript, Tailwind CSS v4
- Leaflet / react-leaflet (OpenStreetMap + Esri imagery tiles), Recharts, lucide-react
- No backend: data is static JSON in `public/data/`, user state in localStorage

## Commands
- `npm run data` — rebuild `public/data/*` from the spreadsheet in `data/raw/`
- `npm run analysis` — rebuild `public/data/analysis.json` (statistics + simulation profiles); run after `npm run data`
- `npm run icons` — regenerate PWA / iOS icons
- `npm run papers` — rebuild `public/data/papers.json` (passages + APA) from `public/papers/*.pdf` (needs `pdftotext`)
- `npm run dev` · `npm run build` · `npm run lint` · `npm test`
- `npm run verify` — lint + tests + build

## Conventions
- Show only information that comes from the spreadsheet (or is computed from it). Do not invent
  data the Excel lacks (e.g. shade, parking, stroller access, drive times). If it's missing, leave it out.
- There are no hiker field reports, favorites or accounts. These were dropped on purpose.
- The station page is a single view (no simple/expert toggle): answer → forecast → latest values
  (full table folded inside) → history chart → technical details (folded). Formulas, station code and
  coordinates stay folded so the page leads with the answer.
- Mobile tabs: מפה · נחלים · ניתוח · מודלים · מידע. The old updates feed is the "recent samples" view of the
  streams tab (`/streams?view=recent`; `/updates` redirects there). The theme toggle stays in the header
  and "Ask the papers" stays a floating button on every screen (course requirements).
- Green means "safe" only. UI accent (selected chip, active tab, buttons) is the blue `--accent` token.
- The map card and lists use `FindingList variant="plain"` (Hebrew name, value, limit); the station
  page uses the full variant (English name + official source).
- Traffic-light limits come ONLY from official sources (Ministry of Health for fecal coliforms,
  Inbar regulations 2010 for the rest) and live in `RULES` in `src/lib/quality.ts`. Never invent
  a threshold. A red/amber status must list every parameter, value and limit crossed.
- Official station coordinates: `data/station-coords-official.json` (hand-reviewed matches to the
  Water Authority list in `data/official/`); everything else is an estimate in `data/station-coords.json`.
- `npm run data` also writes `../documentation/station-locations.xlsx`.
- Poster (repo root): `python documentation/poster/build_poster.py` rebuilds
  `documentation/poster/NahalWatch_poster.pptx` from `template-ICSA.pptx`, the screenshots in
  `documentation/poster/assets/`, and the data. Keep every shape's
  width/height positive (PowerPoint rejects the file otherwise).
- Colors come from the CSS tokens in `src/app/globals.css` (light + dark), used through
  the semantic Tailwind names (`bg-surface`, `text-danger`, …). No raw hex in components.
- Type scale: four sizes only — `text-2xl` page title, `text-base` card/row title and inputs,
  `text-sm` body, `text-xs` secondary (chart labels 12px). `font-extrabold` only for page titles and
  the brand; no `font-medium`. Defined at the top of `globals.css`; `src/app/typeScale.test.ts` fails
  on anything else.
- Station coordinates are hand-placed approximations in `data/station-coords.json`
  (the source has no GPS). Keys are `stream|station name` exactly as in the Excel.
- `src/lib/*` must stay importable from server components: no `'use client'` and no React hooks there.
  React hooks live in `src/hooks/` (client only: `useNow`, `useSeries`, `useTheme`, `useRegion` — the
  region shared by the map and the streams tab, saved in localStorage).
- Data modules are split by size, so a page only ships what it uses: `lib/meta.ts` (~1 KB summary),
  `lib/geo.ts` (regions, map view, distance), `lib/stationIndex.ts` (all stations, ~100 KB: import it
  only where every station is needed, or on the server), `lib/series.ts` (per-station history fetch).
- Server components by default; `'use client'` only where there is interaction, browser APIs or
  today's date. The station page is the model: `StationDetail.tsx` renders on the server and gets
  its station as a prop; `StationLive.tsx` holds the client islands (sample age, forecast + safe
  alternative, history chart). Client code must not reach `lib/stationIndex.ts` through an import
  chain: that's why the safe-alternative logic for this page is in `lib/alternatives.ts` (the server
  lists nearby green stations, the browser checks their age), not in `lib/stations.ts`. Never import a value from a `'use client'` file into a server
  component (it becomes a client reference): only components cross that boundary.
- Anything that depends on today's date renders through `useNow()` (null on the server and during
  hydration), because every page is pre-rendered at build time. Days are Israel calendar days (`lib/time.ts`).
- Route files: `error.tsx` (page errors, shell stays up), `global-error.tsx` (root layout errors),
  `not-found.tsx`, `sitemap.ts` and `robots.ts` (use `SITE_URL` from `lib/site.ts`).
- Analysis page (`/analysis`) and spatial simulation (`/models#simulation`): all statistics are computed at
  build time by `scripts/build-analysis.mjs` with `src/lib/stats.ts` (no dependencies, checked against SciPy)
  into `public/data/analysis.json`; the pages only display it. The simulation is `src/lib/streamAutomaton.ts`
  and runs in the browser. Wording that interprets results (component names, conclusions) is guarded by
  `src/lib/analysis.test.ts`: if it fails after new data, fix the text, not the test. Flow speed and decay rate
  are not in the spreadsheet, so the UI must keep calling them assumptions.
- Chart categories (regions, seasons, scenarios) use `--cat-1..3`; never the status colors.
- Leaflet must only load via `next/dynamic({ ssr: false })` (see `MapScreen.tsx`).
- Mobile grids use `grid-cols-1` so wide children can't push the page past the viewport.
- Allowed external hosts are listed in the CSP in `next.config.mjs`; add new ones there.
- "Ask the papers" (`src/components/PapersChat/`, `src/lib/papers.ts`): retrieval (BM25) runs in the browser
  and always shows verbatim passages from the PDFs with APA citation + page. Generation is optional:
  `src/app/api/ask/route.ts` + `src/lib/answer.ts` call Gemini only when `GEMINI_API_KEY` is set (server-side
  env var, optional `GEMINI_MODEL`), using the server's own copy of the passages the client found.
  Whether a key exists is decided at build time in `layout.tsx` (`canWriteAnswers`, a boolean only), so with
  no key the chat never calls the server; on any Gemini error the reply is `{ mode: 'quotes' }`.
  Paper metadata (APA) lives in `scripts/build-papers.mjs`; Hebrew → English terms in `src/lib/hebrewTerms.ts`.
