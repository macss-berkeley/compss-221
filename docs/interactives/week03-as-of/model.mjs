// Data and "as of" logic for the Week 3 page "What did you know on July 1?".
// The page and check.py both use this file; check.py runs the Week 3 query in DuckDB on the same rows.

// Seven made-up shop customers. Orders follow the shop tables: a status and a time.
// Each order has one amount, standing in for the sum of its items' sale_price.
export const CUSTOMERS = [
  { user_id: 101, joined: "2024-02-10", note: "a regular", orders: [
    { order_id: 1, at: "2024-11-05 14:20", status: "Complete", amount: 84.0 },
    { order_id: 2, at: "2025-02-14 19:02", status: "Returned", amount: 62.5 },
    { order_id: 3, at: "2025-05-20 08:45", status: "Complete", amount: 41.2 },
    { order_id: 4, at: "2025-08-03 12:10", status: "Complete", amount: 77.9 },
    { order_id: 5, at: "2025-11-12 16:30", status: "Complete", amount: 55.0 },
  ] },
  { user_id: 102, joined: "2024-03-02", note: "stopped ordering", orders: [
    { order_id: 6, at: "2024-10-20 11:05", status: "Complete", amount: 120.0 },
    { order_id: 7, at: "2025-01-08 21:40", status: "Complete", amount: 35.5 },
  ] },
  { user_id: 103, joined: "2024-12-01", note: "ordered on July 1", orders: [
    { order_id: 8, at: "2025-03-10 13:30", status: "Complete", amount: 48.0 },
    { order_id: 9, at: "2025-07-01 09:15", status: "Complete", amount: 66.4 },
  ] },
  { user_id: 104, joined: "2025-01-15", note: "two cancellations", orders: [
    { order_id: 10, at: "2025-04-02 17:55", status: "Cancelled", amount: 90.0 },
    { order_id: 11, at: "2025-06-25 10:20", status: "Complete", amount: 29.99 },
    { order_id: 12, at: "2025-09-20 15:00", status: "Cancelled", amount: 45.0 },
  ] },
  { user_id: 105, joined: "2024-06-01", note: "ordered one day late", orders: [
    { order_id: 13, at: "2024-12-18 18:25", status: "Complete", amount: 150.0 },
    { order_id: 14, at: "2025-09-29 10:00", status: "Complete", amount: 39.0 },
  ] },
  { user_id: 106, joined: "2025-08-10", note: "joined after July 1", orders: [
    { order_id: 15, at: "2025-08-15 20:10", status: "Complete", amount: 25.0 },
    { order_id: 16, at: "2025-10-02 12:45", status: "Complete", amount: 58.0 },
  ] },
  { user_id: 107, joined: "2025-02-20", note: "never ordered", orders: [] },
];

/** The shop's data stop at the end of this day. */
export const DATA_END = "2025-12-31";

export const CUTOFFS = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}-01`);
export const WINDOWS = [30, 60, 90];

export function dayNumber(isoDate) {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}
/** Minutes since 1970 for "YYYY-MM-DD HH:MM" or "YYYY-MM-DD" (midnight). */
export function minutes(stamp) {
  const [h, m] = (stamp.slice(11, 16) || "00:00").split(":").map(Number);
  return dayNumber(stamp) * 1440 + h * 60 + m;
}
export function addDays(isoDate, n) {
  return new Date((dayNumber(isoDate) + n) * 86400000).toISOString().slice(0, 10);
}

/**
 * The Week 3 table as of `cutoff`, with the target from the `days` after it.
 * Each value comes with the order_ids it used, so the page can light them up.
 * Includes orders_all_time, the column from the future in Week 3's step 9.
 */
export function asOf(cutoff, days = 90) {
  const cut = minutes(cutoff);
  const end = minutes(addDays(cutoff, days));
  const rows = [];
  for (const c of CUSTOMERS) {
    if (minutes(c.joined) >= cut) continue; // where u.created_at < cutoff
    const before = c.orders.filter((o) => minutes(o.at) < cut && o.status !== "Cancelled");
    const paid = c.orders.filter((o) => minutes(o.at) < cut && !["Cancelled", "Returned"].includes(o.status));
    const next = c.orders.filter((o) => minutes(o.at) >= cut && minutes(o.at) < end && o.status !== "Cancelled");
    const all = c.orders.filter((o) => o.status !== "Cancelled");
    const last = before.length ? before.reduce((a, b) => (minutes(b.at) > minutes(a.at) ? b : a)) : null;
    const ids = (list) => list.map((o) => o.order_id);
    rows.push({
      user_id: c.user_id,
      tenure_days: { value: dayNumber(cutoff) - dayNumber(c.joined), used: [], joined: true },
      orders_before: { value: before.length, used: ids(before) },
      spend_before: { value: Math.round(paid.reduce((s, o) => s + o.amount, 0) * 100) / 100, used: ids(paid) },
      days_since_last_order: { value: last ? dayNumber(cutoff) - dayNumber(last.at) : null, used: last ? [last.order_id] : [] },
      ordered_next: { value: next.length ? 1 : 0, used: ids(next) },
      orders_all_time: { value: all.length, used: ids(all) },
    });
  }
  return rows;
}

/** True when the target window runs past the last day of data. */
export function windowPastData(cutoff, days) {
  return dayNumber(addDays(cutoff, days)) > dayNumber(DATA_END) + 1;
}
