// Data and window logic for the Week 2 page "Which rows does each row see?".
// The page and the check script both import this file, so the numbers on the page
// are the numbers that check.py compares with DuckDB.

export const MEMBERS = {
  A000001: { name: "Avila", party: "D" },
  B000002: { name: "Brooks", party: "R" },
  C000003: { name: "Chen", party: "D" },
};

// Twelve made-up speeches in the shape of the Week 2 speech log.
// Speeches 5 and 6 share a member and a date on purpose: they are "peers".
export const SPEECHES = [
  { speech_id: 1, bioguide: "A000001", date: "2024-01-03" },
  { speech_id: 2, bioguide: "B000002", date: "2024-01-03" },
  { speech_id: 3, bioguide: "A000001", date: "2024-01-05" },
  { speech_id: 4, bioguide: "C000003", date: "2024-01-09" },
  { speech_id: 5, bioguide: "A000001", date: "2024-01-10" },
  { speech_id: 6, bioguide: "A000001", date: "2024-01-10" },
  { speech_id: 7, bioguide: "B000002", date: "2024-01-12" },
  { speech_id: 8, bioguide: "A000001", date: "2024-01-17" },
  { speech_id: 9, bioguide: "C000003", date: "2024-01-22" },
  { speech_id: 10, bioguide: "B000002", date: "2024-01-24" },
  { speech_id: 11, bioguide: "A000001", date: "2024-02-06" },
  { speech_id: 12, bioguide: "B000002", date: "2024-02-08" },
].map((s) => ({ ...s, party: MEMBERS[s.bioguide].party, name: MEMBERS[s.bioguide].name }));

export const FUNCTIONS = {
  count: { sql: "count(*)", alias: "n_in_frame", usesFrame: true },
  lag: { sql: "lag(date)", alias: "previous_date", usesFrame: false },
  row_number: { sql: "row_number()", alias: "n", usesFrame: false },
};

// Frames. "range_*" frames need a single order column, so they always order by date alone.
export const FRAMES = {
  default: { label: "no frame (the default)", range: false },
  rows_unbounded: { label: "rows between unbounded preceding and current row", range: false },
  rows_n: { label: "rows between N preceding and current row", range: false },
  range_n: { label: "range between N days preceding and current row", range: true },
  range_n_before: { label: "range between N days preceding and 1 day preceding", range: true },
  no_order: { label: "no order by: the whole partition", range: false },
};

export function dayNumber(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

/** The SQL for a spec, as DuckDB would run it on a table called speech_log. */
export function windowSql(spec) {
  const fn = FUNCTIONS[spec.fn];
  const parts = [];
  if (spec.partition === "member") parts.push("partition by bioguide");
  if (spec.partition === "party") parts.push("partition by party");
  const frame = effectiveFrame(spec);
  if (frame !== "no_order") parts.push(effectiveOrder(spec) === "date_id" ? "order by date, speech_id" : "order by date");
  if (fn.usesFrame) {
    const n = spec.n;
    if (frame === "rows_unbounded") parts.push("rows between unbounded preceding and current row");
    if (frame === "rows_n") parts.push(`rows between ${n} preceding and current row`);
    if (frame === "range_n") parts.push(`range between interval ${n} days preceding and current row`);
    if (frame === "range_n_before") parts.push(`range between interval ${n} days preceding and interval 1 day preceding`);
  }
  return `${fn.sql} over (${parts.join(" ")}) as ${fn.alias}`;
}

/** lag and row_number need an order by, so "no order by" only applies to count. */
export function effectiveFrame(spec) {
  if (!FUNCTIONS[spec.fn].usesFrame && spec.frame === "no_order") return "default";
  return spec.frame;
}

export function effectiveOrder(spec) {
  const frame = effectiveFrame(spec);
  if (FUNCTIONS[spec.fn].usesFrame && FRAMES[frame].range) return "date";
  return spec.order;
}

function partitionKey(s, partition) {
  if (partition === "member") return s.bioguide;
  if (partition === "party") return s.party;
  return "all";
}

function computeOnce(spec, tieDirection) {
  const frame = effectiveFrame(spec);
  const order = effectiveOrder(spec);
  const groups = new Map();
  for (const s of SPEECHES) {
    const key = partitionKey(s, spec.partition);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const out = new Map();
  for (const members of groups.values()) {
    const sorted = [...members].sort((a, b) => dayNumber(a.date) - dayNumber(b.date) || tieDirection * (a.speech_id - b.speech_id));
    const ids = sorted.map((s) => s.speech_id);
    sorted.forEach((s, i) => {
      const day = dayNumber(s.date);
      // Peers share the value of the order by. With "date, speech_id" a row has none but itself.
      const peers = order === "date" && frame !== "no_order" ? sorted.filter((t) => t.date === s.date).map((t) => t.speech_id) : [s.speech_id];
      let frameIds = [];
      let value;
      if (spec.fn === "count") {
        if (frame === "no_order") frameIds = ids;
        else if (frame === "default") frameIds = ids.slice(0, Math.max(...peers.map((p) => ids.indexOf(p))) + 1);
        else if (frame === "rows_unbounded") frameIds = ids.slice(0, i + 1);
        else if (frame === "rows_n") frameIds = ids.slice(Math.max(0, i - spec.n), i + 1);
        else if (frame === "range_n") frameIds = sorted.filter((t) => dayNumber(t.date) >= day - spec.n && dayNumber(t.date) <= day).map((t) => t.speech_id);
        else if (frame === "range_n_before") frameIds = sorted.filter((t) => dayNumber(t.date) >= day - spec.n && dayNumber(t.date) <= day - 1).map((t) => t.speech_id);
        value = frameIds.length;
      } else if (spec.fn === "lag") {
        const prev = i > 0 ? sorted[i - 1] : null;
        frameIds = prev ? [prev.speech_id] : [];
        value = prev ? prev.date : null;
      } else {
        value = i + 1;
      }
      out.set(s.speech_id, { speech_id: s.speech_id, value, partition: ids, frame: frameIds, peers });
    });
  }
  return out;
}

/**
 * Compute the window column for every speech.
 * Rows that tie on the order by are put in speech_id order. SQL does not promise an order
 * for ties, so `tieMatters` marks rows whose value changes when the ties are put the other way round.
 * Returns { rows: [{ speech_id, value, partition, frame, peers, tieMatters, usesFrame }] } in speech_id order.
 */
export function compute(spec) {
  const usual = computeOnce(spec, 1);
  const flipped = computeOnce(spec, -1);
  const usesFrame = FUNCTIONS[spec.fn].usesFrame;
  return {
    rows: SPEECHES.map((s) => {
      const row = usual.get(s.speech_id);
      const other = flipped.get(s.speech_id).value;
      return { ...row, usesFrame, tieMatters: row.value !== other, otherValue: other };
    }),
  };
}
