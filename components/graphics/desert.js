
// The Studio cutouts are artwork only. Existing terrain determines placement and scale.
const groups = {
  plant: ['creosote-1','sage-1','rabbit-2','yucca-1','cholla-2','grass-2'],
  rock: ['boulder-1','boulder-2','pile-1','slab-2','pile-2','cobble-1'],
  build: ['adobe-1','stucco-2','adobe-2','barn-1']
};
const art = {};
export const desertImage = (kind, index) => art[kind]?.[index];

async function readCutout(name) {
  const image = new Image();
  image.src = new URL('../../assets/desert/' + name + '.png', import.meta.url).href;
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
  const pending = {};
  await Promise.all(Object.entries(groups).map(async ([kind, names]) => {
    pending[kind] = await Promise.all(names.map(name => readCutout(kind+'-'+name).catch(() => null)));
  }));
  Object.assign(art, pending);
  redraw();
}

export function drawCutout(c, image, x, y, w, h, haze) {
  c.save();
  c.imageSmoothingEnabled = true;
  c.globalAlpha *= 1 - haze;
  c.drawImage(image, x-w/2, y-h, w, h);
  c.restore();
}
