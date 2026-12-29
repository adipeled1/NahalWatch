// Runs the statistics of the analysis page (/analysis), and prepares the stream profiles of the spatial
// simulation (/models). Reads public/data and writes public/data/analysis.json.
//
// Run with `npm run analysis` after `npm run data`. Needs Node 22.18+ / 24 (imports .ts files directly).
//
// LIBRARIES: none for the statistics. The formulas are our own code in src/lib/stats/ and the simulation
// is src/lib/streamAutomaton.ts. scripts/verify_stats.py checks the results with SciPy and NumPy.
//
// Order of this file: 1. cleaning  2. dashboard  3. PCA  4. the five hypotheses  5. simulation  6. output
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// The app's TypeScript modules import each other without a file extension ('./params'); Node needs one.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const {
  chiSquarePermutationP, chiSquareTest, clusteredRegression, crossValidatedR2, holm, kruskalWallis, mannWhitney,
  mean, median, moransI, pca, pearson, quantile, seededRandom, spearman, sum, sumOfSquares, wilcoxon,
} = await import('../src/lib/stats.ts');
const { assess, severityOf, FCOLI_RULE, RULES } = await import('../src/lib/quality.ts');
const { distanceKm } = await import('../src/lib/geo.ts');
const { simulate, summarize } = await import('../src/lib/streamAutomaton.ts');

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));

const REGIONS = ['north', 'center', 'south'];
const FCOLI_LIMIT = FCOLI_RULE.dangerAbove;
const PERMUTATIONS = 9999;

const round = (value, digits = 3) => Number(value.toFixed(digits));
const fourDigits = (value) => Number(value.toPrecision(4));
const groupBy = (items, getKey) => [...Map.groupBy(items, getKey).entries()];
const fcoliOf = (sample) => sample.values.Fcoli;
const logFcoliOf = (sample) => Math.log10(sample.values.Fcoli);

// ── 1. Cleaning ──────────────────────────────────────────────────────────
// Physically impossible readings are dropped (typing errors in the source, e.g. pH 803).
// Values of 0 or less are dropped too: they have no logarithm. "<x" readings count as x.
const PLAUSIBLE_RANGE = { pH: [0, 14], Temp: [0, 45], Do: [0, 25] };
const PCA_VARIABLES = ['BODt', 'CODt', 'TSS105', 'NH4', 'TKN', 'Ntot', 'NO2', 'NO3', 'Ptot', 'Cl'];
const ANALYZED_VARIABLES = ['Fcoli', ...PCA_VARIABLES, 'Temp', 'pH', 'Do'];

function isPlausible(key, value) {
  if (value == null) return false;
  const [min, max] = PLAUSIBLE_RANGE[key] ?? [0, Infinity];
  return value > min && value <= max;
}

/** Sampling is done mostly in spring and autumn, so only these two seasons are compared. */
function seasonOf(month) {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 9 && month <= 11) return 'autumn';
  return null;
}

const stations = readJson('stations.json');
const samples = [];
let droppedValues = 0;
for (const station of stations) {
  for (const raw of readJson(`series/${station.id}.json`)) {
    const values = {};
    for (const [key, value] of Object.entries(raw.v)) {
      if (isPlausible(key, value)) values[key] = value;
      else if (ANALYZED_VARIABLES.includes(key)) droppedValues++;
    }
    const year = Number(raw.d.slice(0, 4));
    const month = Number(raw.d.slice(5, 7));
    samples.push({ station, year, season: seasonOf(month), values });
  }
}
const samplesWithFcoli = samples.filter((sample) => sample.values.Fcoli != null);
const lastYear = Math.max(...samples.map((sample) => sample.year));

// ── 2. Dashboard ─────────────────────────────────────────────────────────
const RECENT_FROM = lastYear - 4;
const MIN_SAMPLES_PER_YEAR = 20;
const MIN_SAMPLES_PER_PARAMETER = 30;
const MIN_SAMPLES_PER_STREAM = 10;

/** Number of samples, their median, and the share above the bathing limit. */
function summarizeFcoli(list) {
  if (!list.length) return { n: 0, median: null, above: null };
  const aboveLimit = list.filter((sample) => fcoliOf(sample) > FCOLI_LIMIT).length;
  return {
    n: list.length,
    median: fourDigits(median(list.map(fcoliOf))),
    above: round(aboveLimit / list.length),
  };
}

/** How often each regulated parameter was over its official limit in the recent years. */
function limitsCrossed(regionSamples) {
  const recent = regionSamples.filter((sample) => sample.year >= RECENT_FROM);
  const result = [];
  for (const { key } of RULES) {
    const values = recent.map((sample) => sample.values[key]).filter((value) => value != null);
    if (values.length < MIN_SAMPLES_PER_PARAMETER) continue;
    const overLimit = values.filter((value) => severityOf(key, value) === 'danger').length;
    result.push({ key, n: values.length, share: round(overLimit / values.length) });
  }
  return result.sort((a, b) => b.share - a.share);
}

function buildDashboard(region) {
  const inRegion = (sample) => region === 'all' || sample.station.region === region;
  const regionSamples = samples.filter(inRegion);
  const withFcoli = samplesWithFcoli.filter(inRegion);
  const recent = withFcoli.filter((sample) => sample.year >= RECENT_FROM);
  const recentSummary = summarizeFcoli(recent);

  const years = groupBy(withFcoli, (sample) => sample.year)
    .filter(([, list]) => list.length >= MIN_SAMPLES_PER_YEAR)
    .map(([year, list]) => ({ year, ...summarizeFcoli(list) }))
    .sort((a, b) => a.year - b.year);

  const streams = groupBy(recent, (sample) => sample.station.stream)
    .filter(([, list]) => list.length >= MIN_SAMPLES_PER_STREAM)
    .map(([stream, list]) => ({ stream, ...summarizeFcoli(list) }))
    .sort((a, b) => b.median - a.median);

  return {
    samples: regionSamples.length,
    stations: new Set(regionSamples.map((sample) => sample.station.id)).size,
    recentN: recentSummary.n,
    recentMedian: recentSummary.median,
    recentAbove: recentSummary.above,
    years,
    params: limitsCrossed(regionSamples),
    streams,
  };
}

const seasons = REGIONS.map((region) => {
  const inRegion = samplesWithFcoli.filter((sample) => sample.station.region === region);
  const spring = summarizeFcoli(inRegion.filter((sample) => sample.season === 'spring'));
  const autumn = summarizeFcoli(inRegion.filter((sample) => sample.season === 'autumn'));
  return { region, spring: spring.median, springN: spring.n, autumn: autumn.median, autumnN: autumn.n };
});

// ── 3. PCA ───────────────────────────────────────────────────────────────
// The variables are converted to log10, because concentrations are very skewed.
// Fecal coliforms stay out: they are what the components are later used to explain.
const completeSamples = samplesWithFcoli.filter((sample) =>
  PCA_VARIABLES.every((key) => sample.values[key] != null),
);
const logMatrix = (variables) =>
  completeSamples.map((sample) => variables.map((key) => Math.log10(sample.values[key])));

const pcaResult = pca(logMatrix(PCA_VARIABLES));
// Kaiser's rule: keep the components that explain more than one original variable does.
const keptComponents = pcaResult.eigenvalues.filter((eigenvalue) => eigenvalue > 1).length;

// Robustness: Ntot ≈ TKN + NO3 + NO2, and TKN includes NH4. Is PC1 just nitrogen counted three times?
// Repeat the PCA without Ntot and TKN, and correlate PC1 and PC2 with their best match in the new PCA.
const reducedVariables = PCA_VARIABLES.filter((key) => key !== 'Ntot' && key !== 'TKN');
const reducedPca = pca(logMatrix(reducedVariables));
const scoresOf = (result, component) => result.scores.map((row) => row[component]);
const robustness = [0, 1].map((component) => {
  const correlations = [0, 1, 2].map((other) =>
    Math.abs(pearson(scoresOf(pcaResult, component), scoresOf(reducedPca, other))),
  );
  return Math.max(...correlations);
});

// One point per station in the biplot: the mean score of its samples.
const samplesWithScores = completeSamples.map((sample, i) => ({ sample, scores: pcaResult.scores[i] }));
const biplotPoints = groupBy(samplesWithScores, ({ sample }) => sample.station).map(([station, list]) => ({
  id: station.id,
  name: station.name,
  stream: station.stream,
  region: station.region,
  n: list.length,
  pc1: round(mean(list.map(({ scores }) => scores[0]))),
  pc2: round(mean(list.map(({ scores }) => scores[1]))),
  fcoli: fourDigits(median(list.map(({ sample }) => fcoliOf(sample)))),
}));

// ── 4. Hypotheses ────────────────────────────────────────────────────────
// Hypotheses 1 and 2 use one value per station: the median of its log10 values. Otherwise a station that
// was sampled 180 times would count 180 times.
const MIN_SAMPLES_PER_STATION = 3;
const stationLevels = groupBy(samplesWithFcoli, (sample) => sample.station)
  .filter(([, list]) => list.length >= MIN_SAMPLES_PER_STATION)
  .map(([station, list]) => ({ station, level: median(list.map(logFcoliOf)) }));

// Hypothesis 1: the regions differ. Kruskal–Wallis, then Mann–Whitney between every two regions.
const levelsByRegion = REGIONS.map((region) =>
  stationLevels.filter(({ station }) => station.region === region).map(({ level }) => level),
);
const regionTest = kruskalWallis(levelsByRegion);
const regionPairs = [[0, 1], [0, 2], [1, 2]];
const regionPairsP = holm(regionPairs.map(([a, b]) => mannWhitney(levelsByRegion[a], levelsByRegion[b]).p));

// The test assumes independent values, but stations of one stream resemble each other. So we repeat it
// with one value per stream (the median of its stations) and check that the conclusion holds.
const streamLevelsByRegion = REGIONS.map((region) => {
  const inRegion = stationLevels.filter(({ station }) => station.region === region);
  return groupBy(inRegion, ({ station }) => station.stream)
    .map(([, list]) => median(list.map(({ level }) => level)));
});
const regionTestPerStream = kruskalWallis(streamLevelsByRegion);

// Hypothesis 2: nearby stations are alike. Moran's I with the 5 nearest stations as neighbors.
const NEIGHBOR_COUNT = 5;
const nearestStations = stationLevels.map((from, fromIndex) =>
  stationLevels
    .map((to, index) => ({ index, km: distanceKm(from.station, to.station) }))
    .filter(({ index }) => index !== fromIndex)
    .sort((a, b) => a.km - b.km)
    .slice(0, NEIGHBOR_COUNT),
);
const neighborIndexes = nearestStations.map((list) => list.map(({ index }) => index));
const levels = stationLevels.map(({ level }) => level);
const moran = moransI(levels, neighborIndexes, PERMUTATIONS, seededRandom(1));

// The same after removing the regional means: is there clustering inside the regions as well?
const regionMeans = Object.fromEntries(REGIONS.map((region, i) => [region, mean(levelsByRegion[i])]));
const levelsWithinRegion = stationLevels.map(({ station, level }) => level - regionMeans[station.region]);
const moranWithinRegions = moransI(levelsWithinRegion, neighborIndexes, PERMUTATIONS, seededRandom(2));

// How well does location alone predict? Predict each station by the mean of its 5 nearest stations.
const predictionErrors = levels.map((level, i) => {
  const predicted = mean(neighborIndexes[i].map((neighbor) => levels[neighbor]));
  return level - predicted;
});
const neighborsR2 = 1 - sum(predictionErrors.map((error) => error ** 2)) / sumOfSquares(levels);

// Hypothesis 3: autumn differs from spring. Wilcoxon on pairs: each station against itself.
const seasonDifferences = [];
for (const [, list] of groupBy(samplesWithFcoli, (sample) => sample.station)) {
  const spring = list.filter((sample) => sample.season === 'spring').map(logFcoliOf);
  const autumn = list.filter((sample) => sample.season === 'autumn').map(logFcoliOf);
  if (spring.length >= MIN_SAMPLES_PER_STATION && autumn.length >= MIN_SAMPLES_PER_STATION) {
    seasonDifferences.push(median(autumn) - median(spring));
  }
}
const seasonTest = wilcoxon(seasonDifferences);
// A difference of logs is the log of a ratio, so 10^difference = "autumn is x times spring".
const autumnToSpringRatio = 10 ** median(seasonDifferences);

// Hypothesis 4: the chemistry (PCA components) explains the coliforms. Multiple regression:
//   log10(Fcoli) = b0 + b1·PC1 + b2·PC2 + b3·PC3 + autumn + center + south + decade
// autumn, center and south are 0/1 variables, compared with spring and with the north.
const COMPONENT_COLUMNS = Array.from({ length: keptComponents }, (_, i) => i);
const CONTROL_COLUMNS = [0, 1, 2, 3].map((i) => keptComponents + i);
const COEFFICIENT_NAMES = [
  'intercept', ...COMPONENT_COLUMNS.map((i) => `PC${i + 1}`), 'autumn', 'center', 'south', 'decade',
];
const regressionSamples = samplesWithScores.filter(({ sample }) => sample.season != null);
const predictors = regressionSamples.map(({ sample, scores }) => [
  ...scores.slice(0, keptComponents),
  sample.season === 'autumn' ? 1 : 0,
  sample.station.region === 'center' ? 1 : 0,
  sample.station.region === 'south' ? 1 : 0,
  (sample.year - 2010) / 10,
]);
const response = regressionSamples.map(({ sample }) => logFcoliOf(sample));
const stationOfRow = regressionSamples.map(({ sample }) => sample.station.id);
const regression = clusteredRegression(predictors, response, stationOfRow, COMPONENT_COLUMNS);

// Prediction of stations the regression has not seen, with and without the components (same samples).
// The components themselves come from the PCA of all the stations, including the ones left out. The PCA
// never sees the coliforms, and repeating it inside every fold gave the same R² (0.446 both ways, the
// mean of 30 random divisions into folds).
const CV_FOLDS = 10;
function crossValidate(columns) {
  const chosen = predictors.map((row) => columns.map((column) => row[column]));
  return crossValidatedR2(chosen, response, stationOfRow, CV_FOLDS, seededRandom(4));
}
const cvR2 = crossValidate([...COMPONENT_COLUMNS, ...CONTROL_COLUMNS]);
const cvR2WithoutComponents = crossValidate(CONTROL_COLUMNS);

// Hypothesis 5: the traffic-light color depends on the region. Chi-square on the latest sample of each
// station. Some expected counts are below 5, so p comes from permutations.
const COLORS = ['safe', 'caution', 'danger'];
const colorTable = REGIONS.map((region) => COLORS.map((color) =>
  stations.filter((station) => station.region === region && assess(station.latest).status === color).length,
));
const colorTest = chiSquareTest(colorTable);
const colorTestP = chiSquarePermutationP(colorTable, PERMUTATIONS, seededRandom(3));

// Holm's correction over the five hypotheses.
const [regionP, moranP, seasonP, componentsP, colorP] = holm([
  regionTest.p, moran.p, seasonTest.p, regression.joint.p, colorTestP,
]);

// Temperature, pH and oxygen were measured in fewer samples, so each is checked on its own (Spearman).
const physical = ['Temp', 'pH', 'Do'].map((key) => {
  const measured = samplesWithFcoli.filter((sample) => sample.values[key] != null);
  const rho = spearman(measured.map((sample) => sample.values[key]), measured.map(fcoliOf));
  return { key, n: measured.length, rho: round(rho) };
});

// ── 5. Spatial simulation ────────────────────────────────────────────────
// Main-channel stations in downstream order, set by hand from station names and coordinates.
// Tributary mouths and drainage canals are left out. Distances are straight lines between stations.
const PROFILE_FROM = 2010;
const MIN_STATION_DISTANCE_KM = 0.1;
const STREAMS = [
  {
    key: 'jordan', name: 'ירדן תחתון', spillAt: 's540',
    ids: ['s531', 's533', 's534', 's536', 's535', 's538', 's539', 's540', 's541', 's543', 's542', 's544', 's545'],
  },
  { key: 'harod', name: 'נחל חרוד', spillAt: 's577', ids: ['s572', 's576', 's577', 's583', 's581', 's582', 's584'] },
  { key: 'kishon', name: 'נחל קישון', spillAt: 's81', ids: ['s76', 's77', 's81', 's3622', 's3603', 's3623'] },
];

function streamProfile(ids) {
  const profile = [];
  let km = 0;
  let previous = null;
  for (const id of ids) {
    const station = stations.find((candidate) => candidate.id === id);
    // Two stations on either side of one dam share official coordinates: keep them 0.1 km apart.
    if (previous) km += Math.max(MIN_STATION_DISTANCE_KM, distanceKm(previous, station));
    previous = station;
    const values = samplesWithFcoli
      .filter((sample) => sample.station.id === id && sample.year >= PROFILE_FROM)
      .map(fcoliOf);
    profile.push({
      id,
      name: station.name,
      km: round(km, 1),
      median: fourDigits(median(values)),
      p95: fourDigits(quantile(values, 0.95)),
      n: values.length,
    });
  }
  return profile;
}

// Sensitivity analysis: the two parameters we could not measure, over the range in the literature.
// Decay per day (Petersen & Hubbart 2020): 0.07 = low value in sediment, 0.35 = our default,
// 1.5 = water in low light, 6 = water in strong light.
const SENSITIVITY_DECAY = [0.07, 0.35, 1.5, 6];
const SENSITIVITY_SPEED = [0.5, 1, 2];

function sensitivityAnalysis(profile, spillAt) {
  const spillIndex = profile.findIndex((station) => station.id === spillAt);
  const rows = [];
  for (const decay of SENSITIVITY_DECAY) {
    for (const speed of SENSITIVITY_SPEED) {
      const params = { speed, decay, spillIndex, spillFactor: 1, repairAfter: 48, restoration: 0.3 };
      const summaryOf = (scenario) =>
        summarize(profile, params, scenario, simulate(profile, params, scenario), FCOLI_LIMIT);
      rows.push({
        decay,
        speed,
        affectedKm: round(summaryOf('stress').affectedKm, 1),
        recoveryHours: summaryOf('recovery').recoveryHours,
      });
    }
  }
  return rows;
}

const streams = STREAMS.map(({ key, name, spillAt, ids }) => {
  const profile = streamProfile(ids);
  return { key, name, spillAt, stations: profile, sensitivity: sensitivityAnalysis(profile, spillAt) };
});

// ── 6. Output ────────────────────────────────────────────────────────────
const output = {
  generatedFrom: readJson('meta.json').lastSample,
  limit: FCOLI_LIMIT,
  lastYear,
  recentFrom: RECENT_FROM,
  minYearN: MIN_SAMPLES_PER_YEAR,
  dropped: droppedValues,
  dashboard: Object.fromEntries(['all', ...REGIONS].map((region) => [region, buildDashboard(region)])),
  seasons,
  pca: {
    n: completeSamples.length,
    stations: biplotPoints.length,
    vars: PCA_VARIABLES,
    kept: keptComponents,
    explained: pcaResult.explained.map((share) => round(share, 4)),
    eigen: pcaResult.eigenvalues.map((eigenvalue) => round(eigenvalue)),
    loadings: pcaResult.loadings
      .slice(0, Math.max(2, keptComponents))
      .map((component) => component.map((loading) => round(loading))),
    robustness: robustness.map((correlation) => round(correlation)),
    points: biplotPoints,
  },
  tests: {
    region: {
      h: round(regionTest.h, 2),
      df: regionTest.df,
      p: regionTest.p,
      pAdj: regionP,
      epsilon2: round(regionTest.epsilon2),
      n: regionTest.n,
      groups: REGIONS.map((region, i) => ({
        region,
        n: levelsByRegion[i].length,
        median: fourDigits(10 ** median(levelsByRegion[i])),
      })),
      pairs: regionPairs.map(([a, b], i) => ({ a: REGIONS[a], b: REGIONS[b], p: regionPairsP[i] })),
      perStream: { h: round(regionTestPerStream.h, 2), p: regionTestPerStream.p, n: regionTestPerStream.n },
    },
    moran: {
      i: round(moran.i),
      expected: round(moran.expected, 4),
      p: moran.p,
      pAdj: moranP,
      n: levels.length,
      k: NEIGHBOR_COUNT,
      perms: PERMUTATIONS,
      within: round(moranWithinRegions.i),
      withinP: moranWithinRegions.p,
      medianKm: round(median(nearestStations.flat().map(({ km }) => km)), 1),
      r2: round(neighborsR2),
    },
    season: {
      w: seasonTest.w,
      z: round(seasonTest.z, 2),
      p: seasonTest.p,
      pAdj: seasonP,
      n: seasonTest.n,
      rankBiserial: round(seasonTest.rankBiserial),
      ratio: round(autumnToSpringRatio, 2),
    },
    pcs: {
      f: round(regression.joint.f, 2),
      df1: regression.joint.df1,
      df2: regression.joint.df2,
      p: regression.joint.p,
      pAdj: componentsP,
      n: regression.n,
      stations: regression.clusters,
      r2: round(regression.r2),
      cvR2: round(cvR2),
      cvR2NoPcs: round(cvR2WithoutComponents),
      coef: regression.coefficients.map(({ b, se, t, p }, i) => ({
        name: COEFFICIENT_NAMES[i], b: round(b), se: round(se), t: round(t, 2), p,
      })),
    },
    status: {
      x2: round(colorTest.chiSquare, 2),
      df: colorTest.df,
      p: colorTestP,
      pAdj: colorP,
      n: colorTest.n,
      v: round(colorTest.cramersV),
      minExpected: round(colorTest.minExpected, 1),
      table: colorTable,
    },
  },
  physical,
  profileFrom: PROFILE_FROM,
  streams,
};
fs.writeFileSync(path.join(DATA_DIR, 'analysis.json'), JSON.stringify(output));
console.log(
  `✓ analysis.json: PCA on ${completeSamples.length} samples / ${biplotPoints.length} stations, ` +
  `${keptComponents} components kept, regression n=${regression.n}`,
);

// `npm run analysis -- --export <folder>` also writes the exact inputs of every test, for
// scripts/verify_stats.py to recompute them in Python.
const exportFlag = process.argv.indexOf('--export');
if (exportFlag > 0) {
  const inputs = {
    levelsByRegion, streamLevelsByRegion, levels, neighborIndexes, seasonDifferences, colorTable,
    pcaMatrix: logMatrix(PCA_VARIABLES), predictors, response, stationOfRow,
    componentColumns: COMPONENT_COLUMNS,
  };
  const file = path.join(process.argv[exportFlag + 1], 'analysis-inputs.json');
  fs.writeFileSync(file, JSON.stringify(inputs));
  console.log(`✓ ${file}`);
}
