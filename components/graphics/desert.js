
// The Studio cutouts are artwork only. Existing terrain determines placement and scale.
import { groups, dimensions } from '../../js/tunisian-art.js';
const images = new Map();
export const regionalImage = id => images.get(id);
const art = {};
export const desertImage = (kind, index) => art[kind]?.[index];

async function readCutout(name) {
  const image = new Image();
  image.src = new URL('../../assets/tunisia/' + name + '.png', import.meta.url).href;
  await image.decode();
  // Discard transparent framing once, before the image enters the stamp cache.
  const cv = document.createElement('canvas');
  const w = cv.width = image.width, h = cv.height = image.height;
  const ctx = cv.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let l = w, r = -1, t = h, b = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (pixels[(y*w+x)*4+3] < 24) continue;
    l = Math.min(x,l); r = Math.max(x,r); t = Math.min(y,t); b = Math.max(y,b);
  }
  if (r < l) throw new Error('Empty artwork: ' + name);
  cv.width = Math.min(256,r-l+1);
  cv.height = Math.min(256,b-t+1);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,l,t,r-l+1,b-t+1,0,0,cv.width,cv.height);
  return cv;
}

export async function loadDesert(redraw) {
  const ids=Object.keys(dimensions);
  // Decode in bounded batches so mobile browsers don't hold all originals at once.
  for (let i=0;i<ids.length;i+=8) {
    await Promise.all(ids.slice(i,i+8).map(async id=>{
      try { images.set(id,await readCutout(id)); }
      catch { console.warn('Missing landscape image: '+id); }
    }));
  }
  for (const kind of ['rock','plant','build']) art[kind]=groups[kind].map(regionalImage);
  redraw();
}

export function drawCutout(c, image, x, y, w, h, haze) {
  c.save();
  c.imageSmoothingEnabled = true;
  c.globalAlpha *= 1 - haze;
  c.drawImage(image, x-w/2, y-h, w, h);
  c.restore();
}
