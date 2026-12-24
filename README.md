<div align="center">

<img src="nahalwatch-app/public/icons/icon-192.png" alt="NahalWatch app icon" width="96" height="96" />

# NahalWatch

### What was in the water at the last test?

A traffic-light map of Israel's bathing sites and streams, built from 30 years of official samples.<br/>
Every warning names the parameter, the measured value and the official limit it crossed.

### [🌐 nahal-watch.vercel.app](https://nahal-watch.vercel.app)

[![Status](https://img.shields.io/badge/status-student_project_·_live-2ea44f?style=flat-square)](https://nahal-watch.vercel.app)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable_·_offline-5A0FC8?style=flat-square&logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-114_tests-6E9F18?style=flat-square&logo=vitest&logoColor=white)

<br/>

<img src="documentation/screenshots/phone-map.jpg" width="200" alt="Map of the bathing sites in northern Israel" />
&nbsp;
<img src="documentation/screenshots/phone-bathing.jpg" width="200" alt="Bathing-site page: the last test against the limit, and the cleaner months" />
&nbsp;
<img src="documentation/screenshots/phone-station.jpg" width="200" alt="Station page: a red warning that lists every official limit crossed" />
&nbsp;
<img src="documentation/screenshots/phone-streams.jpg" width="200" alt="Streams tab: the bathing sites grouped by stream" />

</div>

> **This is a student academic project.** The traffic light is computed from the latest sample in an official
> dataset and does not replace current notices from the Ministry of Health or the Nature and Parks Authority.
> On-site "no bathing" signs always take precedence.

## What it does

NahalWatch is a public, no-login web app that answers one question for hikers and families in Israel:
**what did the latest official sample find in this stream, and was it within the limits?** It turns two official datasets into a green / amber / red map:
**26 bathing sites** tested by the Ministry of Health (2019–2026), and **6,545 field and lab samples from 214 monitoring
stations** (1995–2025).

- **Map** — opens on the bathing sites (square signs), the places people actually swim in. One small menu switches to the monitoring stations (round pins) or to both, with filters by status and region.
- **Bathing-site pages** — the last test against the 400 limit, how often the site was over it, which months are cleaner, and a history chart since 2019. The wording is about the day of the test, with a warning when it is over a month old.
- **Streams list** — the bathing sites, every station grouped by stream, or the most recent samples.
- **"Why is it red?"** — every amber or red station lists each exceeded parameter, its measured value, the official limit and its source, e.g. *"Fecal coliforms: 950 cfu/100 ml, above the 400 limit (Ministry of Health)"*.
- **Station pages** — the verdict of the latest sample first, then the typical bacteria level for the month (or a 3-day forecast, when there is a sample from the last two weeks), the latest lab values, a history chart with the limits drawn in, and navigation with Waze.
- **Ecological models** — logistic growth, an illustrative Lotka–Volterra bacteria/grazer simulator, monthly seasonality, and a "model vs. field" backtest that is compared with a constant guess.
- **Data analysis** — a dashboard by region, PCA with a biplot, five statistical tests and a regression model, computed from the full dataset.
- **Spatial simulation** — a cellular automaton of bacteria moving down a stream, in three scenarios: baseline, sewage spill and recovery, with a sensitivity table. Low concentrations are blue and the spill is brown.
- **Ask the papers** — a chat that answers research questions from five scientific papers, with the exact quotes, page links and APA citations.
- **Installs on a phone** — Safari: Share → *Add to Home Screen*; Chrome: ⋮ → *Install app*. Keeps working with weak reception.

## How the traffic light works

| Color | When |
|---|---|
| 🟢 **Green** | Every measured parameter is within the official limits, in a sample from the last 180 days |
| ⚪ **Gray** | Fecal coliforms were not measured, **or** the sample was good but is too old to say anything about today |
| 🟡 **Amber** | Fecal coliforms 200–400 /100 ml, **or** a parameter above the Inbar *monthly-average* value |
| 🔴 **Red** | Fecal coliforms above 400 /100 ml, **or** a parameter above the Inbar *maximum* value, **or** dissolved oxygen below 3 mg/l / pH outside 7–8.5 |

Parameters without an official limit are shown but never change the color. Bathing sites are tested for bacteria only,
so only the fecal-coliform limits apply to them.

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

Written answers are optional and need a Gemini key. Setup, the repository structure and the tech stack are in the
[technical guide](documentation/technical-guide.md).

## Data

| Data | Source | Updated |
|---|---|---|
| Stream samples | Ministry of Environmental Protection — raw stream monitoring results (data.gov.il, `stream-monitoring`): 6,545 samples, 1995–2025 | Sampled twice a year (spring and autumn) |
| Bathing sites | Ministry of Health — stream sampling results and the official sampling map (gov.il): 3,052 samples at 26 sites, 2019–2026 | About every two weeks in season; the file is updated from time to time |
| Official station coordinates | Water Authority — list of hydrometric stations (data.gov.il, `hydro_station`), ITM grid | Rarely changes |

46 stations are placed at the matching Water Authority station (same bridge or spring), and the rest are
estimated from the station name. The full name ↔ coordinate table is in
[`documentation/station-locations.xlsx`](documentation/station-locations.xlsx). Bathing sites were matched by name to
the Ministry of Health map. All of them are in the north; one more active site is left out because the map has no location for it.
They are a separate layer: the forecast, PCA and statistical tests use the monitoring stations only.

### Updating the data

1. In `nahalwatch-app/data/raw/`, replace the old spreadsheet with the new one, keeping the start of its name
   (`streams-….xlsx` or `moh-bathing-….xlsx`).
2. On Windows, double-click `nahalwatch-app/update-data.bat`; anywhere else, run `npm run update-data` in `nahalwatch-app/`.
   It rebuilds all the site's data and runs the tests.
3. Commit and publish. A new bathing site also needs its location added by hand: the script prints which one.

## Team and course

| | |
|---|---|
| Team | [Adi Peled](https://github.com/adipeled1) · [Shaked Malul](https://github.com/shakedm341-lang) · [Or Orbach](https://github.com/ororbach) |
| Advisor | Dr. Naomi Unkelos-Shpigel |
| Course | Ecological Modeling Systems Lab (61982) |
| Institution | Braude College of Engineering, Karmiel — Department of Software Engineering |
