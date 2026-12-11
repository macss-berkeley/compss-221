"""Compare the Week 3 "as of" page with the Week 3 query run in DuckDB.

Run from this folder (needs node):
    uv run --no-project --with duckdb python check.py

It loads the page's seven customers into users, orders and order_items tables shaped like the
shop's, runs the query from Week 3 Part 4 (plus step 9's all-time count) for every cutoff and
window length the page offers, and compares every cell with model.mjs.
"""

import json
import subprocess
from pathlib import Path

import duckdb

HERE = Path(__file__).parent
DUMP = r"""
import * as m from "./model.mjs";
const tables = {};
for (const c of m.CUTOFFS) for (const d of m.WINDOWS) tables[`${c}|${d}`] = m.asOf(c, d);
console.log(JSON.stringify({ customers: m.CUSTOMERS, cutoffs: m.CUTOFFS, windows: m.WINDOWS, tables }));
"""
page = json.loads(subprocess.run(["node", "--input-type=module", "-e", DUMP], cwd=HERE, capture_output=True, text=True, check=True).stdout)

con = duckdb.connect()
con.execute("create table users (user_id int, created_at timestamp)")
con.execute("create table orders (order_id int, user_id int, status varchar, created_at timestamp)")
con.execute("create table order_items (order_id int, user_id int, status varchar, created_at timestamp, sale_price double)")
for c in page["customers"]:
    con.execute("insert into users values (?, ?)", [c["user_id"], c["joined"]])
    for o in c["orders"]:
        con.execute("insert into orders values (?, ?, ?, ?)", [o["order_id"], c["user_id"], o["status"], o["at"]])
        con.execute("insert into order_items values (?, ?, ?, ?, ?)", [o["order_id"], c["user_id"], o["status"], o["at"], o["amount"]])

QUERY = """
    with past_orders as (
        select user_id, count(*) as orders_before, max(created_at) as last_order
        from orders
        where created_at < date '{cutoff}' and status <> 'Cancelled'
        group by user_id
    ),
    past_spend as (
        select user_id, sum(sale_price) as spend_before
        from order_items
        where created_at < date '{cutoff}' and status not in ('Cancelled', 'Returned')
        group by user_id
    ),
    next_orders as (
        select distinct user_id
        from orders
        where created_at >= date '{cutoff}' and created_at < date '{cutoff}' + interval {days} days
          and status <> 'Cancelled'
    ),
    all_time as (
        select user_id, count(*) as orders_all_time from orders where status <> 'Cancelled' group by user_id
    )
    select u.user_id,
           date_diff('day', u.created_at, date '{cutoff}') as tenure_days,
           coalesce(p.orders_before, 0) as orders_before,
           round(coalesce(s.spend_before, 0), 2) as spend_before,
           date_diff('day', p.last_order, date '{cutoff}') as days_since_last_order,
           case when n.user_id is null then 0 else 1 end as ordered_next,
           coalesce(a.orders_all_time, 0) as orders_all_time
    from users u
    left join past_orders p on u.user_id = p.user_id
    left join past_spend s on u.user_id = s.user_id
    left join next_orders n on u.user_id = n.user_id
    left join all_time a on u.user_id = a.user_id
    where u.created_at < date '{cutoff}'
    order by u.user_id
"""
COLUMNS = ["tenure_days", "orders_before", "spend_before", "days_since_last_order", "ordered_next", "orders_all_time"]

problems = cells = 0
for key, rows in page["tables"].items():
    cutoff, days = key.split("|")
    duck = con.execute(QUERY.format(cutoff=cutoff, days=days)).fetchall()
    if [r[0] for r in duck] != [r["user_id"] for r in rows]:
        problems += 1
        print(f"DIFFERENT customers as of {cutoff}: DuckDB {[r[0] for r in duck]}, page {[r['user_id'] for r in rows]}")
        continue
    for d, p in zip(duck, rows):
        for i, col in enumerate(COLUMNS, start=1):
            cells += 1
            got, mine = d[i], p[col]["value"]
            same = (got is None and mine is None) or (got is not None and mine is not None and abs(float(got) - float(mine)) < 0.005)
            if not same:
                problems += 1
                print(f"DIFFERENT {col} for {p['user_id']} as of {cutoff}, {days} days: page {mine}, DuckDB {got}")

print(f"{len(page['tables'])} tables, {cells} cells: {problems} differences.")
raise SystemExit(1 if problems else 0)
