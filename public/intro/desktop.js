// Kompyuterdagi Telegram'da (Desktop, macOS) ilova butun ekranga ochiladi.
// Telefonda hech narsa o'zgarmaydi. Telegram tepada o'z tugmalarini ko'rsatsa,
// sahifa ularning ostidan boshlanadi (xavfsiz hudud).
(function () {
  var tg = window.Telegram && window.Telegram.WebApp;
  if (!tg || !/^(tdesktop|macos)$/.test(tg.platform || '')) return;
  if (!tg.isVersionAtLeast || !tg.isVersionAtLeast('8.0')) return;
  try { if (!tg.isFullscreen) tg.requestFullscreen(); } catch (_) {}
  var base = null;
  var pad = function () {
    if (!document.body) return;
    if (base === null) base = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
    var top = tg.isFullscreen
      ? ((tg.safeAreaInset && tg.safeAreaInset.top) || 0) + ((tg.contentSafeAreaInset && tg.contentSafeAreaInset.top) || 0)
      : 0;
    document.body.style.paddingTop = top ? (base + top) + 'px' : '';
  };
  try {
    tg.onEvent('fullscreenChanged', pad);
    tg.onEvent('safeAreaChanged', pad);
    tg.onEvent('contentSafeAreaChanged', pad);
  } catch (_) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pad); else pad();
})();
