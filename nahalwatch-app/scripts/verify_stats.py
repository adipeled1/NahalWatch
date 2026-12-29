"""Recomputes the main results of the analysis page with NumPy and SciPy, and compares them with the app.

The app's statistics are our own TypeScript code (src/lib/stats/). This script is an independent check:
it takes the same input data, uses the standard Python libraries, and prints both results side by side.

Libraries: numpy, scipy   (pip install numpy scipy)

Run from the nahalwatch-app folder:
    npm run verify-stats
which is the same as:
    npm run analysis -- --export data      writes data/analysis-inputs.json, the input of every test
    python scripts/verify_stats.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import stats

APP = Path(__file__).resolve().parent.parent
inputs = json.loads((APP / "data" / "analysis-inputs.json").read_text(encoding="utf-8"))
results = json.loads((APP / "public" / "data" / "analysis.json").read_text(encoding="utf-8"))
tests = results["tests"]
all_match = True


def compare(name, app_value, python_value, tolerance):
    """Prints one line. `tolerance` is half a unit of the last digit that analysis.json keeps."""
    global all_match
    matches = abs(app_value - python_value) <= tolerance
    all_match = all_match and matches
    print(f"{'OK  ' if matches else 'DIFF'} {name:<42} app = {app_value:<12.6g} python = {python_value:.6g}")


print("Hypothesis 1: regions (Kruskal-Wallis)")
h, p = stats.kruskal(*inputs["levelsByRegion"])
compare("H", tests["region"]["h"], h, 0.0051)
compare("p", tests["region"]["p"], p, 1e-9)
h, p = stats.kruskal(*inputs["streamLevelsByRegion"])
compare("H, one value per stream", tests["region"]["perStream"]["h"], h, 0.0051)
compare("p, one value per stream", tests["region"]["perStream"]["p"], p, 1e-9)

print("\nHypothesis 2: nearby stations (Moran's I)")
levels = np.array(inputs["levels"])
z = levels - levels.mean()
neighbor_means = np.array([z[neighbors].mean() for neighbors in inputs["neighborIndexes"]])
compare("I", tests["moran"]["i"], (z * neighbor_means).sum() / (z**2).sum(), 0.00051)

print("\nHypothesis 3: autumn and spring (Wilcoxon)")
differences = np.round(inputs["seasonDifferences"], 9)
wilcoxon = stats.wilcoxon(differences, correction=False, method="asymptotic")
compare("W", tests["season"]["w"], wilcoxon.statistic, 1e-9)
compare("p", tests["season"]["p"], wilcoxon.pvalue, 1e-9)

print("\nPCA (eigenvalues of the correlation matrix)")
correlations = np.corrcoef(np.array(inputs["pcaMatrix"]), rowvar=False)
eigenvalues = np.linalg.eigvalsh(correlations)[::-1]
for i in range(results["pca"]["kept"]):
    compare(f"eigenvalue {i + 1}", results["pca"]["eigen"][i], eigenvalues[i], 0.00051)

print("\nHypothesis 4: regression with errors clustered by station")
y = np.array(inputs["response"])
predictors = np.array(inputs["predictors"])
x = np.column_stack([np.ones(len(y)), predictors])
n, k = x.shape
inverse = np.linalg.inv(x.T @ x)
beta = inverse @ x.T @ y
residuals = y - x @ beta

station_of_row = np.array(inputs["stationOfRow"])
station_ids = np.unique(station_of_row)
groups = len(station_ids)
middle = np.zeros((k, k))
for station in station_ids:
    rows = station_of_row == station
    score = x[rows].T @ residuals[rows]
    middle += np.outer(score, score)
correction = groups / (groups - 1) * (n - 1) / (n - k)
covariance = correction * inverse @ middle @ inverse
standard_errors = np.sqrt(np.diag(covariance))

for i, coefficient in enumerate(tests["pcs"]["coef"]):
    compare(f"b  {coefficient['name']}", coefficient["b"], beta[i], 0.00051)
    compare(f"SE {coefficient['name']}", coefficient["se"], standard_errors[i], 0.00051)
r2 = 1 - (residuals**2).sum() / ((y - y.mean()) ** 2).sum()
compare("R squared", tests["pcs"]["r2"], r2, 0.00051)
tested = [column + 1 for column in inputs["componentColumns"]]  # column 0 is the intercept
b = beta[tested]
f = b @ np.linalg.inv(covariance[np.ix_(tested, tested)]) @ b / len(tested)
compare("F of the PCA components", tests["pcs"]["f"], f, 0.0051)

print("\nHypothesis 5: traffic light and region (chi-square)")
chi_square, _, degrees_of_freedom, _ = stats.chi2_contingency(inputs["colorTable"], correction=False)
compare("chi-square", tests["status"]["x2"], chi_square, 0.0051)
compare("degrees of freedom", tests["status"]["df"], degrees_of_freedom, 0)

print("\nNot repeated here:")
print("- p values from random permutations, and the cross-validation: they depend on the random numbers.")
print("- Mann-Whitney pairs, Holm's correction, effect sizes, Spearman, the PCA loadings,")
print("  and the p values of the regression.")
print("\nAll results match." if all_match else "\nSome results DIFFER.")
sys.exit(0 if all_match else 1)
