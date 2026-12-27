/**
 * Telegram'ning o'yin oynasida "Kimga yuborasiz?" ro'yxati o'zi ochilib ketmasin.
 *
 * O'yin kartasidan ("O'ynash" tugmasi) ochilganda Android Telegram sahifadan kelgan HAR QANDAY xabarga
 * ulashish oynasini ochadi (WebviewActivity.java, TelegramWebviewProxy.postEvent: tekshiruvsiz showDialog(ShareAlert)).
 * telegram-web-app.js esa yuklanishi bilan va ready()/expand() da bir nechta xabar yuboradi.
 * Shuning uchun Mini App bo'lmagan oynada ularni o'tkazmaymiz, faqat haqiqiy ulashish (share_game, share_score) o'tadi.
 *
 * Mini App ichida hech narsa o'zgarmaydi. Bu fayl telegram-web-app.js dan OLDIN ulanishi shart.
 */
(function () {
  var proxy = window.TelegramWebviewProxy;
  if (!proxy || typeof proxy.postEvent !== 'function') return;
  var mini = /tgWebApp(Data|Version|Platform)/;
  if (mini.test(location.hash)) return;
  try { if (mini.test(sessionStorage.getItem('__telegram__initParams') || '')) return; } catch (_) { /* xotira yopiq */ }
  window.TelegramWebviewProxy = {
    postEvent: function (name, data) {
      if (name === 'share_game' || name === 'share_score') proxy.postEvent(name, data || '');
    },
  };
})();
