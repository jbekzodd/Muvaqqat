require('dotenv').config();
const http = require('http');
// Node har manzilga 250 ms beradi: sekin serverdan Telegram'ga ulanish bunga ulgurmasligi mumkin (ETIMEDOUT)
require('net').setDefaultAutoSelectFamilyAttemptTimeout?.(5000);
const app = require('./src/app');
const { bot, initializeBot } = require('./src/bot');
const { startScheduler } = require('./src/scheduler');
const { connectDB } = require('./src/config/database');
const { startPlayBot, playBot } = require('./src/play/bot');
const { attach: attachWs } = require('./src/play/ws');
const games = require('./src/play/games');

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // Database ulash
    await connectDB();
    console.log('✅ Database ulandi');

    // Telegram bot ishga tushirish
    await initializeBot();
    console.log('✅ Telegram bot ishga tushdi');

    // Scheduler ishga tushirish
    startScheduler();
    console.log('✅ Scheduler ishga tushdi');

    // O'yin boti va davom etayotgan o'yinlar (bittasi ishlamasa ham server ishlayveradi)
    await games.restore();
    await startPlayBot().catch((e) => console.error(`❌ O'yin boti: ${e.message}`));
    require('./src/play/eventsImport').start();

    // Express + WebSocket (o'yinlar uchun) bitta portda
    const server = http.createServer(app);
    attachWs(server);
    require('./src/class/ws').attach(server); // jonli dars xonasi (/class/ws)
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 MOVAQQAT server ${PORT}-portda faol!`);
    });
  } catch (error) {
    console.error('❌ Server xatosi:', error.message);
    process.exit(1);
  }
}

startServer();

// Render yangi versiyani qo'yganda eski nusxa botni to'xtatib chiqadi,
// aks holda ikkita nusxa bir vaqtda xabar olib, 409 xato beradi.
const shutdown = (signal) => {
  try { bot.stop(signal); } catch (_) { /* hali ishga tushmagan */ }
  try { playBot?.stop(signal); } catch (_) { /* o'chiq */ }
  setTimeout(() => process.exit(0), 1000);
};
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

// Internet bir lahza uzilsa server o'chib qolmasin
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ Ushlanmagan xato:', reason?.message || reason);
});
process.on('uncaughtException', (error) => {
  console.error('⚠️ Kutilmagan xato:', error.message);
});

// Render bepul tarifi 15 daqiqa so'rov kelmasa serverni uxlatadi —
// bot ham to'xtaydi. Har 10 daqiqada o'zimizni "uyg'otib" turamiz.
if (process.env.RENDER && process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => {
    fetch(`${process.env.RENDER_EXTERNAL_URL}/health`).catch(() => {});
  }, 10 * 60 * 1000);
}
