"""Make the 100 made-up survey respondents for the Week 7 threshold page.

Run from this folder:  python3 build_data.py   (prints the 100 rows that model.mjs holds)
Chances follow the ten groups of Lab 7's calibration table, so they can be read as chances.
In each group of ten, the number who earn over $50,000 is the group's total chance, rounded.
The seed is chosen so that, as in Lab 7, the cheapest threshold lands near 1 / (1 + cost ratio).
"""

import json
import random

GROUP_MEANS = [0.03, 0.10, 0.18, 0.29, 0.42, 0.57, 0.70, 0.81, 0.90, 0.96]  # Lab 7, predicted


def chances():
    # Ten evenly spaced chances in each group, between the midpoints of neighbouring group means.
    edges = [0.0] + [(a + b) / 2 for a, b in zip(GROUP_MEANS, GROUP_MEANS[1:])] + [1.0]
    out = []
    for g in range(10):
        lo, hi = edges[g], edges[g + 1]
        out.append([round(lo + (hi - lo) * (i + 0.5) / 10, 3) for i in range(10)])
    return out


def people(seed):
    rng = random.Random(seed)
    rows = []
    for group in chances():
        k = round(sum(group))
        winners = set(rng.sample(range(10), k))
        rows += [{"chance": c, "over_50k": int(i in winners)} for i, c in enumerate(group)]
    return rows


def cost(rows, t, ratio):
    return sum(ratio * (r["over_50k"] and r["chance"] < t) + (not r["over_50k"] and r["chance"] >= t) for r in rows)


def cheapest(rows, ratio):
    grid = [round(i / 100, 2) for i in range(0, 101)]
    return min(grid, key=lambda t: (cost(rows, t, ratio), t))


def score(seed):
    rows = people(seed)
    return sum(abs(cheapest(rows, r) - 1 / (1 + r)) for r in [1, 2, 3, 5, 9])


SEED = min(range(500), key=score)
rows = people(SEED)
rng = random.Random(SEED)
rng.shuffle(rows)
for i, r in enumerate(rows, 1):
    r["id"] = i
print(json.dumps({"seed": SEED, "people": [{"id": r["id"], "chance": r["chance"], "over_50k": r["over_50k"]} for r in rows]}))
