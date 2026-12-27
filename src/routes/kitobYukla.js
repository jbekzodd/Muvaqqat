const crypto = require('crypto');
const express = require('express');
const logger = require('../utils/logger');
const K = require('../services/kitoblar');

/**
 * Kitob mashqlarini bazaga yuklash. Kitobda javoblar bor, shuning uchun u ochiq omborga qo'yilmaydi.
 *
 * Parol ham, kalit ham yo'q: play_kv jadvalida (ns 'ruxsat', key 'kitob') qaysi fayllar mumkinligi yoziladi:
 *   {"sha": ["<fayl mazmunining sha256 izi>", ...], "until": <muddat, ms>}
 * Shu ro'yxatda izi bo'lmagan faylni server qabul qilmaydi. Yozuv yo'q yoki muddati o'tgan bo'lsa, sahifa umuman ochilmaydi.
 */
const router = express.Router();
const db = () => require('../config/database').supabase;
const allowed = async () => {
  const { data, error } = await db().from('play_kv').select('data').eq('ns', 'ruxsat').eq('key', 'kitob').maybeSingle();
  if (error || !(data?.data?.until > Date.now()) || !Array.isArray(data.data.sha)) return null;
  return new Set(data.data.sha);
};
const gate = async (req, res, next) => { try { req.allow = await allowed(); } catch (_) { req.allow = null; } if (!req.allow) return res.status(404).send('Topilmadi'); next(); };

const PAGE = `<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Kitob yuklash</title>
<body style="font:16px sans-serif;max-width:560px;margin:40px auto;padding:0 16px"><h1>Kitob yuklash</h1><p>Faqat oldindan ruxsat berilgan fayl qabul qilinadi.</p>
<label>Fayl tanlang <input id="f" type="file" accept=".json"></label><ol id="o"></ol>
<script>f.onchange=async()=>{const x=f.files[0];if(!x)return;const l=document.createElement('li');l.textContent='Yuklanyapti';o.append(l);
try{const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'text/plain'},body:await x.text()});l.textContent=await r.text()}catch(e){l.textContent='Xato: '+e.message}f.value=''}</script>`;
router.get('/', gate, (req, res) => res.set('cache-control', 'no-store').type('html').send(PAGE));

router.post('/', gate, express.text({ type: 'text/plain', limit: '1mb' }), async (req, res) => {
  const raw = typeof req.body === 'string' ? req.body : '';
  if (!req.allow.has(crypto.createHash('sha256').update(raw, 'utf8').digest('hex'))) return res.status(403).send('Bu faylga ruxsat berilmagan');
  try {
    const b = JSON.parse(raw); if (!K.valid(b)) return res.status(400).send("Fayl LIVO kitobi emas");
    const row = { staff_id: K.STAFF, title: String(b.title).slice(0, 80), chapters: b.topics.length, data: b, updated_at: new Date().toISOString() };
    const { data: old, error } = await db().from('studies').select('id').eq('staff_id', K.STAFF).eq('data->>id', b.id); if (error) throw error;
    const q = old?.length ? db().from('studies').update(row).eq('id', old[0].id) : db().from('studies').insert(row);
    const { error: e2 } = await q; if (e2) throw e2;
    K._reset(); res.send(`${b.title}: ${b.topics.length} mavzu, ${Object.values(b.pages).reduce((a, p) => a + p.ex.length, 0)} mashq saqlandi`);
  } catch (e) { logger.warn(`Kitob yuklash: ${e.message}`); res.status(500).send("Saqlab bo'lmadi, qayta urinib ko'ring"); }
});
module.exports = router;
