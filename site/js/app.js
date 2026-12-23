import sqlite3 from "../vendor/index.mjs";
import { DATA, HOLES } from "./course.js";
import { Engine } from "./engine.js";
import { Fairway } from "./fairway.js";

const $ = (id) => document.getElementById(id);
const STORE = "index-golf/v1";
const count = (n) => n.toLocaleString("en-US");

function make(tag, text = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

/** The round: which hole is open, the player's best shots, and the page around them. */
class Round {
  constructor(sqlite) {
    this.sqlite = sqlite;
    this.engine = new Engine(sqlite, DATA);
    this.fairway = new Fairway($("fairway"));
    this.card = Round.load();
    // Work out each hole's starting count and our own best on this SQLite, so the card
    // stays right if the library is updated.
    this.holes = HOLES.map((hole) => ({ ...hole, start: this.shot(hole, "").strokes, record: this.shot(hole, hole.best.join(";")).strokes }));
    this.engine.clear();
  }

  static load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (Array.isArray(saved) && saved.length === HOLES.length) return saved;
    } catch { /* start a new card */ }
    return HOLES.map(() => null);
  }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.card)); } catch { /* the card lasts until the tab closes */ }
  }

  /** Play a hole's queries with these indexes. */
  shot(hole, sql) {
    const set = this.engine.setIndexes(sql, hole.clubs);
    if (!set.ok) return set;
    if (hole.pages && set.count && set.pages > hole.pages) return { ok: false, reason: `That index takes ${set.pages} pages. This hole allows ${hole.pages}.` };
    const plays = hole.queries.map((query) => this.engine.play(query));
    return { ok: true, count: set.count, strokes: plays.reduce((sum, play) => sum + play.strokes, 0), plays };
  }

  open(index) {
    this.at = index;
    const hole = this.holes[index];
    $("hole-number").textContent = `Hole ${index + 1} of ${this.holes.length}`;
    $("hole-name").textContent = hole.name;
    $("story").textContent = hole.story;
    $("queries").replaceChildren(...hole.queries.map((query) => make("pre", query.replace(/ (FROM|JOIN|WHERE|AND|GROUP BY|ORDER BY|LIMIT) /g, (match, word) => `\n${word === "AND" || word === "JOIN" ? "  " : ""}${word} `))));
    $("rules").textContent = `${hole.clubs === 1 ? "One index" : `Up to ${hole.clubs} indexes`}${hole.pages ? `, ${hole.pages} pages at most` : ""}. Par ${count(hole.par)}.`;
    $("sql").value = this.card[index]?.sql || "";
    $("stuck").textContent = hole.stuck;
    $("hint").open = false;
    $("message").textContent = "";
    this.fairway.tee(hole.start);
    this.show(this.shot(hole, ""), true);
    this.renderCard();
  }

  swing() {
    const hole = this.holes[this.at];
    const sql = $("sql").value.trim();
    const shot = this.shot(hole, sql);
    if (!shot.ok) {
      $("message").textContent = shot.reason;
      $("sql").focus();
      return;
    }
    $("message").textContent = "";
    if (sql && shot.count && shot.strokes < (this.card[this.at]?.strokes ?? Infinity)) {
      this.card[this.at] = { strokes: shot.strokes, sql };
      this.save();
    }
    this.show(shot, !shot.count);
    this.renderCard();
  }

  show(shot, bare) {
    const hole = this.holes[this.at];
    const score = Engine.score(shot.strokes, hole.par, hole.record);
    $("strokes").textContent = count(shot.strokes);
    const times = Math.round(hole.start / shot.strokes);
    $("compare").textContent = bare ? "strokes with no index" : times > 1 ? `strokes, ${count(times)} times less work than with no index` : "strokes, about the same work as with no index";
    $("result").dataset.score = bare ? "none" : score.id;
    $("score").textContent = bare ? "Your shot" : score.name;
    this.fairway.play(shot.strokes);
    $("plan").replaceChildren(...shot.plays.flatMap((play) => play.plan).map((step) => {
      const item = make("li", step.plain);
      item.append(make("code", step.text));
      return item;
    }));
    const done = !bare && score.points <= 0;
    $("lesson").hidden = !done;
    $("lesson-text").textContent = hole.lesson;
    $("next").hidden = this.at === this.holes.length - 1;
  }

  renderCard() {
    let total = 0;
    let played = 0;
    $("card").replaceChildren(...this.holes.map((hole, index) => {
      const best = this.card[index];
      const score = best && Engine.score(best.strokes, hole.par, hole.record);
      if (score) { total += score.points; played += 1; }
      const button = make("button");
      button.type = "button";
      button.setAttribute("aria-current", index === this.at ? "true" : "false");
      if (score) button.dataset.score = score.id;
      button.setAttribute("aria-label", `Hole ${index + 1}, ${hole.name}, ${best ? `best ${count(best.strokes)}` : "not played"}`);
      button.append(make("b", String(index + 1)), make("span", best ? count(best.strokes) : "–"), make("small", `par ${hole.par >= 10000 ? `${Math.round(hole.par / 1000)}k` : count(hole.par)}`));
      button.addEventListener("click", () => {
        this.open(index);
        $("card").children[index].focus();
      });
      const item = make("li");
      item.append(button);
      return item;
    }));
    this.total = `${total > 0 ? "+" : total < 0 ? "−" : ""}${total === 0 ? "level" : Math.abs(total)}`;
    this.played = played;
    $("total").textContent = played ? `${this.total} after ${played} ${played === 1 ? "hole" : "holes"}` : "No holes played yet";
    $("share").hidden = played === 0;
  }

  async share() {
    const marks = { birdie: "🟢", par: "⚪", bogey: "🟡", rough: "🟤" };
    const row = this.holes.map((hole, i) => (this.card[i] ? marks[Engine.score(this.card[i].strokes, hole.par, hole.record).id] : "·")).join("");
    const text = `Index Golf: ${this.total} after ${this.played}\n${row}\n${location.href.split("#")[0]}`;
    try {
      await navigator.clipboard.writeText(text);
      $("share-status").textContent = "Copied.";
    } catch {
      $("share-status").textContent = text;
    }
  }
}

/** The driving range: the player's own tables and query. */
class Range {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  hit() {
    const output = $("range-result");
    output.replaceChildren();
    let engine;
    try {
      engine = new Engine(this.sqlite, $("range-setup").value);
      const queries = Engine.split($("range-query").value);
      if (queries.length !== 1 || !/^(select|with)\b/i.test(queries[0])) throw new Error("Give one SELECT query.");
      const before = engine.play(queries[0]);
      const set = engine.setIndexes($("range-sql").value);
      if (!set.ok) throw new Error(set.reason);
      const after = engine.play(queries[0]);
      const line = set.count
        ? `${count(before.strokes)} strokes without your ${set.count === 1 ? "index" : "indexes"}, ${count(after.strokes)} with ${set.count === 1 ? "it" : "them"}. ${set.count === 1 ? "It takes" : "They take"} ${count(set.pages)} pages.`
        : `${count(before.strokes)} strokes for ${count(before.rows)} rows. Now add an index.`;
      const list = make("ul", "", "plan");
      for (const step of after.plan) {
        const item = make("li", step.plain);
        item.append(make("code", step.text));
        list.append(item);
      }
      output.append(make("p", line, "range-line"), list);
    } catch (error) {
      output.append(make("p", /result code|interrupt/.test(error.message) ? Engine.reason(error) : error.message, "problem"));
    } finally {
      engine?.close();
    }
  }
}

function wire(round, range) {
  $("shot").addEventListener("submit", (event) => { event.preventDefault(); round.swing(); });
  $("sql").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); round.swing(); }
  });
  $("next").addEventListener("click", () => { round.open(round.at + 1); $("hole-name").focus(); });
  $("share").addEventListener("click", () => round.share());
  $("range-form").addEventListener("submit", (event) => { event.preventDefault(); range.hit(); });
}

try {
  const sqlite = await sqlite3({ print() {}, printErr() {} });
  const round = new Round(sqlite);
  wire(round, new Range(sqlite));
  const first = round.card.findIndex((best) => !best);
  $("loading").hidden = true;
  $("game").hidden = false;
  round.open(first === -1 ? 0 : first);
} catch (error) {
  console.error(error);
  $("loading").textContent = "SQLite could not start in this browser. Try a current version of Chrome, Edge, Firefox or Safari.";
}
