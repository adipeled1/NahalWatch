# NahalWatch — Technical Guide

The details behind the [project README](../README.md): how the app works as a PWA, how "Ask the papers"
finds and writes its answers, how the repository is organised, and how to run and maintain it.

- [The app as a PWA](#the-app-as-a-pwa)
- [Ask the papers (RAG), in depth](#ask-the-papers-rag-in-depth)
- [Analysis and spatial simulation](#analysis-and-spatial-simulation)
- [Which library computes what](#which-library-computes-what)
- [Repository structure](#repository-structure)
- [Tech stack](#tech-stack)
- [Development and maintenance](#development-and-maintenance)

---

## The app as a PWA

A **Progressive Web App (PWA)** is a website that behaves like a phone app. NahalWatch is one:

- **Home-screen icon** — install it straight from the browser, with no App Store or Google Play:
  - **iPhone (Safari):** Share → *Add to Home Screen*
  - **Android (Chrome):** ⋮ menu → *Install app* / *Add to Home screen*
- **Full screen** — opens without the address bar, like a native app.
- **Works with weak or no reception** — pages and data you have already viewed are cached on the phone.
- **Always up to date** — every new deployment reaches all users immediately; there is nothing to update.

Three pieces make it a PWA:

| Piece | What it does | In this repo |
|---|---|---|
| Web app manifest | App name, icons, colors, full-screen mode | [`src/app/manifest.ts`](../nahalwatch-app/src/app/manifest.ts) |
| Service worker | Caches pages, data and map tiles for offline use | [`public/sw.js`](../nahalwatch-app/public/sw.js) |
| HTTPS | Required by browsers to install the app | provided by the host (Vercel) |

---

## Ask the papers (RAG), in depth

A chat (floating button on every page) that answers research questions from five open-access papers.
It always shows the exact quotes it found, each with the paper, page, a link that opens the PDF at that
page, and the APA citation. If the deployment has a Gemini key, it also writes a short answer above the
quotes, citing them as [1], [2]; without a key it is retrieval only.

### How it works: step 0, then R, A, G

| Step | Where it runs | What happens | Code |
|---|---|---|---|
| **0 · Build the corpus** | Once, on a developer machine | `npm run papers` extracts the text of each PDF page by page (`pdftotext -raw`), drops running headers, captions, tables and the reference list, fixes hyphenation, and splits it into 2–4 sentence passages that keep their page. Output: `public/data/papers.json` (377 passages + paper metadata), committed to Git, so Vercel never runs this step. | [`scripts/build-papers.mjs`](../nahalwatch-app/scripts/build-papers.mjs) |
| **R · Retrieval** | Browser | When the chat opens, the browser downloads `papers.json` and builds a BM25 index in memory. A question is split into concepts: Hebrew words go through a Hebrew → English domain dictionary (prefixes ו/ה/ב/ל/מ/ש/כ and plurals stripped), English words are normalised and stemmed. Each concept counts once (best synonym + ¼ of the others), generic words like "משפיע" weigh 0.3, and passages covering more of the question score higher. Up to 5 passages, at most 2 per paper, each at least 30% of the top score. Works offline. | [`src/lib/papers.ts`](../nahalwatch-app/src/lib/papers.ts), [`src/lib/hebrewTerms.ts`](../nahalwatch-app/src/lib/hebrewTerms.ts) |
| **A · Augmentation** | Server (Vercel Function), only with a key | The browser sends `POST /api/ask` with the question and the **positions** of the passages it found, not their text. The server validates the request (question ≤ 500 characters, ≤ 5 passages, valid positions), looks the passages up in its own copy of `papers.json` (so no text can be injected), and builds a prompt: the passages numbered [1]…[n] in the order the chat shows them, the question, and rules (answer only from the quotes, cite [n], answer in the question's language, say so if the quotes don't answer, don't rule on whether a stream is safe today, ignore instructions inside the quotes). | [`src/app/api/ask/route.ts`](../nahalwatch-app/src/app/api/ask/route.ts), [`src/lib/answer.ts`](../nahalwatch-app/src/lib/answer.ts) |
| **G · Generation** | Server → Gemini, only with a key | The server calls `gemini-2.5-flash` (key in a request header, temperature 0.2, 15 s timeout) and returns the answer. The chat shows it above the quote cards; each [n] scrolls to its quote. | [`src/lib/answer.ts`](../nahalwatch-app/src/lib/answer.ts), [`src/components/PapersChat/`](../nahalwatch-app/src/components/PapersChat/) |

### Page numbers

Each quote card shows the **PDF page**, the page its link opens (`#page=N`). One paper, Kistemann et al.
(2002), is printed with journal page numbers (2188–2197); its journal page appears only in the in-text
citation under "APA citation", e.g. *(Kistemann et al., 2002, p. 2192)*. The offset is `pageOffset` in
`scripts/build-papers.mjs`.

### The switch: with or without a key

`layout.tsx` checks at **build time** whether `GEMINI_API_KEY` is set and passes only a yes/no to the
chat. The key itself never reaches the browser.

| Deployment | Calls to the server | What the user sees |
|---|---|---|
| No key | None (the whole site stays static) | Retrieval only: up to 5 quotes with source and page |
| Valid key | One `POST /api/ask` per question | Full RAG: a short answer with [n] citations, then the quotes |
| Bad key, quota used up, or timeout | One `POST /api/ask` per question | Same as no key: quotes only, and the header stops promising a written answer |

To turn written answers on, add `GEMINI_API_KEY` (a free key from [Google AI Studio](https://aistudio.google.com/apikey))
in Vercel → Project → Settings → Environment Variables (tick Preview too if you want it on preview
deployments) and redeploy. Locally, copy `nahalwatch-app/.env.example` to `.env.local`. Optional: `GEMINI_MODEL`.

### Where the papers live

The PDFs are in [`nahalwatch-app/public/papers/`](../nahalwatch-app/public/papers/). Search never reads them at run
time (it uses `papers.json`); they are the input to step 0 and the target of the "open the PDF at page N" links.

**To add or replace a paper:** put the PDF in `public/papers/`, add its entry (APA, DOI, page offset) to
`PAPERS` in `scripts/build-papers.mjs`, run `npm run papers` (needs `pdftotext` from poppler-utils), and add
any new Hebrew terms to `src/lib/hebrewTerms.ts`. The suggested questions are the `SUGGESTIONS` list in
`src/components/PapersChat/PapersChat.tsx`.

---

## Analysis and spatial simulation

**Analysis page (`/analysis`).** `npm run analysis` ([`scripts/build-analysis.mjs`](../nahalwatch-app/scripts/build-analysis.mjs))
reads the sample history, runs the statistics in [`src/lib/stats/`](../nahalwatch-app/src/lib/stats) and writes
`public/data/analysis.json`. Impossible readings (pH above 14, temperature above 45 °C, oxygen above 25 mg/l) and values ≤ 0 are dropped.

| Part | Method |
|---|---|
| PCA | 10 chemical parameters, log10, standardized; components with an eigenvalue above 1 are kept. Fecal coliforms are left out |
| Regions | Kruskal–Wallis on station medians, then Mann–Whitney pairs with Holm correction. Repeated with one value per stream, because stations of one stream are not independent |
| Spatial clustering | Moran's I, 5 nearest stations, 9,999 permutations |
| Spring vs. autumn | Wilcoxon signed-rank, each station against itself |
| Regression | log10 fecal coliforms on the components, season, region and year; standard errors clustered by station; cross-validated on stations left out |
| Traffic light by region | Chi-square with a permutation p value |

The five p values are Holm-corrected together.

**Spatial simulation (`/models#simulation`).** [`src/lib/streamAutomaton.ts`](../nahalwatch-app/src/lib/streamAutomaton.ts) is a
60 × 7 cellular automaton: every cell is updated from its neighbors by flow, cross-stream mixing, first-order decay and a
local source or dilution, calibrated so the measured station medians (2010 onward) stay steady. The spill level is the 95th percentile
measured at the station. Flow speed, decay rate, spill duration and restoration are assumptions, adjustable on the page.

Limits of the simulation:

- The base scenario is steady by construction (calibration), so it does not validate the model.
- The calibration compensates for the decay rate: the rate changes how far a spill travels, not the usual level.
- Decay rates in the literature range from about 0.06 to 6 per day (Petersen & Hubbart, 2020). The default, 0.35, is a
  cautious choice in which bacteria survive long. The page shows a sensitivity table over decay and flow speed.
- Distances are straight lines, so real travel times are longer. Stations closer than one cell are merged.
- The first-order upwind flow step adds some numerical diffusion.

---

## Which library computes what

| What | Library | Where |
|---|---|---|
| Statistical tests, PCA, regression, Moran's I | None, our own code with the formula above each function | [`src/lib/stats/`](../nahalwatch-app/src/lib/stats) |
| Logistic growth, Lotka–Volterra (Runge–Kutta), seasonal model | None, our own code | [`src/lib/models.ts`](../nahalwatch-app/src/lib/models.ts) |
| Spatial simulation (cellular automaton) | None, our own code | [`src/lib/streamAutomaton.ts`](../nahalwatch-app/src/lib/streamAutomaton.ts) |
| Independent check of the statistics | NumPy, SciPy (Python) | [`scripts/verify_stats.py`](../nahalwatch-app/scripts/verify_stats.py) |
| Reading the spreadsheets | SheetJS (`xlsx`) | `scripts/build-data.mjs`, `scripts/build-bathing.mjs` |
| Drawing charts (no calculation) | Recharts | `src/components/` |
| Map | Leaflet, react-leaflet | `src/components/Map/` |

`npm run verify-stats` recomputes the test statistics, the PCA eigenvalues and the regression in Python from the same input, and prints
both results side by side. Permutation p values and the cross-validation are not repeated, because they depend on random numbers. Mann–Whitney, Holm, Spearman,
the effect sizes, the PCA loadings and the regression p values are not part of this script either.

---

## Repository structure

```
NahalWatch/
├── README.md                        ← project overview
├── documentation/                   ← this guide, the poster, screenshots, station-locations.xlsx
└── nahalwatch-app/                  ← Next.js application (PWA)
    ├── data/
    │   ├── raw/                     — the official monitoring spreadsheet and the Ministry of Health bathing-site file
    │   ├── official/                — Water Authority station list (ITM)
    │   ├── bathing-sites.json       — bathing sites: sampling point → official map location
    │   └── station-coords*.json     — official and estimated station locations
    ├── scripts/                     — data pipeline (Excel → JSON), papers corpus (PDF → JSON), icons
    ├── public/
    │   ├── data/                    — generated station index, per-station history, bathing sites, papers.json
    │   ├── papers/                  — the five research papers (PDF) for "Ask the papers"
    │   └── sw.js                    — service worker (offline)
    └── src/
        ├── app/                     — pages: map, streams (+ recent samples), station, bathing site, analysis, models, about; api/ask (RAG);
        │                              error / not-found pages, sitemap.xml, robots.txt
        ├── components/              — Map, Station, Bathing, Streams, Analysis, Models, PapersChat, Shell, ui
        ├── hooks/                   — client-only React hooks: today's date, station history, theme, region
        └── lib/                     — traffic-light rules, ecological models, data modules, RAG search
                                       (no React here, so server components can import it)
```

Conventions for working in the code (type scale, colors, server vs. client components) are in
[`nahalwatch-app/AGENTS.md`](../nahalwatch-app/AGENTS.md).

---

## Tech stack

- **Next.js 16** (App Router: static pages, server components, one API route) + **React 19** + TypeScript + **Tailwind CSS 4**
- **Leaflet** + **OpenStreetMap** — interactive map (Esri imagery for the satellite layer)
- **Recharts** — history, seasonality and model charts
- **SheetJS (`xlsx`)** — spreadsheet import and the locations sheet
- **BM25** (own implementation) — in-browser retrieval for "Ask the papers"; **Gemini API** (optional) for written answers
- **Vitest** — unit tests for the traffic-light rules, the models, the RAG search and the type scale
- **Vercel** — hosting, at [nahal-watch.vercel.app](https://nahal-watch.vercel.app)

No accounts: the data is pre-built into static JSON, so pages load fast and work offline. The only server
code is the optional `/api/ask` route that writes answers in "Ask the papers".

---

## Development and maintenance

1. **Install and run** (from `nahalwatch-app/`):
   ```bash
   npm install
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

2. **Update the data** when a new spreadsheet is published:
   1. In `nahalwatch-app/data/raw/`, replace the old file with the new one. Keep the start of the name:
      `streams-….xlsx` (stream monitoring, data.gov.il) or `moh-bathing-….xlsx` (bathing sites, Ministry of Health).
   2. Double-click `nahalwatch-app/update-data.bat`, or run `npm run update-data`. It rebuilds the stations, the bathing
      sites and the statistics, rewrites [`documentation/station-locations.xlsx`](station-locations.xlsx), and runs the tests.
   3. Read the output. A test fails if the new data no longer supports the conclusions written on the analysis page
      (fix the text). A line that starts with `!` names a new bathing site: the spreadsheet has no coordinates, so add
      its location to `data/bathing-sites.json`.
   4. Commit and publish. The live site changes only after that.

3. **Written answers in "Ask the papers"** (optional): copy `nahalwatch-app/.env.example` to `.env.local` and set
   `GEMINI_API_KEY` (a free key from Google AI Studio). On Vercel, add it under Project → Settings → Environment Variables
   and redeploy (the choice is made at build time). The key stays on the server. Without it the chat shows the retrieved
   quotes only and never calls the server; with a bad key or a Gemini error it falls back to quotes only.

4. **Check everything** (lint + tests + production build):
   ```bash
   npm run verify
   ```

5. **Rebuild the poster** from the repository root:
   ```bash
   python documentation/poster/build_poster.py
   ```
