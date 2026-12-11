// Data and threshold logic for the Week 7 page "Where do you draw the line?".
// The page and check.py both use this file, so the page shows the numbers check.py compares with scikit-learn.

// 100 made-up survey respondents: [id, chance of earning over $50,000, earns over $50,000 (1) or not (0)].
// Made by build_data.py (seed 99). The chances follow the ten groups of Lab 7's calibration table,
// so they can be read as chances: about 26 in 100 of the people given 26% earn over $50,000.
const RAW = [
  [1, 0.948, 1],
  [2, 0.106, 0],
  [3, 0.502, 0],
  [4, 0.145, 0],
  [5, 0.129, 0],
  [6, 0.614, 1],
  [7, 0.830, 1],
  [8, 0.418, 0],
  [9, 0.874, 1],
  [10, 0.701, 1],
  [11, 0.349, 1],
  [12, 0.376, 1],
  [13, 0.770, 1],
  [14, 0.713, 1],
  [15, 0.954, 1],
  [16, 0.183, 0],
  [17, 0.976, 1],
  [18, 0.990, 1],
  [19, 0.099, 0],
  [20, 0.154, 0],
  [21, 0.325, 0],
  [22, 0.042, 0],
  [23, 0.600, 1],
  [24, 0.114, 1],
  [25, 0.881, 1],
  [26, 0.313, 0],
  [27, 0.866, 1],
  [28, 0.653, 1],
  [29, 0.800, 1],
  [30, 0.062, 0],
  [31, 0.029, 0],
  [32, 0.558, 1],
  [33, 0.749, 1],
  [34, 0.586, 1],
  [35, 0.202, 1],
  [36, 0.241, 0],
  [37, 0.446, 0],
  [38, 0.010, 0],
  [39, 0.049, 0],
  [40, 0.016, 0],
  [41, 0.390, 1],
  [42, 0.933, 1],
  [43, 0.904, 1],
  [44, 0.530, 0],
  [45, 0.221, 0],
  [46, 0.760, 1],
  [47, 0.432, 0],
  [48, 0.790, 0],
  [49, 0.055, 0],
  [50, 0.780, 1],
  [51, 0.023, 0],
  [52, 0.572, 0],
  [53, 0.337, 0],
  [54, 0.084, 0],
  [55, 0.277, 1],
  [56, 0.962, 1],
  [57, 0.689, 1],
  [58, 0.677, 1],
  [59, 0.173, 1],
  [60, 0.091, 0],
  [61, 0.889, 1],
  [62, 0.003, 0],
  [63, 0.301, 0],
  [64, 0.289, 0],
  [65, 0.036, 0],
  [66, 0.996, 1],
  [67, 0.362, 0],
  [68, 0.641, 0],
  [69, 0.896, 1],
  [70, 0.919, 0],
  [71, 0.069, 0],
  [72, 0.404, 1],
  [73, 0.968, 1],
  [74, 0.628, 0],
  [75, 0.136, 0],
  [76, 0.859, 1],
  [77, 0.926, 1],
  [78, 0.460, 0],
  [79, 0.211, 0],
  [80, 0.810, 1],
  [81, 0.840, 0],
  [82, 0.544, 1],
  [83, 0.982, 1],
  [84, 0.665, 0],
  [85, 0.850, 1],
  [86, 0.940, 1],
  [87, 0.737, 1],
  [88, 0.911, 1],
  [89, 0.725, 0],
  [90, 0.488, 0],
  [91, 0.265, 1],
  [92, 0.076, 0],
  [93, 0.121, 0],
  [94, 0.253, 0],
  [95, 0.230, 0],
  [96, 0.164, 0],
  [97, 0.820, 1],
  [98, 0.192, 0],
  [99, 0.474, 1],
  [100, 0.516, 1],
];

export const PEOPLE = RAW.map(([id, chance, over_50k]) => ({ id, chance, over_50k }));

/** Thresholds 0.00, 0.01, ..., 1.00, as in Lab 7 (which uses 0.05 to 0.95). */
export const GRID = Array.from({ length: 101 }, (_, i) => Math.round(i) / 100);

/** Who is flagged at threshold t: chance >= t, the same rule as cost_per_100 in Lab 7. */
export function confusion(t) {
  let found = 0, falseAlarms = 0, misses = 0, leftAlone = 0;
  for (const p of PEOPLE) {
    const flagged = p.chance >= t - 1e-9;
    if (flagged && p.over_50k) found++;
    else if (flagged) falseAlarms++;
    else if (p.over_50k) misses++;
    else leftAlone++;
  }
  const flagged = found + falseAlarms;
  return {
    t, found, falseAlarms, misses, leftAlone, flagged,
    precision: flagged ? found / flagged : null,
    recall: found / (found + misses),
  };
}

/** Cost per 100 people: `ratio` per miss plus 1 per false alarm. There are exactly 100 people. */
export function cost(t, ratio) {
  const c = confusion(t);
  return ratio * c.misses + c.falseAlarms;
}

/** The threshold with the lowest cost among those that flag no more than `capacity` people.
 * Ties go to the lowest threshold, like pandas' idxmin in Lab 7. */
export function cheapest(ratio, capacity = 100) {
  let best = null;
  for (const t of GRID) {
    if (confusion(t).flagged > capacity) continue;
    const c = cost(t, ratio);
    if (best === null || c < best.cost - 1e-9) best = { t, cost: c };
  }
  return best;
}

/** The lowest threshold that flags no more than `capacity` people: "send to the top N". */
export function capacityThreshold(capacity) {
  return GRID.find((t) => confusion(t).flagged <= capacity);
}
