// Life groups, their members, the weekly attendance register and the rubric scores.
const crypto = require('crypto');
const { getDb, toObjectId } = require('./db');

// Register scoring, straight off the printed form.
const TICKS = [
  { key: 'notEngaged', label: 'But not engaged', points: 1, side: 'present' },
  { key: 'engaged',    label: 'Engaged',         points: 2, side: 'present' },
  { key: 'visitor',    label: 'Visitor',         points: 1, side: 'present' },
  { key: 'readHeard',  label: 'Read or heard',   points: 1, side: 'absent'  },
  { key: 'responded',  label: 'Responded',       points: 1, side: 'absent'  },
];

const rowTotal = row => TICKS.reduce((sum, t) => sum + (row[t.key] ? t.points : 0), 0);

// ── Groups ────────────────────────────────────────────────────────────────────

async function listGroups() {
  const db = await getDb();
  return db.collection('groups').find({}).sort({ name: 1 }).toArray();
}

async function getGroup(id) {
  const db = await getDb();
  const _id = toObjectId(id);
  return _id ? db.collection('groups').findOne({ _id }) : null;
}

async function createGroup({ name, facilitator }) {
  const db = await getDb();
  const doc = {
    name: String(name || '').trim(),
    facilitator: String(facilitator || '').trim(),
    members: [],
    createdAt: new Date(),
  };
  if (!doc.name) throw new Error('A life group needs a name.');
  await db.collection('groups').insertOne(doc);
  return doc;
}

async function updateGroup(id, { name, facilitator }) {
  const db = await getDb();
  const _id = toObjectId(id);
  if (!_id) return;
  await db.collection('groups').updateOne({ _id }, {
    $set: { name: String(name || '').trim(), facilitator: String(facilitator || '').trim() },
  });
}

async function deleteGroup(id) {
  const db = await getDb();
  const _id = toObjectId(id);
  if (!_id) return;
  await db.collection('groups').deleteOne({ _id });
  await db.collection('registers').deleteMany({ groupId: String(id) });
  await db.collection('rubric_scores').deleteMany({ groupId: String(id) });
}

// Members live inside the group document: the lists are short and always read together.
async function addMember(groupId, name) {
  const db = await getDb();
  const _id = toObjectId(groupId);
  const clean = String(name || '').trim();
  if (!_id || !clean) return;
  await db.collection('groups').updateOne({ _id }, {
    $push: { members: { id: crypto.randomUUID(), name: clean, active: true } },
  });
}

async function setMemberActive(groupId, memberId, active) {
  const db = await getDb();
  const _id = toObjectId(groupId);
  if (!_id) return;
  await db.collection('groups').updateOne(
    { _id, 'members.id': String(memberId) },
    { $set: { 'members.$.active': Boolean(active) } },
  );
}

async function removeMember(groupId, memberId) {
  const db = await getDb();
  const _id = toObjectId(groupId);
  if (!_id) return;
  await db.collection('groups').updateOne({ _id }, {
    $pull: { members: { id: String(memberId) } },
  });
}

// ── Register ──────────────────────────────────────────────────────────────────

async function getRegister(groupId, sessionNo) {
  const db = await getDb();
  return db.collection('registers').findOne({
    groupId: String(groupId), session: Number(sessionNo),
  });
}

async function saveRegister(groupId, sessionNo, { rows, timeliness, note }) {
  const db = await getDb();
  const clean = (rows || []).map(r => {
    const row = { memberId: String(r.memberId || ''), name: String(r.name || '') };
    TICKS.forEach(t => { row[t.key] = Boolean(r[t.key]); });
    row.total = rowTotal(row);
    return row;
  });
  const total = clean.reduce((s, r) => s + r.total, 0) + (timeliness ? 1 : 0);
  await db.collection('registers').updateOne(
    { groupId: String(groupId), session: Number(sessionNo) },
    {
      $set: {
        rows: clean,
        timeliness: timeliness ? 1 : 0,
        note: String(note || '').trim(),
        total,
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
  return total;
}

async function registersForGroup(groupId) {
  const db = await getDb();
  return db.collection('registers')
    .find({ groupId: String(groupId) }).sort({ session: 1 }).toArray();
}

// ── Rubric ────────────────────────────────────────────────────────────────────

async function getScores(groupId) {
  const db = await getDb();
  return db.collection('rubric_scores')
    .find({ groupId: String(groupId) }).sort({ component: 1 }).toArray();
}

async function saveScore(groupId, component, { a, b, c }) {
  const db = await getDb();
  const num = v => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };
  await db.collection('rubric_scores').updateOne(
    { groupId: String(groupId), component: Number(component) },
    {
      $set: {
        a: Math.min(num(a), 15),
        b: Math.min(num(b), 5),
        c: num(c),
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

// Criterion D comes off the registers for the sessions inside that component.
function registerTotal(registers, from, to) {
  return registers
    .filter(r => r.session >= from && r.session <= to)
    .reduce((sum, r) => sum + (r.total || 0), 0);
}

module.exports = {
  TICKS, rowTotal,
  listGroups, getGroup, createGroup, updateGroup, deleteGroup,
  addMember, setMemberActive, removeMember,
  getRegister, saveRegister, registersForGroup,
  getScores, saveScore, registerTotal,
};
