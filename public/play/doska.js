// Hamma sahifadagi doska shu yerdan olinadi: Chessground va unga ikki tuzatish.
// 1) Chessground doskaning ekrandagi o'rnini eslab qoladi. Sahifa joylashuvi o'zgarib doska pastga yoki tepaga surilsa,
//    eski o'rin bo'yicha hisoblab, bosilgan katakni qo'shnisi bilan adashtirardi (sudrash ishlab, bosib yurish ishlamasdi).
//    Endi har bosishda o'rni yangidan o'lchanadi.
// 2) Barmoq bosganda ozgina siljiydi. Telefonda 10 pikselgacha siljish bosish hisoblanadi, sudrash emas.
import { Chessground as base } from 'https://cdn.jsdelivr.net/npm/chessground@9.1.1/+esm';

const TOUCH = !!window.matchMedia?.('(pointer: coarse)').matches;
export const Chessground = (el, config = {}) => {
  const cg = base(el, TOUCH ? { ...config, draggable: { distance: 10, ...config.draggable } } : config);
  if (!config.viewOnly) for (const t of ['touchstart', 'mousedown']) el.addEventListener(t, () => cg.state.dom.bounds.clear(), { capture: true, passive: true });
  return cg;
};
