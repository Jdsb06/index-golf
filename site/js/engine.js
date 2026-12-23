/**
 * Runs queries in a real SQLite database in the page and counts the work each one does.
 * A stroke is one step of SQLite's own virtual machine, so the count depends on the plan,
 * not on how fast this computer is.
 */
const INDEX = /^create\s+(unique\s+)?index\s+(if\s+not\s+exists\s+)?/i;

export class Engine {
  /**
   * :param sqlite: the loaded SQLite module
   * :param setup: SQL that makes the tables
   * :param patience: millions of steps any one statement may take before it is stopped
   */
  constructor(sqlite, setup, patience = 200) {
    this.capi = sqlite.capi;
    this.db = new sqlite.oo1.DB(":memory:");
    this.ticks = 0;
    this.capi.sqlite3_progress_handler(this.db.pointer, 1000000, () => { this.ticks += 1; return this.ticks > patience ? 1 : 0; }, 0);
    try {
      this.db.exec(setup);
    } catch (error) {
      this.db.close();
      throw error;
    }
    this.basePages = this.pages();
  }

  close() {
    this.db.close();
  }

  pages() {
    return this.db.selectValue("PRAGMA page_count") - this.db.selectValue("PRAGMA freelist_count");
  }

  /** Split on semicolons outside quotes and comments. */
  static split(sql) {
    const parts = sql.match(/(?:'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\/|[^;])+/g) || [];
    return parts.map((part) => part.replace(/^(\s|--[^\n]*(\n|$)|\/\*[\s\S]*?\*\/)+/, "").trim()).filter(Boolean);
  }

  /**
   * Replace the player's indexes with the ones they typed.
   *
   * :return: ok and the pages they use, or the reason nothing was kept
   */
  setIndexes(sql, limit = Infinity) {
    this.clear();
    const statements = Engine.split(sql);
    if (statements.length > limit) return { ok: false, reason: `This hole allows ${limit === 1 ? "one index" : `${limit} indexes`}. You wrote ${statements.length}.` };
    for (const statement of statements) {
      if (!INDEX.test(statement)) {
        this.clear();
        return { ok: false, reason: "Only CREATE INDEX works here. The tables and the query stay as they are." };
      }
      try {
        this.db.exec(statement);
      } catch (error) {
        this.clear();
        return { ok: false, reason: Engine.reason(error) };
      }
    }
    return { ok: true, count: statements.length, pages: this.pages() - this.basePages };
  }

  clear() {
    for (const name of this.db.selectValues("SELECT name FROM sqlite_schema WHERE type='index' AND sql IS NOT NULL")) {
      this.db.exec(`DROP INDEX "${name.replaceAll('"', '""')}"`);
    }
  }

  /** Run one query to its end. */
  play(sql) {
    this.ticks = 0;
    const statement = this.db.prepare(sql);
    try {
      let rows = 0;
      while (statement.step()) rows += 1;
      const status = (counter) => this.capi.sqlite3_stmt_status(statement.pointer, counter, 0);
      return {
        rows,
        strokes: status(this.capi.SQLITE_STMTSTATUS_VM_STEP),
        scanned: status(this.capi.SQLITE_STMTSTATUS_FULLSCAN_STEP),
        plan: this.plan(sql),
      };
    } finally {
      statement.finalize();
    }
  }

  plan(sql) {
    return this.db.selectObjects(`EXPLAIN QUERY PLAN ${sql}`).map((row) => ({ text: row.detail, plain: Engine.plain(row.detail) }));
  }

  /** Say one line of a query plan in plain words. */
  static plain(detail) {
    const table = /^(?:SCAN|SEARCH) (\S+)/.exec(detail)?.[1];
    if (detail.includes("AUTOMATIC")) return `Builds a throwaway index on ${table} for this run, then searches it`;
    if (/^SCAN .*COVERING INDEX/.test(detail)) return `Reads a whole index of ${table}, in order`;
    if (/^SCAN .*USING INDEX/.test(detail)) return `Walks ${table} in index order`;
    if (/^SCAN /.test(detail)) return `Reads every row of ${table}`;
    if (/^SEARCH .*COVERING INDEX/.test(detail)) return `Finds rows of ${table} in the index and never opens the table`;
    if (/^SEARCH .*PRIMARY KEY/.test(detail)) return `Looks up ${table} by its id`;
    if (/^SEARCH /.test(detail)) return `Jumps to matching rows of ${table} with an index`;
    if (detail.includes("TEMP B-TREE")) return `Sorts in a temporary copy, for ${detail.replace(/^USE TEMP B-TREE FOR /, "").toLowerCase()}`;
    return detail;
  }

  static reason(error) {
    if (/interrupt/i.test(error.message)) return "That ran for too long, so it was stopped.";
    return `SQLite says: ${String(error.message).replace(/^.*?result code \d+: /, "")}.`;
  }

  /** Golf's words for a score. */
  static score(strokes, par, record) {
    if (strokes <= record) return { id: "birdie", name: "Birdie: as good as our best", points: -1 };
    if (strokes <= par) return { id: "par", name: "Par", points: 0 };
    if (strokes <= par * 4) return { id: "bogey", name: "Bogey: close, but there is a better line", points: 1 };
    return { id: "rough", name: "In the rough", points: 2 };
  }
}
