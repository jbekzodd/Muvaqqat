const { moveNo } = require('./analyzer');
const PACE = require('./pace');
const { whyOf } = require('./words');

/**
 * Telegram xabari matnlari (HTML). Sof funksiyalar — test qilinadi.
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const REASON = {
  mate: 'mat', resign: 'taslim', timeout: 'vaqt tugadi', stalemate: 'pat', repetition: 'uch marta takror',
  material: 'dona yetmaydi', draw: 'kelishuv', abandon: 'chiqib ketdi', arbiter: 'hakam qarori'
};

const resultText = (result) => (result === '1-0' ? 'Oq yutdi' : result === '0-1' ? 'Qora yutdi' : result === '1/2-1/2' ? 'Durang' : 'Partiya tugadi');
const reasonText = (reason) => (REASON[reason] ? REASON[reason][0].toUpperCase() + REASON[reason].slice(1) : 'Partiya tugadi');
const fmtAcc = (x) => (x == null ? '—' : `${Number(x).toFixed(1).replace(/\.0$/, '')}%`);

// "✅ 18 · ‼ 1 · ?! 2 · ? 1 · ?? 0"
const countsLine = (s) => {
  const c = s.counts || {};
  const parts = [`✅ ${s.correct ?? 0} to'g'ri`];
  if (c.brilliant) parts.push(`‼ ${c.brilliant}`);
  parts.push(`?! ${c.inaccuracy || 0}`, `? ${c.mistake || 0}`, `?? ${c.blunder || 0}`);
  return parts.join(' · ');
};

/**
 * Tushunarli maslahat (1-2 gap) — shu o'yinchining partiyasiga qarab.
 * an — tahlil, color — 'w' | 'b'
 */
const advice = (an, color, { time = true } = {}) => {
  const mine = an.plies.filter((m) => m.color === color);
  const s = color === 'w' ? an.white : an.black;
  if (!mine.length) return null;
  const bad = mine.filter((m) => m.cls === 'mistake' || m.cls === 'blunder');
  // Raqib xatosidan foydalanmaslik
  const missed = an.plies.some((m, i) => m.color !== color && m.cls === 'blunder' && an.plies[i + 1] && an.plies[i + 1].color === color && !['best', 'brilliant', 'good'].includes(an.plies[i + 1].cls));
  const lowTime = bad.filter((m) => m.left != null && m.left < 20000).length;
  const byPhase = { opening: 0, middlegame: 0, endgame: 0 };
  for (const m of bad) byPhase[m.phase] += 1;
  const phase = Object.entries(byPhase).sort((a, b) => b[1] - a[1])[0];
  if ((s.acc ?? 0) >= 88 && !bad.length) return "Juda toza partiya. Keyingi safar kuchliroq raqib yoki botni sinab ko'ring.";
  if (time && lowTime >= 2) return "Xatolarning ko'pi vaqt kam qolganda bo'ldi. Ochilishda tezroq yuring, vaqtni murakkab joyga saqlang.";
  if (missed) return "Raqib qo'pol xato qilganda shoshmang: avval eng kuchli javobni — shoh, olish va hujumlarni — tekshiring.";
  if (bad.length && phase[1] > 0) {
    if (phase[0] === 'opening') return "Ochilishda donalarni markazga chiqaring va shohni rokirovka bilan yashiring — xatolar shu bosqichda bo'ldi.";
    if (phase[0] === 'endgame') return "Endshpilda shohni faol o'ynating va o'tib ketuvchi piyodalarni kuzating — asosiy yo'qotish shu yerda.";
    return "Har yurishdan oldin raqibning javobini tekshiring: qaysi dona himoyasiz, qayerda shoh yoki olish bor.";
  }
  if ((s.counts?.inaccuracy || 0) >= 3) return "Katta xato yo'q, lekin noaniq yurishlar ko'p. Har yurishda bitta reja tanlab, donalarni shunga moslab joylang.";
  return "Yaxshi partiya. Tahlilni ochib, belgilangan joylarda boshqa yurishni sinab ko'ring.";
};

// Vaqt sarfi: tez, me'yorida yoki sekin. Soat ma'lumoti bo'lmasa, hech narsa yozilmaydi
const paceBlock = (an, viewer, result, reason) => {
  const lost = result === (viewer === 'w' ? '0-1' : '1-0');
  const p = viewer && PACE.paceOf(an.plies, viewer, an.clock, { timeout: reason === 'timeout' && lost });
  if (!p) return [];
  const [a, ...rest] = PACE.paceLines(p, an.clock); const i = a.indexOf(':');
  return [`<b>${esc(a.slice(0, i))}</b>${esc(a.slice(i))}`, ...rest.map(esc)];
};

/**
 * To'liq tahlil xabari (video ostida, ≤1024 belgi).
 * names: { w: {name, rating, bot}, b: {...} }, viewer: 'w' | 'b'
 */
const fullCaption = ({ an, km, names, result, reason, tc, viewer, head }) => {
  const P = an.plies;
  const lines = [];
  if (head) lines.push(head);
  lines.push(`♞ <b>Partiya tahlili</b>${tc ? ` · ${esc(tc)}` : ''}`);
  lines.push(`🏁 ${resultText(result)} · ${reasonText(reason).toLowerCase()} · ${Math.ceil(P.length / 2)} yurish`);
  if (an.opening) lines.push(`📖 ${esc(String(an.opening).replace(/^[A-E]\d\d /, '').slice(0, 60))}`);
  lines.push('');
  for (const c of ['w', 'b']) {
    const s = c === 'w' ? an.white : an.black;
    const n = names[c] || {};
    lines.push(`${c === 'w' ? '⚪' : '⚫'} <b>${esc(n.name || "O'yinchi")}</b>${n.rating ? ` (${n.rating})` : ''} — aniqlik <b>${fmtAcc(s.acc)}</b>`);
    lines.push(`      ${countsLine(s)}`);
  }
  lines.push('');
  if (km.decisive != null) {
    const m = P[km.decisive];
    lines.push(`⚠️ Hal qiluvchi xato: <b>${esc(moveNo(m.ply, m.san))}</b>${m.bestSan ? ` — yaxshisi ${esc(m.bestSan)}` : ''}`);
  }
  if (km.finest != null) {
    const m = P[km.finest];
    lines.push(`✨ Eng chiroyli yurish: <b>${esc(moveNo(m.ply, m.san))}</b>`);
  }
  const pace = paceBlock(an, viewer, result, reason); if (pace.length) lines.push('', ...pace);
  const tip = viewer ? advice(an, viewer, { time: !pace.length }) : null;
  if (tip) lines.push('', `💡 ${esc(tip)}`);
  return lines.join('\n').slice(0, 1024);
};

/**
 * Rasmli karta ostidagi matn: sonlar rasmda, bu yerda — natija, qayerda nima yaxshiroq edi va maslahat.
 */
const cardCaption = ({ an, km, names, result, reason, viewer, head }) => {
  const P = an.plies;
  const opp = names[viewer === 'w' ? 'b' : 'w'] || {};
  const s = viewer === 'w' ? an.white : an.black;
  const sc = result === '1/2-1/2' ? '🤝 Durang' : (result === '1-0') === (viewer === 'w') ? "🏆 G'alaba" : "📉 Mag'lubiyat";
  const lines = [head || `${sc} · <b>${esc(opp.name || 'raqib')}</b>${opp.rating ? ` (${opp.rating})` : ''} · ${reasonText(reason).toLowerCase()}`];
  lines.push(`🎯 Aniqligingiz <b>${fmtAcc(s.acc)}</b>`);
  const bad = P.filter((m) => m.color === viewer && ['mistake', 'blunder'].includes(m.cls) && m.bestSan)
    .sort((a, b) => (b.wpBefore - b.wpAfter) - (a.wpBefore - a.wpAfter)).slice(0, 3).sort((a, b) => a.ply - b.ply);
  if (bad.length) {
    lines.push('', '<b>Qayta ko\'rib chiqing:</b>');
    for (const m of bad) lines.push(`${m.cls === 'blunder' ? '🔴' : '🟠'} ${esc(moveNo(m.ply, m.san))}${m.cls === 'blunder' ? '??' : '?'} → <b>${esc(m.bestSan)}</b>`);
    // Eng katta xatoning sababi so'z bilan
    const worst = [...bad].sort((a, b) => (b.wpBefore - b.wpAfter) - (a.wpBefore - a.wpAfter))[0]; const why = whyOf(an, worst.ply);
    if (why) lines.push(`${esc(moveNo(worst.ply, worst.san))}: ${esc(why[0].toLowerCase() === why[0] || /^(Oq|Qora) /.test(why) ? why.replace(/^(Oq|Qora) /, (x) => x.toLowerCase()) : why)}.`);
  }
  if (km.finest != null && P[km.finest].color === viewer) lines.push('', `✨ Eng chiroyli yurishingiz: <b>${esc(moveNo(km.finest, P[km.finest].san))}</b>`);
  const pace = paceBlock(an, viewer, result, reason); if (pace.length) lines.push('', ...pace);
  const tip = advice(an, viewer, { time: !pace.length });
  if (tip) lines.push('', `💡 ${esc(tip)}`);
  return lines.join('\n').slice(0, 1024);
};

/**
 * Qisqa xabar (bugungi bepul tahlil ishlatilgan bo'lsa).
 */
const shortCaption = ({ an, names, result, reason, viewer }) => {
  const s = viewer === 'b' ? an.black : an.white;
  const o = viewer === 'b' ? an.white : an.black;
  const opp = names[viewer === 'b' ? 'w' : 'b'] || {};
  return [
    `♞ <b>Partiya tahlili</b> · ${resultText(result)} · ${reasonText(reason).toLowerCase()}`,
    `🎯 Sizning aniqligingiz: <b>${fmtAcc(s.acc)}</b> · ${esc(opp.name || 'raqib')}: ${fmtAcc(o.acc)}`,
    `      ${countsLine(s)}`,
    '',
    "🎬 Bugungi bepul video-tahlil ishlatildi. LIVO Pro'da video va to'liq tahlil cheksiz."
  ].join('\n');
};

/**
 * Admin uchun g'irrom ogohlantirishi.
 */
const alertText = ({ player, sus, games }) => {
  const st = sus.stats || {};
  const lines = [
    `🛡 <b>G'irrom shubhasi: ${sus.score}/100</b>`,
    `👤 <b>${esc(player.name)}</b>${player.username ? ` @${esc(player.username)}` : ''} · reyting ${player.rating} · ${player.games} partiya`,
    '',
    `🎯 Aniqlik <b>${st.acc ?? '—'}%</b> · 1-tanlov <b>${st.top1 ?? '—'}%</b> · ACPL <b>${st.acpl ?? '—'}</b>`,
    `📊 ${st.games || 0} partiya, ${st.moves || 0} yurish ko'rildi`,
    ''
  ];
  for (const r of (sus.reasons || []).slice(0, 5)) lines.push(`• ${esc(r.text)} (+${r.pts})`);
  if (games?.length) lines.push('', `📈 Partiyalar aniqligi: ${games.slice(-8).map((g) => `${Math.round(g.acc)}%`).join(' · ')}`);
  lines.push('', "Bu faqat belgi. Qaror sizda: tekshirib, tugmani bosing.");
  return lines.join('\n').slice(0, 4000);
};

module.exports = { paceBlock, fullCaption, cardCaption, shortCaption, alertText, advice, resultText, reasonText, countsLine, esc, fmtAcc };
