const T = require('../../services/tiers');
const referrals = require('../../services/referrals');
const Student = require('../../models/Student');
const logger = require('../../utils/logger');

/**
 * Do'st taklif havolasi: t.me/<maktab_bot>?start=r<kod>.
 * Havola ochilganda faqat eslab qolinadi; taklif do'st telefon raqamini yuborib
 * ro'yxatdan o'tganda yoziladi (manageHandler). Keyin odatdagi /start ishlaydi.
 */

const START = /^\/start(?:@\w+)?\s+(r[A-Za-z0-9_-]{32})\s*$/;

const startMiddleware = async (ctx, next) => {
  const m = ctx.message?.text && ctx.chat?.type === 'private' && ctx.message.text.match(START);
  if (!m) return next();
  try {
    const inviterId = T.readRefCode(m[1]);
    if (inviterId && !ctx.staff) {
      const me = await Student.findByTelegramId(ctx.from.id);
      if (!me) referrals.remember(ctx.from.id, inviterId);
      else if (me.id !== inviterId) await ctx.reply("Siz allaqachon LIVO o'quvchisisiz. Do'st taklifi faqat yangi kelganlar uchun.");
    }
  } catch (e) { logger.warn(`Taklif havolasi: ${e.message}`); }
  return next();
};

const install = (bot) => { bot.use(startMiddleware); };

module.exports = { install, startMiddleware };
