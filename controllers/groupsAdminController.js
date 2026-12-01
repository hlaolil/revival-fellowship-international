// Admin panel – life groups and their rosters for Growing as Disciples.
const { getDb } = require('../lib/db');
const G = require('../lib/groups');
const C = require('../lib/curriculum');

function adminRender(res, view, data) {
  res.render(view, {
    currentYear: new Date().getFullYear(),
    lastModified: new Date().toLocaleString(),
    activePage: '',
    ...data,
  });
}

exports.list = async (req, res) => {
  const groups = await G.listGroups();
  // How far each group has got with its registers, so the office can see who is behind.
  const db = await getDb();
  const counts = await db.collection('registers').aggregate([
    { $group: { _id: '$groupId', filled: { $sum: 1 }, total: { $sum: '$total' } } },
  ]).toArray();
  const byId = new Map(counts.map(c => [c._id, c]));
  groups.forEach(g => {
    const c = byId.get(String(g._id)) || {};
    g.registersFilled = c.filled || 0;
    g.registerPoints = c.total || 0;
  });
  // Life group names already typed on membership forms, offered for import.
  const named = (await db.collection('members').distinct('lifeGroup')).filter(Boolean).sort();
  adminRender(res, 'admin-groups', {
    title: 'Life Groups',
    currentSection: 'groups',
    groups,
    namedGroups: named,
    totalSessions: C.schedule().sessions.length,
    saved: req.query.saved || '',
  });
};

exports.create = async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name) await G.createGroup({ name, facilitator: req.body.facilitator });
  res.redirect('/admin/groups?saved=created');
};

exports.update = async (req, res) => {
  await G.updateGroup(req.params.id, req.body);
  res.redirect('/admin/groups?saved=updated');
};

exports.remove = async (req, res) => {
  await G.deleteGroup(req.params.id);
  res.redirect('/admin/groups?saved=deleted');
};

exports.memberAdd = async (req, res) => {
  const names = String(req.body.name || '')
    .split('\n').map(s => s.trim()).filter(Boolean);
  for (const n of names) await G.addMember(req.params.id, n);
  res.redirect('/admin/groups?saved=member');
};

exports.memberToggle = async (req, res) => {
  const group = await G.getGroup(req.params.id);
  const member = (group?.members || []).find(m => m.id === req.params.memberId);
  if (member) await G.setMemberActive(req.params.id, req.params.memberId, !member.active);
  res.redirect('/admin/groups');
};

exports.memberRemove = async (req, res) => {
  await G.removeMember(req.params.id, req.params.memberId);
  res.redirect('/admin/groups?saved=removed');
};

// Pull names from the membership forms whose "life group" matches a chosen name.
exports.importMembers = async (req, res) => {
  const group = await G.getGroup(req.params.id);
  const source = String(req.body.source || '').trim();
  if (group && source) {
    const db = await getDb();
    const rows = await db.collection('members')
      .find({ lifeGroup: source }).sort({ lastName: 1, firstName: 1 }).toArray();
    const have = new Set((group.members || []).map(m => m.name.toLowerCase()));
    for (const r of rows) {
      const name = [r.firstName, r.lastName].filter(Boolean).join(' ').trim();
      if (name && !have.has(name.toLowerCase())) {
        await G.addMember(group._id, name);
        have.add(name.toLowerCase());
      }
    }
  }
  res.redirect('/admin/groups?saved=imported');
};
