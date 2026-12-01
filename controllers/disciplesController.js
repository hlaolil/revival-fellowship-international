// Growing as Disciples – the members' area at /disciples.
//
// Three levels of access, each a signed cookie like the admin panel's:
//   member      – read the sessions, the schedule and the rubric
//   facilitator – also fill in the weekly register and enter rubric scores
//   admin       – the existing /admin login, which can do both as well
const crypto = require('crypto');
const C = require('../lib/curriculum');
const G = require('../lib/groups');

// The fallback passwords below are in a public repository, so they are only ever
// used when running locally. In production the area stays shut until the real
// passwords are set, rather than quietly going live with a password anyone can read.
const IN_CLOUD = Boolean(process.env.VERCEL || process.env.RENDER);
const MEMBER_PASSWORD      = process.env.DISCIPLES_PASSWORD   || (IN_CLOUD ? '' : 'rfi-disciples-2026');
const FACILITATOR_PASSWORD = process.env.FACILITATOR_PASSWORD || (IN_CLOUD ? '' : 'rfi-facilitator-2026');
const ADMIN_PASSWORD       = process.env.ADMIN_PASSWORD || 'rfi-admin-2026';
const SESSION_TTL_MS = 30 * 24 * 3600000;   // a month: members read on their phones

const CONFIGURED = Boolean(MEMBER_PASSWORD && FACILITATOR_PASSWORD);
const MISSING = [
  MEMBER_PASSWORD ? null : 'DISCIPLES_PASSWORD',
  FACILITATOR_PASSWORD ? null : 'FACILITATOR_PASSWORD',
].filter(Boolean);

const SECRETS = { member: MEMBER_PASSWORD, facilitator: FACILITATOR_PASSWORD };

function sign(role, expires) {
  return crypto.createHmac('sha256', SECRETS[role] || '')
    .update(`rfi-disciples:${role}:${expires}`).digest('hex');
}

function makeToken(role) {
  const expires = Date.now() + SESSION_TTL_MS;
  return `${role}.${expires}.${sign(role, expires)}`;
}

function readToken(token) {
  const [role, expires, sig] = String(token || '').split('.');
  if (!SECRETS[role] || !expires || !sig || Number(expires) < Date.now()) return null;
  const expected = Buffer.from(sign(role, expires));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return role;
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// The admin cookie is signed with the admin password; accept it here too.
function adminSignedIn(req) {
  const [expires, sig] = String(req.cookies?.rfi_admin || '').split('.');
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = Buffer.from(
    crypto.createHmac('sha256', ADMIN_PASSWORD).update(`rfi-admin:${expires}`).digest('hex'));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

function roleOf(req) {
  if (adminSignedIn(req)) return 'admin';
  return readToken(req.cookies?.rfi_disciples);
}

const canWrite = role => role === 'facilitator' || role === 'admin';

function render(req, res, view, data) {
  const role = roleOf(req);
  res.render(view, {
    title: data.title,
    currentYear: new Date().getFullYear(),
    lastModified: new Date().toLocaleString(),
    activePage: 'disciples',
    role,
    canWrite: canWrite(role),
    books: C.BOOKS,
    fmt: C.formatDate,
    ...data,
  });
}

// ── Auth ──────────────────────────────────────────────────────────────────────

// Shown instead of the area when the passwords have not been set on the server.
function notConfigured(req, res) {
  res.status(503).render('disciples-setup', {
    title: 'Growing as Disciples',
    currentYear: new Date().getFullYear(),
    lastModified: new Date().toLocaleString(),
    activePage: 'disciples',
    missing: MISSING,
  });
}

exports.requireMember = (req, res, next) => {
  if (!CONFIGURED && !adminSignedIn(req)) return notConfigured(req, res);
  if (roleOf(req)) return next();
  const back = encodeURIComponent(req.originalUrl);
  res.redirect(`/disciples/login?next=${back}`);
};

exports.requireFacilitator = (req, res, next) => {
  if (!CONFIGURED && !adminSignedIn(req)) return notConfigured(req, res);
  const role = roleOf(req);
  if (canWrite(role)) return next();
  if (role) {
    return res.status(403).render('disciples-denied', {
      title: 'Facilitators only',
      currentYear: new Date().getFullYear(),
      lastModified: new Date().toLocaleString(),
      activePage: 'disciples', role, canWrite: false,
    });
  }
  res.redirect(`/disciples/login?next=${encodeURIComponent(req.originalUrl)}`);
};

exports.loginForm = (req, res) => {
  if (!CONFIGURED) return notConfigured(req, res);
  if (roleOf(req)) return res.redirect('/disciples');
  render(req, res, 'disciples-login', {
    title: 'Growing as Disciples', error: null, next: req.query.next || '/disciples',
  });
};

exports.doLogin = (req, res) => {
  if (!CONFIGURED) return notConfigured(req, res);
  const given = String(req.body.password || '');
  const next = String(req.body.next || '/disciples');
  const safeNext = next.startsWith('/disciples') ? next : '/disciples';
  let role = null;
  if (given && safeEqual(given, FACILITATOR_PASSWORD)) role = 'facilitator';
  else if (given && safeEqual(given, MEMBER_PASSWORD)) role = 'member';
  if (!role) {
    return render(req, res, 'disciples-login', {
      title: 'Growing as Disciples',
      error: 'That password was not recognised. Please check with your facilitator.',
      next: safeNext,
    });
  }
  res.cookie('rfi_disciples', makeToken(role), {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL || process.env.RENDER),
    maxAge: SESSION_TTL_MS,
  });
  res.redirect(safeNext);
};

exports.logout = (req, res) => {
  res.clearCookie('rfi_disciples');
  res.redirect('/disciples/login');
};

// ── Reading ───────────────────────────────────────────────────────────────────

exports.home = (req, res) => {
  const current = C.currentSession();
  const next = C.nextSession();
  const comp = C.componentOf(current.n);
  const adult = C.session('adult', current.n);
  const children = C.session('children', current.n);
  render(req, res, 'disciples-home', {
    title: 'Growing as Disciples',
    current, next, comp, adult, children,
    components: C.components(),
    breaks: next ? C.breaksBefore(next.n) : [],
    totalSessions: C.schedule().sessions.length,
  });
};

exports.contents = (req, res) => {
  const bookKey = C.bookByKey(req.query.book).key;
  render(req, res, 'disciples-contents', {
    title: 'All sessions',
    bookKey,
    outline: C.outline(bookKey),
    current: C.currentSession(),
  });
};

exports.session = (req, res, nextFn) => {
  const n = Number(req.params.n);
  const bookKey = C.bookByKey(req.query.book).key;
  const data = C.session(bookKey, n);
  if (!data) return nextFn();
  const total = C.schedule().sessions.length;
  render(req, res, 'disciples-session', {
    title: `Session ${n} · ${data.title}`,
    n, bookKey, data,
    book: C.bookByKey(bookKey),
    date: (C.schedule().sessions.find(s => s.n === n) || {}).date,
    comp: C.componentOf(n),
    prev: n > 1 ? n - 1 : null,
    next: n < total ? n + 1 : null,
    breaks: C.breaksBefore(n),
    isAdult: bookKey === 'adult',
  });
};

exports.schedule = (req, res) => {
  const sched = C.schedule();
  // One row per Sunday, sessions and breaks together, as on the printed sheet.
  const byDate = new Map();
  sched.sessions.forEach(s => byDate.set(s.date, { date: s.date, n: s.n }));
  sched.breaks.forEach(b => byDate.set(b.date, { date: b.date, reason: b.reason }));
  const rows = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
  const titles = new Map(C.sessions('adult').map(s => [s.n, s.title]));
  rows.forEach(r => { if (r.n) r.title = titles.get(r.n); });
  render(req, res, 'disciples-schedule', {
    title: 'Session schedule',
    rows,
    components: C.components(),
    sessions: sched.sessions,
    current: C.currentSession(),
    breakCount: sched.breaks.length,
  });
};

exports.rubricPage = (req, res) => {
  render(req, res, 'disciples-rubric', {
    title: 'Assessment rubric',
    rubric: C.rubric(),
    components: C.components(),
  });
};

// ── Facilitator: register ─────────────────────────────────────────────────────

exports.registerPick = async (req, res) => {
  const groups = await G.listGroups();
  const current = C.currentSession();
  render(req, res, 'disciples-register-pick', {
    title: 'Attendance register',
    groups, current,
    sessions: C.schedule().sessions,
    titles: new Map(C.sessions('adult').map(s => [s.n, s.title])),
  });
};

exports.registerForm = async (req, res, nextFn) => {
  const n = Number(req.params.n);
  const group = await G.getGroup(req.params.groupId);
  const data = C.session('adult', n);
  if (!group || !data) return nextFn();
  const saved = await G.getRegister(group._id, n);
  const byId = new Map((saved?.rows || []).map(r => [r.memberId, r]));
  const rows = (group.members || []).filter(m => m.active).map(m => ({
    memberId: m.id, name: m.name, ...G.TICKS.reduce((o, t) => {
      o[t.key] = Boolean(byId.get(m.id)?.[t.key]); return o;
    }, {}),
  }));
  render(req, res, 'disciples-register', {
    title: `Register · Session ${n}`,
    n, group, rows, saved,
    ticks: G.TICKS,
    sessionTitle: data.title,
    date: (C.schedule().sessions.find(s => s.n === n) || {}).date,
    comp: C.componentOf(n),
    saved_: Boolean(req.query.saved),
  });
};

exports.registerSave = async (req, res) => {
  const n = Number(req.params.n);
  const groupId = req.params.groupId;
  const group = await G.getGroup(groupId);
  if (!group) return res.redirect('/disciples/register');
  const ids = [].concat(req.body.memberId || []);
  const names = [].concat(req.body.memberName || []);
  const rows = ids.map((id, i) => {
    const row = { memberId: id, name: names[i] || '' };
    G.TICKS.forEach(t => {
      row[t.key] = [].concat(req.body[t.key] || []).includes(id);
    });
    return row;
  });
  await G.saveRegister(groupId, n, {
    rows, timeliness: req.body.timeliness === 'on' || req.body.timeliness === '1',
    note: req.body.note,
  });
  res.redirect(`/disciples/register/${groupId}/${n}?saved=1`);
};

// ── Facilitator: scores ───────────────────────────────────────────────────────

exports.scores = async (req, res) => {
  const groups = await G.listGroups();
  const chosen = req.query.group
    ? groups.find(g => String(g._id) === String(req.query.group))
    : groups[0];
  let rows = [];
  let registers = [];
  if (chosen) {
    const scores = await G.getScores(chosen._id);
    registers = await G.registersForGroup(chosen._id);
    const byComp = new Map(scores.map(s => [s.component, s]));
    rows = C.components().map(c => {
      const s = byComp.get(c.no) || {};
      const d = G.registerTotal(registers, c.from, c.to);
      return {
        comp: c,
        a: s.a || 0, b: s.b || 0, c: s.c || 0, d,
        total: (s.a || 0) + (s.b || 0) + (s.c || 0) + d,
        entered: Boolean(s.updatedAt),
      };
    });
  }
  render(req, res, 'disciples-scores', {
    title: 'Rubric scores',
    groups, chosen, rows, registers,
    grand: rows.reduce((t, r) => t + r.total, 0),
    rubric: C.rubric(),
  });
};

exports.scoreSave = async (req, res) => {
  const { groupId, component } = req.params;
  await G.saveScore(groupId, component, {
    a: req.body.a, b: req.body.b, c: req.body.c,
  });
  res.redirect(`/disciples/scores?group=${groupId}&saved=${component}`);
};

exports.roleOf = roleOf;
