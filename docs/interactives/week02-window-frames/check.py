"""Compare every setting of the Week 2 window-frames page with DuckDB.

Run from this folder (needs node and duckdb):
    uv run --with duckdb python check.py

It asks model.mjs for every combination of function, partition, order, frame and N,
runs the same SQL in DuckDB on the same twelve speeches, and reports any difference.
Rows where SQL may break a tie either way (tieMatters) are checked against both answers.
"""

import json
import subprocess
from pathlib import Path

import duckdb

HERE = Path(__file__).parent

DUMP = r"""
import * as m from "./model.mjs";
const specs = [];
for (const fn of Object.keys(m.FUNCTIONS))
  for (const partition of [null, "member", "party"])
    for (const order of ["date", "date_id"])
      for (const frame of Object.keys(m.FRAMES))
        for (const n of [1, 2, 3, 7, 14, 30]) {
          const spec = { fn, partition, order, frame, n };
          const rows = m.compute(spec).rows;
          specs.push({ spec, sql: m.windowSql(spec), rows });
        }
console.log(JSON.stringify({ speeches: m.SPEECHES, specs }));
"""

data = json.loads(subprocess.run(["node", "--input-type=module", "-e", DUMP], cwd=HERE, capture_output=True, text=True, check=True).stdout)

con = duckdb.connect()
con.execute("create table speech_log (speech_id int, bioguide varchar, party varchar, date date)")
con.executemany("insert into speech_log values (?, ?, ?, ?)", [(s["speech_id"], s["bioguide"], s["party"], s["date"]) for s in data["speeches"]])

seen, problems, tie_rows = set(), 0, 0
for case in data["specs"]:
    if case["sql"] in seen:
        continue
    seen.add(case["sql"])
    result = dict(con.execute(f"select speech_id, {case['sql']} from speech_log").fetchall())
    for row in case["rows"]:
        got = result[row["speech_id"]]
        got = None if got is None else (got.isoformat() if hasattr(got, "isoformat") else got)
        allowed = [row["value"], row["otherValue"]] if row["tieMatters"] else [row["value"]]
        tie_rows += row["tieMatters"]
        if got not in allowed:
            problems += 1
            print(f"DIFFERENT  {case['sql']}\n   speech {row['speech_id']}: page {row['value']!r}, DuckDB {got!r}")

print(f"{len(seen)} distinct queries, {problems} differences, {tie_rows} rows where a tie allows either of two answers (both accepted).")
raise SystemExit(1 if problems else 0)
