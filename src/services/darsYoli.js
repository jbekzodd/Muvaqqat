const K = require('./kitoblar');
const G = require('./groups');
const staffSvc = require('./staff');
const school = require('./school');
const logger = require('../utils/logger');

/**
 * Ustoz tomoni: guruh kitobning qaysi mavzusida, mavzuni ochish, "O'tildi" qilish va uyga vazifani o'quvchilarga yuborish.
 * Dars xonasi (/api/class/:code/kitob) va ustoz sahifasi (/api/admin/kitob) shu yerdan foydalanadi.
 */

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const siteUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const db = () => require('../config/database').supabase;

const all = (staff) => staffSvc.can(staff, 'groups');
const myGroups = async (staff) => (await G.list({ teacherId: all(staff) ? null : staff.id, activeOnly: true })).map((g) => ({ id: g.id, name: g.name }));
const checkGroup = async (staff, id) => { const g = id && await G.get(id); if (!g || !(all(staff) || g.teacher_id === staff.id)) fail('Bu guruh sizniki emas.', 403); return g; };
const approved = async (groupId) => (await G.members(groupId)).filter((s) => school.isApproved(s));

// Ustoz o'zgartirib saqlagan mavzu nusxalari: {"b2-plus:3": studiya id}
const copies = async (staffId) => {
  const { data, error } = await db().from('studies').select('id, topic:data->>topic').eq('staff_id', String(staffId)).not('data->>topic', 'is', null).order('updated_at', { ascending: true });
  if (error) { logger.warn(`Mavzu nusxalari: ${error.message}`); return {}; }
  return Object.fromEntries((data || []).filter((x) => x.topic).map((x) => [x.topic, x.id]));
};

const panel = async (staff, { groupId = null, fixed = false } = {}) => {
  const groups = fixed ? [] : await myGroups(staff);
  const gid = groupId || (groups.length === 1 ? groups[0].id : null);
  const g = gid ? await checkGroup(staff, gid) : null;
  const [view, students, own] = await Promise.all([K.overview(gid), gid ? approved(gid) : [], copies(staff.id)]);
  return { groups, group: g ? { id: g.id, name: g.name } : null, students: students.map((s) => ({ id: s.id, name: s.name, tg: !!s.telegram_id })), own, ...view };
};

// Studiya mazmuni: ustozning o'z nusxasi bo'lsa, o'sha; asl: true — kitobdagi asl holati
const study = async (staff, { book, no, asl = false }) => {
  const b = await K.get(book); if (!b) fail('Kitob topilmadi. Kitoblar hali yuklanmagan bo\'lishi mumkin.', 404);
  const mine = asl ? null : (await copies(staff.id))[`${b.id}:${Number(no)}`];
  if (mine) return require('../class/library').get(staff.id, `s:${mine}`);
  return { ...K.topicStudy(b, no), source: 'book' };
};

const notify = async (fresh, students, b, t) => {
  const bot = require('../bot').bot; const base = siteUrl(); const books = await K.books(); let sent = 0;
  for (const f of fresh) {
    const s = students.find((x) => String(x.id) === f.id); if (!s?.telegram_id) continue;
    const pages = f.pages.map((p) => { const [id, bet] = p.split(':'); return { id, bet, name: `${books.get(id).short} ${bet}-bet`, n: books.get(id).pages[bet].ex.length }; });
    const kb = pages.map((p) => [...(base.startsWith('https://') ? [{ text: `📱 ${p.name}`, web_app: { url: `${base}/app/bet.html?b=${p.id}&p=${p.bet}` } }] : []), { text: '📷 Rasm yuborish', callback_data: `bet:${p.id}:${p.bet}` }]);
    const text = `📖 <b>${t.no}. ${esc(t.title)}</b> mavzusi o'tildi.\n\n📝 Uyga vazifa: ${pages.map((p) => `<b>${esc(p.name)}</b> (${p.n} ta mashq)`).join(', ')}.\n\nKitobda yechib, betning rasmini yuboring yoki shu yerda, telefonda yeching. Bot javoblarni o'zi tekshiradi.`;
    try { await bot.telegram.sendMessage(s.telegram_id, text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } }); sent += 1; } catch (e) { logger.warn(`Uyga vazifa xabari (${s.name}): ${e.message}`); }
  }
  return sent;
};

const done = async (staff, { groupId, book, no, pages, students }) => {
  await checkGroup(staff, groupId); const members = await approved(groupId); const b = await K.get(book); const t = K.topicOf(b, no); if (!t) fail('Bu mavzu topilmadi.', 404);
  const fresh = await K.passed(groupId, { id: book, no, pages, students, members: members.map((s) => s.id) });
  return { given: fresh.length, sent: await notify(fresh, members, b, t) };
};
const undo = async (staff, { groupId, book, no }) => { await checkGroup(staff, groupId); await K.undo(groupId, book, no); };
const opened = async (staff, { groupId, book, no }) => { await checkGroup(staff, groupId); await K.opened(groupId, book, no); };
const results = async (staff, { groupId, book, no }) => { await checkGroup(staff, groupId); return K.results(groupId, book, no, await approved(groupId)); };

module.exports = { panel, study, done, undo, opened, results };
