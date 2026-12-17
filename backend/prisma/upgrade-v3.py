"""One-time SQLite upgrade. Back up all business data except the obsolete cleartext PIN."""
import json
import sqlite3
import subprocess
import sys
from pathlib import Path

path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name('parksmart.db')
if not path.exists():
    raise SystemExit(0)
db = sqlite3.connect(path)
db.execute("PRAGMA secure_delete=ON")
db.execute("PRAGMA foreign_keys=ON")
fields = [row[1] for row in db.execute("PRAGMA table_info(CardMember)")]
legacy = 'mockPinBackup'
if legacy not in fields:
    raise SystemExit(0)

backup = path.with_suffix('.pre-v3.db')
if backup.exists():
    raise RuntimeError('Backup already exists')
# Exclude cleartext PINs from the backup.
copy = sqlite3.connect(':memory:')
db.backup(copy)
copy.execute("PRAGMA secure_delete=ON")
copy.execute("ALTER TABLE CardMember DROP COLUMN mockPinBackup")
copy.execute("VACUUM")
with sqlite3.connect(backup) as target:
    copy.backup(target)
db.execute('ATTACH DATABASE ? AS before_v3', (str(backup),))
with db:
    db.execute("BEGIN IMMEDIATE")
    pins = db.execute(
        "SELECT id, mockPinBackup FROM CardMember "
        "WHERE slotId IS NOT NULL AND status > 0 AND cardId <> ''"
    ).fetchall()
    sealed = []
    if pins:
        helper = Path(__file__).with_name('seal-legacy.cjs')
        result = subprocess.run(['node', str(helper)], input=json.dumps(pins).encode(),
                                stdout=subprocess.PIPE, check=True)
        sealed = [(ref, bytes.fromhex(data)) for ref, data in json.loads(result.stdout)]
        if len(sealed) != len(pins):
            raise RuntimeError('Legacy PIN conversion failed')
    db.execute("ALTER TABLE CardMember DROP COLUMN mockPinBackup")
    db.execute("ALTER TABLE CardMember ADD COLUMN avatarHash TEXT")
    db.execute("ALTER TABLE CardMember ADD COLUMN mustChangePin BOOLEAN NOT NULL DEFAULT true")
    for table, in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
        name = '"' + table.replace('"', '""') + '"'
        columns = ','.join('"' + r[1].replace('"', '""') + '"' for r in db.execute(f'PRAGMA before_v3.table_info({name})'))
        def rows(schema):
            return db.execute(f'SELECT {columns} FROM {schema}.{name} ORDER BY rowid').fetchall()
        if rows('main') != rows('before_v3'):
            raise RuntimeError('Data mismatch in ' + name)
        print(table, len(rows('main')))
    db.execute('CREATE TABLE MockChip (cardId TEXT NOT NULL PRIMARY KEY, sealed BLOB NOT NULL)')
    db.executemany('INSERT INTO MockChip (cardId, sealed) VALUES (?, ?)', sealed)
    if db.execute("PRAGMA foreign_key_check").fetchall() or db.execute("PRAGMA integrity_check").fetchone() != ('ok',):
        raise RuntimeError('Invalid database')
db.close()
