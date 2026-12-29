const { Markup } = require('telegraf');
const logger = require('../../utils/logger');
const { supabase } = require('../../config/database');
const staffSvc = require('../../services/staff');
const G = require('../../services/groups');
const Msg = require('../../services/messages');
const Student = require('../../models/Student');

/**
 * Xodimlar (ega, admin, ustoz, xodim) uchun bot menyulari va
 * ustoz ↔ o'quvchi yozishmalari, davomat.
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const siteUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const appUrl = () => (siteUrl().startsWith('https://') ? `${siteUrl()}/app/${process.env.RENDER_GIT_COMMIT ? `?v=${process.env.RENDER_GIT_COMMIT.slice(0, 7)}` : ''}` : null);

// Yozishma kutilmoqda: telegramId -> { type: 'to_students' | 'to_staff', groupId?, studentId?, staffId? }
const relay = new Map();
// Davomat belgilanmoqda: telegramId -> { groupId, day, students, marks }
const att = new Map();

// ---------------- Xodimni aniqlash (kesh bilan) ----------------

const cache = new Map(); // tgId -> { staff, at }
const TTL = 60 * 1000;

const loadStaff = async (ctx) => {
  const id = ctx.from?.id;
  if (!id) return null;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.staff;
  let s = await staffSvc.byTelegramId(id);
  // Eski usul: TELEGRAM_ADMIN username — egaga Telegram ID'sini bog'lab qo'yamiz
  if (!s && ctx.from.username && ctx.from.username === (process.env.TELEGRAM_ADMIN || 'jovliyev_bekzod')) {
    const owner = await staffSvc.owner();
    if (owner && !owner.telegram_id) {
      const { data } = await supabase.from('staff').update({ telegram_id: id }).eq('id', owner.id).select('*').single();
      s = data;
    } else if (owner && Number(owner.telegram_id) === id) s = owner;
  }
  cache.set(id, { staff: s || null, at: Date.now() });
  return s || null;
};
const forget = (tgId) => cache.delete(tgId);

const middleware = async (ctx, next) => {
  try { ctx.staff = await loadStaff(ctx); } catch (e) { logger.warn(`Xodimni aniqlab bo'lmadi: ${e.message}`); ctx.staff = null; }
  return next();
};

const isBoss = (s) => s && ['owner', 'admin'].includes(s.role);

// Xodim ko'radigan guruhlar: "groups" ruxsati bo'lsa — hammasi, aks holda o'zinikilar
const myGroups = async (s) => G.list({ teacherId: staffSvc.can(s, 'groups') ? null : s.id, activeOnly: true });
const canGroup = (s, g) => staffSvc.can(s, 'groups') || g.teacher_id === s.id;

const answer = async (ctx, text) => { if (ctx.callbackQuery) { try { await ctx.answerCbQuery(text); } catch (_) { /* eski */ } } };
const show = async (ctx, text, rows) => {
  const extra = { parse_mode: 'HTML', disable_web_page_preview: true, ...Markup.inlineKeyboard(rows) };
  if (ctx.callbackQuery) {
    // Bosh menyu logotipli rasm bo'lsa — rasm ostidagi matnni tahrirlaymiz
    const isPhoto = !!ctx.callbackQuery.message?.photo;
    try {
      if (!isPhoto) return await ctx.editMessageText(text, extra);
      if (text.length <= 1024) return await ctx.editMessageCaption(text, extra);
      try { await ctx.deleteMessage(); } catch (_) { /* eski */ }
    } catch (e) { if (String(e.description || e.message).includes('not modified')) return; }
  }
  return ctx.reply(text, extra);
};
const back = (to = 'btn_back', label = '◀️ Orqaga') => [Markup.button.callback(label, to)];
const deny = (ctx) => show(ctx, "⛔ Bu bo'lim uchun ruxsatingiz yo'q. Egaga murojaat qiling.", [back()]);

// ---------------- Bosh menyu ----------------

const menu = async (ctx, s) => {
  const today = (await myGroups(s)).filter((g) => (g.days || []).includes(G.nowTashkent().weekday));
  const name = esc(s.name || ctx.from.first_name);
  const rows = [];
  if (appUrl()) rows.push([Markup.button.webApp('♟ LIVO Chess ilovasi', appUrl())]);
  rows.push([Markup.button.callback(`📅 Bugungi darslar (${today.length})`, 'st_today'), Markup.button.callback('👥 Guruhlarim', 'st_groups')]);
  rows.push([Markup.button.callback('✉️ Xabar yuborish', 'st_msg'), Markup.button.callback('📝 Vazifa berish', 'st_hw')]);
  rows.push([Markup.button.callback('✅ Davomat', 'st_att'), Markup.button.callback('📨 Yozishmalar', 'st_inbox')]);
  rows.push([Markup.button.callback("📋 Hammaning statistikasi va vazifalari", 'all_stats')]);
  if (staffSvc.can(s, 'students')) rows.push([Markup.button.callback("➕ O'quvchi qo'shish", 'admin_add_student')]);
  if (staffSvc.can(s, 'videos')) rows.push([Markup.button.callback("🎬 Video dars qo'shish", 'st_video')]);
  if (isBoss(s)) rows.push([Markup.button.callback('👑 Admin panel', 'btn_admin_panel')]);
  if (siteUrl().startsWith('https://')) rows.push([Markup.button.url('🌐 Boshqaruv sayti', `${siteUrl()}/admin`)]);
  // Owner Panel tugmasi faqat egaga (bazadagi Telegram ID bo'yicha topilgan ega). Server ham alohida tekshiradi.
  if (s.role === 'owner' && Number(s.telegram_id) === ctx.from?.id && siteUrl().startsWith('https://')) {
    rows.push([Markup.button.url('👑 Owner Panel', `${siteUrl()}/admin/#owner`)]);
  }
  rows.push([Markup.button.callback('ℹ️ Yordam', 'st_help')]);
  return show(ctx,
    `♞ <b>Assalomu alaykum, ${name}!</b>\n<b>LIVO Chess v1</b> · ${staffSvc.ROLES[s.role]}\n\n` +
    (today.length ? `Bugun: ${today.map((g) => `<b>${esc(g.name)}</b> ${g.start_time}`).join(', ')}` : "Bugun dars yo'q."),
    rows);
};

const help = (ctx) => show(ctx,
  `ℹ️ <b>Xodim uchun qo'llanma</b>\n\n` +
  `📅 <b>Bugungi darslar</b> — bugungi guruhlar, davomat tugmasi bilan.\n` +
  `✉️ <b>Xabar yuborish</b> — guruhga yoki bitta o'quvchiga. Matn, rasm, ovozli xabar, video — hammasi bot orqali yetadi va saqlanadi.\n` +
  `📝 <b>Vazifa berish</b> — guruhdagi hammaga uy vazifasi.\n` +
  `✅ <b>Davomat</b> — keldi / kelmadi / kechikdi.\n` +
  `🎬 <b>Video dars</b> — videoni shu chatga yuboring, keyin saytda sozlang.\n\n` +
  `Avtomatik: dars kuni ertalab o'quvchilarga eslatma, darsdan 10 daqiqa oldin sizga, 5 daqiqa oldin o'quvchilarga “Kirish” tugmasi.`,
  [back()]);

// ---------------- Bugungi darslar va guruhlar ----------------

const today = async (ctx) => {
  await answer(ctx);
  const s = ctx.staff;
  const list = (await myGroups(s)).filter((g) => (g.days || []).includes(G.nowTashkent().weekday))
    .sort((a, b) => G.toMinutes(a.start_time) - G.toMinutes(b.start_time));
  if (!list.length) return show(ctx, "📅 Bugun sizda dars yo'q.", [back()]);
  const rows = list.map((g) => [Markup.button.callback(`✅ ${g.name} · ${g.start_time} — davomat`, `att:${g.id}`)]);
  rows.push(back());
  return show(ctx, `📅 <b>Bugungi darslar</b>\n\n${list.map((g) => `• <b>${esc(g.name)}</b> — ${g.start_time}, ${g.memberIds.length} o'quvchi${g.meeting_link ? ' · onlayn' : ''}`).join('\n')}`, rows);
};

const groupsList = async (ctx) => {
  await answer(ctx);
  const list = await myGroups(ctx.staff);
  if (!list.length) return show(ctx, "👥 Sizga hali guruh biriktirilmagan. Guruhlar saytda tuziladi.", [back()]);
  const rows = list.map((g) => [Markup.button.callback(`${g.name} · ${G.scheduleText(g)}`, `stg:${g.id}`)]);
  rows.push(back());
  return show(ctx, `👥 <b>Guruhlar</b> (${list.length})`, rows);
};

const groupCard = async (ctx) => {
  await answer(ctx);
  const g = await G.get(ctx.match[1]);
  if (!g || !canGroup(ctx.staff, g)) return deny(ctx);
  const members = await G.members(g.id);
  return show(ctx,
    `👥 <b>${esc(g.name)}</b> guruh\n🗓 ${G.scheduleText(g)} · ${g.duration_minutes} daqiqa${g.meeting_link ? `\n💻 ${esc(g.meeting_link)}` : ''}\n` +
    `♟ Darsgacha rapid partiya: ${g.games_required} ta\n\n` +
    (members.length ? members.map((m, i) => `${i + 1}. ${esc(m.name)}${m.telegram_id ? '' : ' (botga ulanmagan)'}`).join('\n') : "O'quvchi yo'q"),
    [
      [Markup.button.callback('✉️ Guruhga xabar', `mg:${g.id}`), Markup.button.callback('📝 Vazifa', `ghw:${g.id}`)],
      [Markup.button.callback('✅ Davomat', `att:${g.id}`)],
      ...(members.length ? [[Markup.button.callback('🏆 Musobaqa tangasi', `mt:${g.id}`)]] : []),
      ...(staffSvc.can(ctx.staff, 'groups') ? [[Markup.button.callback("➕ O'quvchi qo'shish", `gm:${g.id}`)]] : []),
      back('st_groups', '◀️ Guruhlar')
    ]);
};

// ---------------- Musobaqa tangasi: o'quvchi natijasini ustozga yuboradi, tangani ustoz o'zi beradi ----------------
// O'quvchi -> bosqich va o'rin -> tasdiq. Tasdiq bir marta ishlaydi; xato bo'lsa, shu yerda bekor qilinadi
const Tanga = require('../../services/tanga');
const prizes = new Map(); // telegramId -> { group, students, s, level, place, id, done }
const prizeOpen = async (ctx) => {
  await answer(ctx);
  const g = await G.get(ctx.match[1]);
  if (!g || !canGroup(ctx.staff, g)) return deny(ctx);
  const students = (await G.members(g.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  prizes.set(ctx.from.id, { group: { id: g.id, name: g.name }, students });
  return show(ctx, `🏆 <b>Musobaqa tangasi</b> · ${esc(g.name)}\nKim sovrinli o'rin oldi?`,
    [...students.slice(0, 60).map((s, i) => [Markup.button.callback(String(s.name).slice(0, 60), `mts:${i}`)]), back(`stg:${g.id}`, '◀️ Guruhga qaytish')]);
};
const MEDAL = ['🥇', '🥈', '🥉'];
const prizePick = async (ctx) => {
  const st = prizes.get(ctx.from.id); const s = st?.students[Number(ctx.match[1])];
  if (!s) { await answer(ctx, 'Eskirgan, qayta oching'); return; }
  st.s = s; await answer(ctx);
  return show(ctx, `🏆 <b>${esc(s.name)}</b>\nQaysi bosqich va nechanchi o'rin?`,
    [...Object.entries(Tanga.PRIZES).flatMap(([k, p]) => p.a.map((n, i) => [Markup.button.callback(`${MEDAL[i]} ${p.name}, ${i + 1}-o'rin: +${n} tanga`, `mtp:${k}${i + 1}`)])), back(`mt:${st.group.id}`, '◀️ Boshqa o\'quvchi')]);
};
const prizeAsk = async (ctx) => {
  const st = prizes.get(ctx.from.id); if (!st?.s) { await answer(ctx, 'Eskirgan, qayta oching'); return; }
  st.level = ctx.match[1]; st.place = Number(ctx.match[2]); st.id = `${Date.now().toString(36)}`; st.done = false; await answer(ctx);
  const n = Tanga.prizeOf(st.level, st.place);
  return show(ctx, `<b>${esc(st.s.name)}</b>: ${Tanga.PRIZES[st.level].name} musobaqasi, ${st.place}-o'rin.\n<b>+${n} tanga</b> beriladi va o'quvchiga xabar boradi.`,
    [[Markup.button.callback(`✅ Ha, ${n} tanga berilsin`, `mto:${st.id}`)], [Markup.button.callback('✖️ Bekor qilish', `mt:${st.group.id}`)]]);
};
const prizeGive = async (ctx) => {
  const st = prizes.get(ctx.from.id);
  if (!st?.s || st.id !== ctx.match[1] || st.done) { await answer(ctx, st?.done ? 'Berilgan' : 'Eskirgan, qayta oching'); return; }
  st.done = true; let n = 0;
  try { n = await Tanga.prize(st.s.id, st.level, st.place, st.id); } catch (e) { logger.warn(`Musobaqa tangasi: ${e.message}`); }
  if (!n) { st.done = false; await answer(ctx, "Berilmadi, birozdan keyin qayta bosing"); return; }
  await answer(ctx, `+${n} tanga berildi`);
  if (st.s.telegram_id) ctx.telegram.sendMessage(st.s.telegram_id, `🏆 <b>Tabriklaymiz!</b>\n${Tanga.PRIZES[st.level].name} musobaqasida ${st.place}-o'rin uchun ustoz sizga <b>+${n} tanga</b> berdi.`, { parse_mode: 'HTML' }).catch(() => {});
  return show(ctx, `✅ <b>${esc(st.s.name)}</b>: +${n} tanga berildi.`, [[Markup.button.callback('↩️ Xato berdim, qaytarib olish', `mtx:${st.id}`)], back(`mt:${st.group.id}`, '🏆 Yana berish'), back(`stg:${st.group.id}`, '◀️ Guruhga qaytish')]);
};
const prizeUndo = async (ctx) => {
  const st = prizes.get(ctx.from.id);
  if (!st?.done || st.id !== ctx.match[1]) { await answer(ctx, 'Eskirgan'); return; }
  let n = 0; try { n = await Tanga.unprize(st.s.id, st.level, st.place, st.id); } catch (e) { logger.warn(`Musobaqa tangasi: ${e.message}`); }
  if (!n) { await answer(ctx, 'Qaytarilmadi, qayta bosing'); return; }
  st.done = false; st.id = null; await answer(ctx, 'Qaytarib olindi');
  return show(ctx, `↩️ <b>${esc(st.s.name)}</b>: ${n} tanga qaytarib olindi.`, [back(`mt:${st.group.id}`, '🏆 Yana berish'), back(`stg:${st.group.id}`, '◀️ Guruhga qaytish')]);
};

// ---------------- Guruhga o'quvchi qo'shish: ismni bosish — qo'shadi yoki chiqaradi, darrov saqlanadi ----------------
const picks = new Map(); // telegramId -> { groupId, name, students, on, page }
const PER = 20;

const memRender = (ctx, st) => {
  const pages = Math.max(1, Math.ceil(st.students.length / PER)); st.page = Math.min(st.page, pages - 1);
  const rows = st.students.slice(st.page * PER, (st.page + 1) * PER).map((s, i) => [Markup.button.callback(`${st.on.has(s.id) ? '✅' : '➕'} ${s.name}`.slice(0, 60), `gmt:${st.page * PER + i}`)]);
  if (pages > 1) rows.push([...(st.page ? [Markup.button.callback('◀️', `gmp:${st.page - 1}`)] : []), ...(st.page < pages - 1 ? [Markup.button.callback('▶️', `gmp:${st.page + 1}`)] : [])]);
  rows.push(back(`stg:${st.groupId}`, '◀️ Guruhga qaytish'));
  return show(ctx, `➕ <b>${esc(st.name)}</b> guruhi\nIsmni bossangiz, o'quvchi guruhga qo'shiladi. ✅ turganini bossangiz, chiqariladi. Darrov saqlanadi.\n\nGuruhda: ${st.on.size} o'quvchi`, rows);
};
const memOpen = async (ctx) => {
  await answer(ctx);
  if (!staffSvc.can(ctx.staff, 'groups')) return deny(ctx);
  const g = await G.get(ctx.match[1]);
  if (!g) return deny(ctx);
  const on = new Set(g.memberIds);
  const students = (await Student.findAll()).filter((s) => on.has(s.id) || s.status === 'approved' || !s.status)
    .sort((a, b) => on.has(b.id) - on.has(a.id) || String(a.name).localeCompare(String(b.name)));
  if (!students.length) return show(ctx, "Hali tasdiqlangan o'quvchi yo'q.", [back(`stg:${g.id}`, '◀️ Guruhga qaytish')]);
  const st = { groupId: g.id, name: g.name, students, on, page: 0 };
  picks.set(ctx.from.id, st);
  return memRender(ctx, st);
};
const memToggle = async (ctx) => {
  const st = picks.get(ctx.from.id); const s = st?.students[Number(ctx.match[1])];
  if (!s || !staffSvc.can(ctx.staff, 'groups')) return answer(ctx, 'Eskirgan — guruhni qayta oching');
  const add = !st.on.has(s.id);
  try { await G.setMember(st.groupId, s.id, add); } catch (e) { logger.warn(`Guruhga qo'shish: ${e.message}`); return answer(ctx, "Saqlanmadi, qayta bosing"); }
  if (add) st.on.add(s.id); else st.on.delete(s.id);
  await answer(ctx, add ? `${s.name} qo'shildi` : `${s.name} chiqarildi`);
  return memRender(ctx, st);
};
const memPage = async (ctx) => {
  await answer(ctx); const st = picks.get(ctx.from.id); if (!st) return undefined;
  st.page = Number(ctx.match[1]); return memRender(ctx, st);
};

// ---------------- Xabar yuborish (ustoz → o'quvchi) ----------------

const msgStart = async (ctx) => {
  await answer(ctx);
  const s = ctx.staff;
  const list = await myGroups(s);
  if (!staffSvc.can(s, 'messages') && !list.length) return deny(ctx);
  const rows = list.map((g) => [Markup.button.callback(`👥 ${g.name} guruhiga`, `mg:${g.id}`)]);
  rows.push([Markup.button.callback("👤 Bitta o'quvchiga", 'mpick')]);
  rows.push(back());
  return show(ctx, '✉️ <b>Kimga yozasiz?</b>', rows);
};

const pickStudent = async (ctx) => {
  await answer(ctx);
  const s = ctx.staff;
  let students;
  if (staffSvc.can(s, 'messages') && staffSvc.can(s, 'students')) students = await Student.findAll();
  else {
    const ids = new Set((await myGroups(s)).flatMap((g) => g.memberIds));
    students = (await Student.findAll()).filter((x) => ids.has(x.id));
  }
  if (!students.length) return show(ctx, "O'quvchi topilmadi.", [back('st_msg')]);
  const rows = students.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60).map((x) => [Markup.button.callback(x.name, `ms:${x.id}`)]);
  rows.push(back('st_msg'));
  return show(ctx, "👤 O'quvchini tanlang:", rows);
};

const waitRelay = async (ctx, state, prompt) => {
  relay.set(ctx.from.id, state);
  return show(ctx, `${prompt}\n\nMatn, rasm, ovozli xabar, video yoki fayl yuboring — bot yetkazadi va saqlab qo'yadi.`,
    [[Markup.button.callback('✖️ Bekor qilish', 'relay_x')]]);
};

const msgGroup = async (ctx) => {
  await answer(ctx);
  const g = await G.get(ctx.match[1]);
  if (!g || !(canGroup(ctx.staff, g) || staffSvc.can(ctx.staff, 'messages'))) return deny(ctx);
  return waitRelay(ctx, { type: 'to_students', groupId: g.id }, `✍️ <b>${esc(g.name)}</b> guruhiga xabar yozing.`);
};

const msgOne = async (ctx) => {
  await answer(ctx);
  const st = await Student.findById(ctx.match[1]);
  if (!st) return show(ctx, "O'quvchi topilmadi.", [back()]);
  return waitRelay(ctx, { type: 'to_students', studentId: st.id }, `✍️ <b>${esc(st.name)}</b>ga xabar yozing.`);
};

// O'quvchi xabaridagi "Javob berish" (ustoz tomonida)
const replyToStudent = async (ctx) => {
  await answer(ctx);
  if (!ctx.staff) return;
  const st = await Student.findById(ctx.match[1]);
  if (!st) return;
  relay.set(ctx.from.id, { type: 'to_students', studentId: st.id });
  return ctx.reply(`✍️ <b>${esc(st.name)}</b>ga javobingizni yozing (matn, rasm, ovoz…).`, {
    parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✖️ Bekor qilish', 'relay_x')]])
  });
};

// ---------------- O'quvchi → ustoz ----------------

const teachersOf = async (student) => {
  const groups = await G.groupsOfStudent(student.id);
  const ids = [...new Set(groups.map((g) => g.teacher_id).filter(Boolean))];
  const list = (await Promise.all(ids.map((id) => staffSvc.byId(id)))).filter((t) => t && t.active);
  if (!list.length) { const o = await staffSvc.owner(); if (o) list.push(o); }
  return { list, groups };
};

const writeStart = async (ctx) => {
  await answer(ctx);
  const st = await Student.findByTelegramId(ctx.from.id);
  if (!st) return;
  const { list } = await teachersOf(st);
  if (!list.length) return show(ctx, "Ustoz hali biriktirilmagan.", [back()]);
  if (list.length === 1) return waitStaffRelay(ctx, list[0]);
  return show(ctx, '✉️ Kimga yozasiz?', [...list.map((t) => [Markup.button.callback(t.name, `rs:${t.id}`)]), back()]);
};

const waitStaffRelay = async (ctx, t) => {
  relay.set(ctx.from.id, { type: 'to_staff', staffId: t.id });
  return show(ctx, `✍️ <b>${esc(t.name)}</b>ga xabaringizni yozing — bot yetkazadi.\n(Matn, rasm, ovozli xabar yoki video)`,
    [[Markup.button.callback('✖️ Bekor qilish', 'relay_x')]]);
};

const replyToStaff = async (ctx) => {
  await answer(ctx);
  const t = await staffSvc.byId(ctx.match[1]);
  if (!t || !t.active) return;
  relay.set(ctx.from.id, { type: 'to_staff', staffId: t.id });
  return ctx.reply(`✍️ <b>${esc(t.name)}</b>ga javobingizni yozing.`, {
    parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✖️ Bekor qilish', 'relay_x')]])
  });
};

const relayCancel = async (ctx) => {
  relay.delete(ctx.from.id);
  await answer(ctx, 'Bekor qilindi');
  try { await ctx.deleteMessage(); } catch (_) { /* eski */ }
};

// Har qanday xabar turi: kutilayotgan yozishma bo'lsa — yetkazamiz
const relayMiddleware = async (ctx, next) => {
  const st = ctx.message && relay.get(ctx.from?.id);
  if (!st) return next();
  if (ctx.message.text?.startsWith('/')) { relay.delete(ctx.from.id); return next(); }
  relay.delete(ctx.from.id);
  try {
    if (st.type === 'to_students') {
      const s = ctx.staff;
      if (!s) return next();
      let students; let group = null;
      if (st.groupId) { group = await G.get(st.groupId); students = await G.members(st.groupId); }
      else students = [await Student.findById(st.studentId)].filter(Boolean);
      const sent = await Msg.relayToStudents({ staff: s, students, fromChatId: ctx.chat.id, message: ctx.message, group });
      return ctx.reply(`✅ Yetkazildi: ${sent}/${students.length}${sent < students.length ? " (qolganlari botga ulanmagan yoki uni bloklagan)" : ''}. Xabar saqlandi.`,
        Markup.inlineKeyboard([back('btn_back', '🏠 Bosh menyu')]));
    }
    if (st.type === 'to_staff') {
      const student = await Student.findByTelegramId(ctx.from.id);
      const t = await staffSvc.byId(st.staffId);
      if (!student || !t) return next();
      const { groups } = await teachersOf(student);
      const ok = await Msg.relayToStaff({ student, staff: t, fromChatId: ctx.chat.id, message: ctx.message, groupName: groups.find((g) => g.teacher_id === t.id)?.name });
      return ctx.reply(ok ? '✅ Ustozga yetkazildi. Javob shu yerga keladi.' : "⚠️ Ustoz hozircha botga ulanmagan, xabaringiz saqlandi.",
        Markup.inlineKeyboard([back('btn_back', '🏠 Bosh menyu')]));
    }
  } catch (e) {
    logger.error(`Yozishma xatosi: ${e.message}`);
    return ctx.reply("❌ Xabarni yetkazib bo'lmadi, qayta urinib ko'ring.");
  }
  return next();
};

// ---------------- Yozishmalar tarixi (oxirgilari) ----------------

const inbox = async (ctx) => {
  await answer(ctx);
  const s = ctx.staff;
  const list = await Msg.history({ staffId: isBoss(s) ? null : s.id, limit: 15 });
  if (!list.length) return show(ctx, "📨 Hali yozishma yo'q.", [back()]);
  const fmt = (d) => new Date(d).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return show(ctx, `📨 <b>Oxirgi yozishmalar</b>\n\n${list.map((m) =>
    `${m.direction === 'to_staff' ? '⬅️' : '➡️'} ${fmt(m.at)} · <b>${esc(m.direction === 'to_staff' ? m.student : m.staff)}</b> → ${esc(m.direction === 'to_staff' ? m.staff : m.student)}\n` +
    `   ${m.kind !== 'text' ? `[${m.kind}] ` : ''}${esc((m.text || '').slice(0, 80))}`).join('\n')}\n\nTo'liq tarix saytda.`, [back()]);
};

// ---------------- Vazifa berish (guruhga) ----------------

const hwStart = async (ctx) => {
  await answer(ctx);
  const list = await myGroups(ctx.staff);
  if (!list.length) return show(ctx, "Sizga guruh biriktirilmagan.", [back()]);
  return show(ctx, '📝 Qaysi guruhga vazifa berasiz?', [...list.map((g) => [Markup.button.callback(g.name, `ghw:${g.id}`)]), back()]);
};

// ---------------- Davomat ----------------

const ICON = { present: '✅', absent: '❌', late: '⏰' };
const NEXT = { present: 'absent', absent: 'late', late: 'present' };

const attPickGroup = async (ctx) => {
  await answer(ctx);
  const list = await myGroups(ctx.staff);
  if (!list.length) return show(ctx, "Sizga guruh biriktirilmagan.", [back()]);
  const wd = G.nowTashkent().weekday;
  const sorted = [...list.filter((g) => g.days.includes(wd)), ...list.filter((g) => !g.days.includes(wd))];
  return show(ctx, "✅ Davomat — qaysi guruh? (bugungi sana bilan)", [...sorted.map((g) => [Markup.button.callback(`${g.name}${g.days.includes(wd) ? ' · bugun ' + g.start_time : ''}`, `att:${g.id}`)]), back()]);
};

const attRender = (ctx, st) => {
  const counts = { present: 0, absent: 0, late: 0 };
  st.students.forEach((s) => { counts[st.marks[s.id]]++; });
  const rows = st.students.map((s, i) => [Markup.button.callback(`${ICON[st.marks[s.id]]} ${s.name}`, `atx:${i}`)]);
  rows.push([Markup.button.callback('💾 Saqlash', 'ats'), Markup.button.callback('✖️ Yopish', 'atc')]);
  return show(ctx,
    `✅ <b>${esc(st.groupName)}</b> · ${st.day}\nIsmni bosib o'zgartiring: ✅ keldi → ❌ kelmadi → ⏰ kechikdi\n\n` +
    `Keldi: ${counts.present} · Kelmadi: ${counts.absent} · Kechikdi: ${counts.late}`, rows);
};

const attOpen = async (ctx) => {
  await answer(ctx);
  if (!ctx.staff) return;
  const g = await G.get(ctx.match[1]);
  if (!g || !(canGroup(ctx.staff, g) || staffSvc.can(ctx.staff, 'attendance'))) return deny(ctx);
  const students = await G.members(g.id);
  if (!students.length) return show(ctx, "Guruhda o'quvchi yo'q.", [back()]);
  const day = G.nowTashkent().day;
  const saved = await G.attendanceOf(g.id, day);
  const marks = Object.fromEntries(students.map((s) => [s.id, saved[s.id] || 'present']));
  const st = { groupId: g.id, groupName: g.name, day, students, marks };
  att.set(ctx.from.id, st);
  return attRender(ctx, st);
};

const attToggle = async (ctx) => {
  const st = att.get(ctx.from.id);
  if (!st) { await answer(ctx, 'Eskirgan — qayta oching'); return; }
  const s = st.students[Number(ctx.match[1])];
  if (s) st.marks[s.id] = NEXT[st.marks[s.id]];
  await answer(ctx);
  return attRender(ctx, st);
};

const attSave = async (ctx) => {
  const st = att.get(ctx.from.id);
  if (!st) { await answer(ctx, 'Eskirgan — qayta oching'); return; }
  await G.markAttendance(st.groupId, st.day, st.marks, ctx.staff?.id);
  att.delete(ctx.from.id);
  await answer(ctx, 'Saqlandi');
  // Kelmaganlarga yumshoq xabar
  for (const s of st.students.filter((x) => st.marks[x.id] === 'absent' && x.telegram_id)) {
    ctx.telegram.sendMessage(s.telegram_id, `📋 Bugungi darsda (${st.groupName}) yo'q edingiz. Uy vazifasini botdan ko'rib oling, savol bo'lsa “✉️ Ustozga yozish” orqali yozing.`).catch(() => {});
  }
  const c = Object.values(st.marks).reduce((a, v) => ({ ...a, [v]: (a[v] || 0) + 1 }), {});
  return show(ctx, `✅ Davomat saqlandi — <b>${esc(st.groupName)}</b>, ${st.day}\nKeldi: ${c.present || 0} · Kelmadi: ${c.absent || 0} · Kechikdi: ${c.late || 0}`,
    [[Markup.button.callback('📝 Vazifa berish', `ghw:${st.groupId}`)], back('btn_back', '🏠 Bosh menyu')]);
};

const attClose = async (ctx) => { att.delete(ctx.from.id); await answer(ctx); try { await ctx.deleteMessage(); } catch (_) { /* eski */ } };

const videoHelp = async (ctx) => {
  await answer(ctx);
  return show(ctx,
    `🎬 <b>Video dars qo'shish</b>\n\n1. Videoni <b>shu chatga</b> yuboring. Izohning 1-qatoriga dars nomini yozing.\n` +
    `2. Bot “Video saqlandi” deydi.\n3. Saytdagi <b>Video darslar</b> bo'limida: bepul yoki Pro, kimlar ko'rishi → “E'lon qilish”.\n\n` +
    `O'quvchiga video himoyalangan holda boradi: yuborib, saqlab, ekranni yozib bo'lmaydi.`, [back()]);
};

// O'quvchi: jadvalim
const studentSchedule = async (ctx) => {
  await answer(ctx);
  const st = await Student.findByTelegramId(ctx.from.id);
  if (!st) return;
  const groups = await G.groupsOfStudent(st.id);
  if (!groups.length) return show(ctx, "🗓 Siz hali guruhga qo'shilmagansiz. Ustoz qo'shgach, jadval shu yerda chiqadi.", [back()]);
  const teachers = await Promise.all(groups.map((g) => (g.teacher_id ? staffSvc.byId(g.teacher_id) : null)));
  return show(ctx, `🗓 <b>Mening jadvalim</b>\n\n${groups.map((g, i) =>
    `👥 <b>${esc(g.name)}</b>${teachers[i] ? ` · ustoz ${esc(teachers[i].name)}` : ''}\n   ${G.scheduleText(g)} · ${g.duration_minutes} daqiqa${g.meeting_link ? ' · onlayn' : ''}`).join('\n\n')}\n\n` +
    `🔔 Dars kuni ertalab eslatma, boshlanishidan 5 daqiqa oldin “Kirish” tugmasi keladi.`, [back()]);
};

module.exports = {
  middleware, relayMiddleware, loadStaff, forget, menu, help, today, groupsList, groupCard, prizeOpen, prizePick, prizeAsk, prizeGive, prizeUndo, memOpen, memToggle, memPage,
  msgStart, pickStudent, msgGroup, msgOne, replyToStudent, writeStart, replyToStaff, relayCancel, inbox,
  hwStart, attPickGroup, attOpen, attToggle, attSave, attClose, videoHelp, studentSchedule, isBoss, canGroup
};
