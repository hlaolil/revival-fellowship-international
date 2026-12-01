// Growing as Disciples – the 116-session curriculum, read from data/curriculum/*.json.
// The content is fixed, so it lives in files rather than MongoDB and is cached per instance.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../data/curriculum');
const cache = {};

function load(name) {
  if (!cache[name]) {
    cache[name] = JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'));
  }
  return cache[name];
}

// The three books a member can read a session in.
const BOOKS = [
  { key: 'adult',       file: 'adult',       label: 'Adult',               short: 'Adult' },
  { key: 'children',    file: 'children-en', label: "Children's (English)", short: 'Children' },
  { key: 'children-se', file: 'children-se', label: "Bana (Sesotho)",       short: 'Sesotho' },
];

const bookByKey = key => BOOKS.find(b => b.key === key) || BOOKS[0];

const components = () => load('components');
const schedule   = () => load('schedule');
const rubric     = () => load('rubric');

const sessions = bookKey => load(bookByKey(bookKey).file);

function session(bookKey, n) {
  const list = sessions(bookKey);
  return list.find(s => s.n === Number(n)) || null;
}

// Every book has the same 116 sessions, so the adult list drives navigation.
function sessionDate(n) {
  const row = schedule().sessions.find(s => s.n === Number(n));
  return row ? new Date(`${row.date}T00:00:00Z`) : null;
}

function componentOf(n) {
  return components().find(c => Number(n) >= c.from && Number(n) <= c.to) || null;
}

// The session for a given day: the one whose Sunday is nearest and not in the future,
// falling back to the first session before the course begins.
function currentSession(now = new Date()) {
  const list = schedule().sessions;
  const today = now.toISOString().slice(0, 10);
  let current = list[0];
  for (const row of list) {
    if (row.date <= today) current = row;
    else break;
  }
  return current;
}

// The next session still to come, or null once the course has finished.
function nextSession(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return schedule().sessions.find(row => row.date > today) || null;
}

// Breaks between two sessions, so a member can see why there is no meeting.
function breaksBefore(n) {
  const list = schedule().sessions;
  const row = list.find(s => s.n === Number(n));
  const prev = list.find(s => s.n === Number(n) - 1);
  if (!row || !prev) return [];
  return schedule().breaks.filter(b => b.date > prev.date && b.date < row.date);
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

// Sessions grouped under their component, for the contents page.
function outline(bookKey) {
  const list = sessions(bookKey);
  const dates = schedule().sessions;
  return components().map(c => ({
    ...c,
    sessions: list
      .filter(s => s.n >= c.from && s.n <= c.to)
      .map(s => ({
        n: s.n,
        title: s.title,
        date: (dates.find(d => d.n === s.n) || {}).date,
      })),
  }));
}

module.exports = {
  BOOKS, bookByKey, components, schedule, rubric, sessions, session,
  sessionDate, componentOf, currentSession, nextSession, breaksBefore,
  formatDate, outline,
};
