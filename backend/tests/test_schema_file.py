"""supabase_schema.txt must describe the same tables as the models, and stay safe to re-run."""
import re
from pathlib import Path

from backend.app import create_app
from backend.app.extensions import db
from backend.app.seed_sql import BEGIN, END, seed_sql

SQL = (Path(__file__).resolve().parents[2] / "supabase_schema.txt").read_text(encoding="utf-8")


def _statements() -> list[str]:
    """Rough split of the file into statements, ignoring comments."""
    code = "\n".join(line for line in SQL.splitlines() if not line.strip().startswith("--"))
    return [s.strip() for s in code.split(";\n") if s.strip()]


def _sql_columns() -> dict[str, set[str]]:
    cols: dict[str, set[str]] = {}
    for m in re.finditer(r'CREATE TABLE IF NOT EXISTS "?(\w+)"? \((.*?)\n\);', SQL, re.S):
        table, body = m.group(1), m.group(2)
        found = set()
        for line in body.splitlines():
            line = line.strip()
            if not line or re.match(r"(CONSTRAINT|PRIMARY KEY|UNIQUE|CHECK|FOREIGN KEY)\b", line):
                continue
            found.add(line.split()[0].strip('"'))
        cols[table] = found
    for m in re.finditer(r'ALTER TABLE "?(\w+)"? ADD COLUMN IF NOT EXISTS (\w+)', SQL):
        cols.setdefault(m.group(1), set()).add(m.group(2))
    return cols


def test_every_model_column_is_in_the_sql_file(tmp_path):
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 's.db'}"})
    sql_cols = _sql_columns()
    with app.app_context():
        tables = dict(db.metadata.tables)
    assert set(tables) == set(sql_cols), f"tables differ: {set(tables) ^ set(sql_cols)}"
    for name, table in tables.items():
        assert {c.name for c in table.columns} == sql_cols[name], f"columns differ in {name}"


def test_seed_block_matches_the_catalogue():
    start, end = SQL.index(BEGIN), SQL.index(END) + len(END)
    assert SQL[start:end] == seed_sql(), "Run `flask --app backend.wsgi export-seed-sql` and paste it into the file."


def test_every_statement_is_safe_to_repeat():
    for stmt in _statements():
        head = " ".join(stmt.split())
        up = head.upper()
        if up in ("BEGIN", "COMMIT") or up.startswith("SELECT"):
            continue
        if up.startswith("CREATE TABLE"):
            assert "IF NOT EXISTS" in up[:40], head[:80]
        elif up.startswith("CREATE UNIQUE INDEX") or up.startswith("CREATE INDEX"):
            assert "IF NOT EXISTS" in up[:60], head[:80]
        elif up.startswith("ALTER TABLE"):
            assert re.search(r"ADD COLUMN IF NOT EXISTS|DROP CONSTRAINT IF EXISTS|ENABLE ROW LEVEL SECURITY", up) or (
                "ADD CONSTRAINT" in up
            ), head[:80]
        elif up.startswith("INSERT INTO"):
            assert "ON CONFLICT" in up or "NOT EXISTS" in up, head[:80]
        else:
            raise AssertionError(f"Unexpected statement: {head[:80]}")
    assert "DROP TABLE" not in SQL.upper() and "TRUNCATE" not in SQL.upper() and "DELETE FROM" not in SQL.upper()


def test_every_add_constraint_follows_a_drop():
    for m in re.finditer(r'ALTER TABLE "?(\w+)"? ADD CONSTRAINT (\w+)', SQL):
        table, name = m.groups()
        drop = f'DROP CONSTRAINT IF EXISTS {name}'
        assert drop in SQL[: m.start()], f"{name} is added without being dropped first, so a re-run would fail"


def test_row_level_security_is_on_for_every_table(tmp_path):
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 's.db'}"})
    with app.app_context():
        names = set(db.metadata.tables)
    secured = set(re.findall(r'ALTER TABLE "?(\w+)"? ENABLE ROW LEVEL SECURITY', SQL))
    assert names == secured, f"RLS missing for {names - secured}"
