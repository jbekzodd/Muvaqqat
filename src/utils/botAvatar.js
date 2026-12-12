// Botning profil rasmini yangi LIVO logosiga bir marta almashtiradi.
// Render bepul tarifida server tez-tez qayta ishga tushadi, shuning uchun har safar rasm qo'yilmasligi uchun
// reminder_log jadvalida belgi saqlanadi: belgi bor bo'lsa, hech narsa qilinmaydi.
const fs = require('fs');
const path = require('path');
const { supabase } = require('../config/database');
const logger = require('./logger');

const AVATAR = path.join(__dirname, '../../public/brand/bot-avatar.jpg');
const VERSION = 'v1-2026-12-12';

const setBotAvatarOnce = async (telegram, who) => {
  const key = `bot-avatar:${who}:${VERSION}`;
  try {
    const { error } = await supabase.from('reminder_log').insert({ key });
    if (error) return; // allaqachon qo'yilgan (yoki baza band) — tegmaymiz
    const form = new FormData();
    form.append('photo', JSON.stringify({ type: 'static', photo: 'attach://avatar' }));
    form.append('avatar', new Blob([fs.readFileSync(AVATAR)], { type: 'image/jpeg' }), 'avatar.jpg');
    const res = await fetch(`https://api.telegram.org/bot${telegram.token}/setMyProfilePhoto`, { method: 'POST', body: form });
    const body = await res.json().catch(() => ({}));
    if (!body.ok) {
      await supabase.from('reminder_log').delete().eq('key', key); // keyingi ishga tushishda yana urinadi
      logger.error(`${who} boti rasmi qo'yilmadi: ${body.description || res.status}`);
      return;
    }
    logger.info(`${who} botiga yangi LIVO rasmi qo'yildi`);
  } catch (err) {
    logger.error(`${who} boti rasmi: ${err.message}`);
  }
};

module.exports = { setBotAvatarOnce };
