// ================= LOGO ART =================
// The logo SVGs as images for canvas textures. They load a moment after the page does, so a texture
// is painted once right away and again when its image arrives.
import { canvasTex } from './utils.js';
import wordUrl from '../docs/uosga-wordmark.svg';
import navyUrl from '../docs/uosga-wordmark-mono-navy.svg';

const load = url => { const i = new Image(); i.src = url; return i; };
export const WORD = load(wordUrl), WORD_NAVY = load(navyUrl), BADGE = load('/favicon.svg');

// like canvasTex, but draw(ctx, w, h, put) can use put(x, y, width) to stamp the logo
export function logoTex(img, w, h, draw) {
  const ready = () => img.complete && img.naturalWidth > 0;
  const paint = c => draw(c, w, h, (x, y, dw) => { if (ready()) c.drawImage(img, x, y, dw, dw * img.naturalHeight / img.naturalWidth); });
  const t = canvasTex(w, h, paint);
  if (!ready()) img.addEventListener('load', () => { paint(t.image.getContext('2d')); t.needsUpdate = true; }, { once: true });
  return t;
}
