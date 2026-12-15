"""Run the independent reconciliation as a read-only external process."""

import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

source = Path(sys.argv[1]).resolve().as_uri()
with closing(sqlite3.connect(source + "?mode=ro", uri=True)) as db:
    db.row_factory = sqlite3.Row
    sql = Path(__file__).with_name("reconcile.sql").read_text(encoding="utf-8")
    print(json.dumps([dict(row) for row in db.execute(sql)]))
