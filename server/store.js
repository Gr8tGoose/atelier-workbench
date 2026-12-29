import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(`${dir}/workspace.sqlite`);
  db.exec(
    `PRAGMA journal_mode=WAL; PRAGMA journal_size_limit=8388608; CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(kind,id));`,
  );
  return {
    db,
    list(kind) {
      return db
        .prepare("SELECT data FROM records WHERE kind=? ORDER BY rowid DESC")
        .all(kind)
        .map((x) => JSON.parse(x.data));
    },
    get(kind, id) {
      const row = db
        .prepare("SELECT data FROM records WHERE kind=? AND id=?")
        .get(kind, id);
      return row ? JSON.parse(row.data) : null;
    },
    save(kind, item) {
      item.id ??= randomUUID();
      item.updatedAt = new Date().toISOString();
      db.prepare(
        "INSERT INTO records(kind,id,data) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
      ).run(kind, item.id, JSON.stringify(item));
      return item;
    },
    remove(kind, id) {
      db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
    },
  };
}
