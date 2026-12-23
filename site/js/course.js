/**
 * The library's data and the nine holes. The data is made by arithmetic, not chance, so
 * every player gets the same rows and the same count for the same index.
 */
export const DATA = `
CREATE TABLE members(id INTEGER PRIMARY KEY, email TEXT, name TEXT, city TEXT, joined TEXT);
CREATE TABLE books(id INTEGER PRIMARY KEY, title TEXT, author TEXT, shelf TEXT, year INTEGER);
CREATE TABLE loans(id INTEGER PRIMARY KEY, member_id INTEGER, book_id INTEGER, taken_on TEXT, due_on TEXT, returned_on TEXT, fine INTEGER);
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<8000)
INSERT INTO members SELECT i, CASE i%3 WHEN 0 THEN 'Reader'||i||'@Campus.edu' ELSE 'reader'||i||'@campus.edu' END,
  'Reader '||i, 'City '||((i*37)%80), date('2021-01-01','+'||((i*53)%1800)||' days') FROM n;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5000)
INSERT INTO books SELECT i, 'Title '||((i*7919)%5000), 'Author '||((i*31)%700), char(65+(i*11)%26)||'-'||((i*17)%90), 1950+(i*13)%76 FROM n;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<60000),
  r(i, member, book, day) AS (SELECT i, 1+(((i*2654435761)%4294967296)>>9)%8000, 1+(((i*1597334677)%4294967296)>>11)%5000, (((i*3812015801)%4294967296)>>13)%1000 FROM n)
INSERT INTO loans SELECT i, member, book, date('2024-01-01','+'||day||' days'), date('2024-01-15','+'||day||' days'),
  CASE WHEN i%400=0 THEN NULL ELSE date('2024-01-01','+'||(day+(i*7)%28)||' days') END,
  CASE WHEN i%9=0 THEN (i%5+1)*10 ELSE 0 END FROM r;
`;

/**
 * Each hole: queries to speed up, how many indexes are allowed, par, and the lesson shown
 * once the hole is done. "best" is our own answer; tests check that it beats par.
 */
export const HOLES = [
  {
    name: "The desk queue",
    story: "A reader is at the desk. Staff look up their loans, and the whole loans table gets read for one person.",
    queries: ["SELECT id, book_id, due_on FROM loans WHERE member_id = 4021"],
    clubs: 1, par: 80, stuck: "Index the one column the WHERE clause tests.",
    best: ["CREATE INDEX a ON loans(member_id)"],
    lesson: "An index is a sorted copy of a column with a pointer to each row. Sorted means searchable: a few hops down the tree replace 60,000 comparisons.",
  },
  {
    name: "Order matters",
    story: "One book's loans since June 2026, for the shelf report. Two columns are tested, and only one order of them works well.",
    queries: ["SELECT id, member_id FROM loans WHERE taken_on >= '2026-06-01' AND book_id = 1207"],
    clubs: 1, par: 40, stuck: "An index can use many = columns, then one range. Which column has the = ?",
    best: ["CREATE INDEX a ON loans(book_id, taken_on)"],
    lesson: "Put the = column first and the range second. The matching rows then sit side by side. The other way round, every loan since June is read to find one book's.",
  },
  {
    name: "No sorting on the green",
    story: "The front page shows the ten newest members. Each visit sorts all 8,000 of them.",
    queries: ["SELECT id, name, joined FROM members ORDER BY joined DESC LIMIT 10"],
    clubs: 1, par: 90, stuck: "What if the rows were already in the right order?",
    best: ["CREATE INDEX a ON members(joined)"],
    lesson: "An index is already sorted, and SQLite can walk it backwards. With LIMIT it stops after ten rows, so nothing is sorted at all.",
  },
  {
    name: "Never leave the index",
    story: "Total fines for one day's loans. The index finds the rows quickly, but can it answer without visiting them?",
    queries: ["SELECT sum(fine) FROM loans WHERE taken_on = '2025-03-14'"],
    clubs: 1, par: 225, stuck: "Every trip back to the table costs strokes. Carry the column you need with you.",
    best: ["CREATE INDEX a ON loans(taken_on, fine)"],
    lesson: "When the index holds every column the query needs, SQLite never opens the table. The plan calls this a covering index.",
  },
  {
    name: "Dogleg join",
    story: "Which readers in City 36 have had a book by Author 1? Three tables, and two clubs in the bag.",
    queries: ["SELECT DISTINCT m.name FROM books b JOIN loans l ON l.book_id = b.id JOIN members m ON m.id = l.member_id WHERE b.author = 'Author 1' AND m.city = 'City 36'"],
    clubs: 2, par: 1200, stuck: "Start from the smallest set of rows, then make the next hop cheap.",
    best: ["CREATE INDEX a ON books(author)", "CREATE INDEX b ON loans(book_id, member_id)"],
    lesson: "A join is a loop inside a loop. Index the filter that starts it, then the column each inner step looks up. Members needs nothing: its id is already a key.",
  },
  {
    name: "The capital letter",
    story: "Sign-in ignores capitals, so the query lowercases every email. A plain index on email is no help. Try it and see.",
    queries: ["SELECT id, name FROM members WHERE lower(email) = 'reader4242@campus.edu'"],
    clubs: 1, par: 30, stuck: "You can index the result of an expression, not only a column.",
    best: ["CREATE INDEX a ON members(lower(email))"],
    lesson: "A function hides the column from the index. Index the same expression the query uses, and the search works again.",
  },
  {
    name: "The small bag",
    story: "The overdue list: loans not returned yet. That is 150 rows in 60,000, so your index may take no more than 5 pages of disk.",
    queries: ["SELECT id, member_id, due_on FROM loans WHERE returned_on IS NULL ORDER BY due_on"],
    clubs: 1, par: 1300, pages: 5, stuck: "CREATE INDEX can end with a WHERE clause.",
    best: ["CREATE INDEX a ON loans(due_on, member_id) WHERE returned_on IS NULL"],
    lesson: "A partial index holds only the rows its WHERE clause keeps. It is small, quick to update and, here, already in order.",
  },
  {
    name: "Group stage",
    story: "How many loans did each member make? Grouping builds a sorted copy of the whole table first.",
    queries: ["SELECT member_id, count(*) FROM loans GROUP BY member_id"],
    clubs: 1, par: 530000, stuck: "Every row must be counted. The waste is in the sorting.",
    best: ["CREATE INDEX a ON loans(member_id)"],
    lesson: "Every loan still has to be counted, so no index makes this instant. In index order, equal members arrive together and the sort disappears. Know which holes are long ones.",
  },
  {
    name: "One club, three shots",
    story: "Three screens, one index. Every extra index slows down each new loan, so find the one that serves them all.",
    queries: [
      "SELECT id FROM loans WHERE member_id = 77 AND taken_on >= '2026-01-01'",
      "SELECT max(taken_on) FROM loans WHERE member_id = 512",
      "SELECT book_id FROM loans WHERE member_id = 4021 ORDER BY taken_on DESC LIMIT 3",
    ],
    clubs: 1, par: 60, stuck: "All three start with the same column. What do they do next?",
    best: ["CREATE INDEX a ON loans(member_id, taken_on, book_id)"],
    lesson: "One well-ordered index can search, find the latest and return rows in order. Look for it before you add a second.",
  },
];
