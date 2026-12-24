<div align="center">

<img src="nahalwatch-app/public/icons/icon-192.png" alt="NahalWatch app icon" width="96" height="96" />

# NahalWatch

### Is the stream safe to swim in today?

A traffic-light map of Israel's streams, built from 30 years of official monitoring samples.<br/>
Every warning names the parameter, the measured value and the official limit it crossed.

### [🌐 nahal-watch.vercel.app](https://nahal-watch.vercel.app)

[![Status](https://img.shields.io/badge/status-student_project_·_live-2ea44f?style=flat-square)](https://nahal-watch.vercel.app)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable_·_offline-5A0FC8?style=flat-square&logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-91_tests-6E9F18?style=flat-square&logo=vitest&logoColor=white)

<br/>

<img src="documentation/screenshots/phone-map.jpg" width="230" alt="Traffic-light map of the Upper Jordan sources by Kfar Blum and Amir" />
&nbsp;
<img src="documentation/screenshots/phone-station.jpg" width="230" alt="Station page: a red warning that lists every official limit crossed" />
&nbsp;
<img src="documentation/screenshots/phone-streams.jpg" width="230" alt="Streams tab: every station grouped by stream" />

</div>

> **This is a student academic project.** The traffic light is computed from the latest sample in an official
> dataset and does not replace current notices from the Ministry of Health or the Nature and Parks Authority.
> On-site "no bathing" signs always take precedence.

## What it does

NahalWatch is a public, no-login web app that answers one question for hikers and families in Israel:
**can I go into the water at this stream today?** It turns **6,545 field and lab samples from 214 monitoring
stations (1995–2025)** into a green / amber / red map.

- **Traffic-light map and stream list** — every station on a map of Israel or grouped by stream, filtered by region and status.
- **"Why is it red?"** — every amber or red station lists each exceeded parameter, its measured value, the official limit and its source, e.g. *"Fecal coliforms: 950 cfu/100 ml, above the 400 limit (Ministry of Health)"*.
- **Station pages** — the answer first, then a 3-day bacteria forecast, the latest lab values, a history chart with the limits drawn in, and navigation with Waze.
- **Ecological models** — logistic growth, a Lotka–Volterra bacteria/grazer simulator, monthly seasonality, and a "model vs. field" backtest on real data.
- **Data analysis** — a dashboard by region, PCA with a biplot, five statistical tests and a regression model, computed from the full dataset.
- **Spatial simulation** — a cellular automaton of bacteria moving down a stream, in three scenarios: baseline, sewage spill and recovery.
- **Ask the papers** — a chat that answers research questions from five scientific papers, with the exact quotes, page links and APA citations.
- **Installs on a phone** — Safari: Share → *Add to Home Screen*; Chrome: ⋮ → *Install app*. Keeps working with weak reception.

## How the traffic light works

| Color | When |
|---|---|
| 🟢 **Green** | Every measured parameter is within the official limits |
| 🟡 **Amber** | Fecal coliforms 200–400 /100 ml, **or** a parameter above the Inbar *monthly-average* value |
| 🔴 **Red** | Fecal coliforms above 400 /100 ml, **or** a parameter above the Inbar *maximum* value, **or** dissolved oxygen below 3 mg/l / pH outside 7–8.5 |

Parameters without an official limit are shown but never change the color.

**Sources**
1. Ministry of Health, Environmental Health Department — *2024 Activity Report, Water Quality* (May 2025): streams with public water contact, up to 400 fecal coliforms per 100 ml.
2. Ministry of Health, Chief Engineer's guidelines (10 March 2010) — seasonal geometric mean up to 200, maximum 400.
3. *Public Health Regulations (Effluent Quality Standards and Rules for Sewage Treatment), 2010* ("Inbar regulations"), First Schedule — quality required for discharge to streams.

All limits live in one place: [`nahalwatch-app/src/lib/quality.ts`](nahalwatch-app/src/lib/quality.ts).

## Ask the papers

A chat (floating button on every page) that answers research questions from five open-access papers.
It finds the most relevant passages in the browser and always shows them word for word, each with the paper,
the page, a link that opens the PDF at that page, and the APA citation. When the deployment has a Gemini key,
it also writes a short answer from those quotes only, citing them as [1], [2].

| # | Paper |
|---|---|
| 1 | Dadon, Y., Haas, E. J., Kaliner, E., Anis, E., Singer, S. R., Atiya-Nasagi, Y., ... & Moran-Gilad, J. (2018). Outbreak of human leptospirosis linked to contaminated water bodies in Northern Israel, June to August 2018. *Eurosurveillance, 23*(38), 1800486. |
| 2 | Kistemann, T., Claßen, T., Koch, C., Dangendorf, F., Fischeder, R., Gebel, J., ... & Exner, M. (2002). Microbial load of drinking water reservoir tributaries during extreme rainfall and runoff. *Applied and environmental microbiology, 68*(5), 2188-2197. |
| 3 | Tornevi, A., Bergstedt, O., & Forsberg, B. (2014). Precipitation effects on microbial pollution in a river: lag structures and seasonal effect modification. *PloS one, 9*(5), e98546. |
| 4 | Rochelle-Newall, E., Nguyen, T. M. H., Le, T. P. Q., Sengtaheuanghoung, O., & Ribolzi, O. (2015). A short review of fecal indicator bacteria in tropical aquatic ecosystems: knowledge gaps and future directions. *Frontiers in microbiology, 6*, 308. |
| 5 | Petersen, F., & Hubbart, J. A. (2020). Physical factors impacting the survival and occurrence of Escherichia coli in secondary habitats. *Water, 12*(6), 1796. |

How the search and the written answers work, step by step: [technical guide](documentation/technical-guide.md#ask-the-papers-rag-in-depth).

## Data

| Data | Source (data.gov.il) | Updated |
|---|---|---|
| Stream samples | Ministry of Environmental Protection — raw stream monitoring results (`stream-monitoring`): 6,545 samples, 1995–2025 | Sampled twice a year (spring and autumn) |
| Official station coordinates | Water Authority — list of hydrometric stations (`hydro_station`), ITM grid | Rarely changes |

46 stations are placed at the matching Water Authority station (same bridge or spring), and the rest are
estimated from the station name. The full name ↔ coordinate table is in
[`documentation/station-locations.xlsx`](documentation/station-locations.xlsx).

## Run it locally

```bash
cd nahalwatch-app
npm install
npm run dev        # http://localhost:3000
npm run verify     # lint + tests + production build
```

Written answers in "Ask the papers" are optional and need a Gemini key. Setup, updating the data, the
repository structure and the tech stack are in the [technical guide](documentation/technical-guide.md).

## Team and course

| | |
|---|---|
| Team | [Adi Peled](https://github.com/adipeled1) · [Shaked Malul](https://github.com/shakedm341-lang) · [Or Orbach](https://github.com/ororbach) |
| Advisor | Dr. Naomi Unkelos-Shpigel |
| Course | Ecological Modeling Systems Lab (61982) |
| Institution | Braude College of Engineering, Karmiel — Department of Software Engineering |
