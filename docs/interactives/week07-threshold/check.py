"""Compare the Week 7 threshold page with scikit-learn and with Lab 7's cost rule.

Run from this folder (needs node):
    uv run --no-project --with scikit-learn --with pandas python check.py

For every threshold from 0.00 to 1.00 it compares the page's confusion counts, precision and
recall with scikit-learn, and its cost with Lab 7's cost_per_100 for cost ratios 1 to 10. Then it
compares the cheapest threshold, with and without a staff limit, with pandas' idxmin as in Lab 7.
"""

import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, precision_score, recall_score

HERE = Path(__file__).parent
RATIOS = range(1, 11)
CAPACITIES = range(5, 101, 5)

DUMP = r"""
import * as m from "./model.mjs";
const out = { people: m.PEOPLE, grid: m.GRID, confusion: m.GRID.map(m.confusion), cost: {}, cheapest: {}, capacity: {} };
for (let r = 1; r <= 10; r++) {
  out.cost[r] = m.GRID.map((t) => m.cost(t, r));
  for (let c = 5; c <= 100; c += 5) out.cheapest[`${r},${c}`] = m.cheapest(r, c).t;
}
for (let c = 5; c <= 100; c += 5) out.capacity[c] = m.capacityThreshold(c);
console.log(JSON.stringify(out));
"""

page = json.loads(subprocess.run(["node", "--input-type=module", "-e", DUMP], cwd=HERE, capture_output=True, text=True, check=True).stdout)
people = pd.DataFrame(page["people"])
y, chance = people["over_50k"].to_numpy(), people["chance"].to_numpy()
THRESHOLDS = np.round(np.arange(0, 1.001, 0.01), 2)
problems = 0


def report(what, page_value, expected):
    global problems
    if not np.isclose(page_value if page_value is not None else np.nan, expected, equal_nan=True):
        problems += 1
        print(f"DIFFERENT  {what}: page {page_value}, expected {expected}")


def cost_per_100(truth, chance, threshold, ratio):
    """Lab 7's cost_per_100, with the 3 made a setting."""
    flagged = chance >= threshold
    misses = ((truth == 1) & ~flagged).sum()
    false_alarms = ((truth == 0) & flagged).sum()
    return 100 * (ratio * misses + false_alarms) / len(truth)


for i, t in enumerate(THRESHOLDS):
    flagged = (chance >= t).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, flagged, labels=[0, 1]).ravel()
    c = page["confusion"][i]
    for name, expected in [("found", tp), ("falseAlarms", fp), ("misses", fn), ("leftAlone", tn)]:
        report(f"{name} at {t}", c[name], expected)
    report(f"precision at {t}", c["precision"], precision_score(y, flagged, zero_division=np.nan))
    report(f"recall at {t}", c["recall"], recall_score(y, flagged))
    for r in RATIOS:
        report(f"cost at {t}, ratio {r}", page["cost"][str(r)][i], cost_per_100(y, chance, t, r))

flagged_count = pd.Series({t: (chance >= t).sum() for t in THRESHOLDS})
for r in RATIOS:
    costs = pd.Series({t: cost_per_100(y, chance, t, r) for t in THRESHOLDS})
    for cap in CAPACITIES:
        report(f"cheapest, ratio {r}, capacity {cap}", page["cheapest"][f"{r},{cap}"], costs[flagged_count <= cap].idxmin())
for cap in CAPACITIES:
    report(f"capacity threshold {cap}", page["capacity"][str(cap)], flagged_count[flagged_count <= cap].index.min())

print(f"{len(THRESHOLDS)} thresholds, {len(RATIOS)} cost ratios, {len(CAPACITIES)} staff limits: {problems} differences.")
raise SystemExit(1 if problems else 0)
