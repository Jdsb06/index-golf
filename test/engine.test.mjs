// The course itself: every hole's numbers must hold on the real SQLite.
import test from "node:test";
import assert from "node:assert/strict";
import init from "@sqlite.org/sqlite-wasm";
import { DATA, HOLES } from "../site/js/course.js";
import { Engine } from "../site/js/engine.js";

const sqlite = await init({ print() {}, printErr() {} });
const engine = new Engine(sqlite, DATA);
const shot = (hole, sql) => {
  const set = engine.setIndexes(sql, hole.clubs);
  assert.ok(set.ok, set.reason);
  const plays = hole.queries.map((query) => engine.play(query));
  return { pages: set.pages, plays, strokes: plays.reduce((sum, play) => sum + play.strokes, 0) };
};

for (const hole of HOLES) {
  test(`${hole.name}: our answer beats par and no index does not`, () => {
    const bare = shot(hole, "");
    const best = shot(hole, hole.best.join(";"));
    assert.ok(best.strokes <= hole.par, `best ${best.strokes} > par ${hole.par}`);
    assert.ok(bare.strokes > hole.par, `no index ${bare.strokes} <= par ${hole.par}`);
    assert.deepEqual(best.plays.map((play) => play.rows), bare.plays.map((play) => play.rows), "an index never changes the answer");
    assert.ok(bare.plays.every((play) => play.rows > 0), "every query returns something");
    if (hole.pages) assert.ok(best.pages <= hole.pages);
  });
}

test("counts are the same on every run", () => {
  assert.equal(shot(HOLES[0], "").strokes, shot(HOLES[0], "").strokes);
});

test("only CREATE INDEX is accepted, and a refusal leaves no index behind", () => {
  for (const sql of ["DROP TABLE loans", "DELETE FROM loans", "CREATE INDEX a ON loans(member_id); DROP TABLE books"]) {
    assert.equal(engine.setIndexes(sql).ok, false, sql);
  }
  assert.equal(engine.db.selectValue("SELECT count(*) FROM sqlite_schema WHERE type='index'"), 0);
  assert.equal(engine.db.selectValue("SELECT count(*) FROM loans"), 60000);
});

test("semicolons inside quotes and comments do not split a statement", () => {
  assert.deepEqual(Engine.split("-- a; b\nSELECT ';'; /* ; */ SELECT 2"), ["SELECT ';'", "SELECT 2"]);
});

test("a runaway statement is stopped", () => {
  assert.throws(() => new Engine(sqlite, "CREATE TABLE t(a); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n) INSERT INTO t SELECT i FROM n;", 5), /interrupt/i);
});
