import { radToMil } from '../../js/core.js';
import { HAZE, ITEMS, hazeT, mix, mulberry32, rgb } from '../../js/terrain.js';
import { PX_PER_MIL_BINO } from '../../js/state.js';
import { contactShadow } from './shadows.js';
import { desertImage, drawCutout, regionalImage } from './desert.js';
import { lru, prepare } from './cache.js';

/* ================= Shrubs and rocks ================= */
// Each shrub or rock is a small picture stamped at its true width and height, with its shadow. The pictures are drawn
// once per shape, tone, haze step and size, then reused. Shape and tone come from the object itself, so nothing
// changes from frame to frame.
const SHAPES = 6, TONES = 3, HAZES = 14, SIZES = [12, 32, 96, 256];
const L = 0.6, RT = 0.9, UP = 1.04, DN = 0.3;                                // room around the object, in widths and heights
const stamps = lru(420);
const at = (px, up) => [px * (L + RT), up * (UP + DN)];

// The two overhead pile cutouts leave stones suspended in profile. Compose
// those slots from side views instead. Each row shares a ground line.
const piles = {
  2: [[0,.04,.86,1], [3,-.21,.49,.45], [1,.26,.39,.36], [5,-.02,.26,.23]],
  4: [[3,-.12,.69,.74], [0,.23,.46,.56], [5,-.36,.28,.28], [1,.02,.34,.32]]
};
function drawStone(c, image, x, width, height, haze) {
  c.save();
  c.translate(x,0);
  c.scale(width,height);
  const shade = c.createRadialGradient(0,0,0,0,0,0.56);
  shade.addColorStop(0,'rgba(46,32,20,0.72)');
  shade.addColorStop(1,'rgba(46,32,20,0)');
  c.save();
  c.scale(1,0.19);
  c.fillStyle = shade;
  c.fillRect(-.56,-.56,1.12,1.12);
  c.restore();
  // Sink the rounded underside into the ground and clip the buried portion.
  c.beginPath();
  c.rect(-.5,-1,1,1);
  c.clip();
  drawCutout(c,image,0,.14,1,1.14,haze);
  c.restore();
}

function stamp(rock, shape, tone, haze, size, ratio) {
  const art = rock && piles[shape] ? piles[shape].every(([id]) => desertImage('rock',id))
    : desertImage(rock ? 'rock' : 'plant', shape);
  const key = (art ? 10000 : 0) + ((((rock ? 1 : 0) * SHAPES + shape) * TONES + tone) * HAZES + haze) * 4 + size;
  let cv = stamps.get(key); if (cv) return cv;
  const px = SIZES[size], up = px * ratio, ht = haze / HAZES * 0.42, r = mulberry32(shape * 977 + (rock ? 5000 : 0) + 3), t = (tone + 0.5) / TONES;
  const [w, h] = at(px, up); cv = document.createElement('canvas'); cv.width = Math.ceil(w); cv.height = Math.ceil(h);
  const c = cv.getContext('2d'); c.setTransform(cv.width / (L + RT), 0, 0, -cv.height / (UP + DN), cv.width * L / (L + RT), cv.height * UP / (UP + DN));
  const col = (base, k, a = 1) => rgb(mix(base.map(v => v * k), HAZE, ht), a);
  if (rock && art) {
    c.scale(1,-1);
    if (piles[shape]) {
      for (const [id,x,width,height] of piles[shape]) {
        drawStone(c,desertImage('rock',id),x,width,height,ht);
      }
    } else drawStone(c,art,0,1,1,ht);
    return stamps.set(key,cv);
  }
  // shadow: a soft pool under the object, stretched away from the sun
  for (const [x, rx, ry, a] of [[0.18, 0.64, 0.17, 0.5], [0.04, 0.5, 0.08, 0.45]]) {
    c.save(); c.translate(x, 0); c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0.25, 0, 0, 1); g.addColorStop(0, col([58, 45, 32], 1, a)); g.addColorStop(1, col([58, 45, 32], 1, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill(); c.restore();
  }
  if (art) {
    c.scale(1, -1);
    drawCutout(c, art, 0, 0, 1, 1, ht);
  } else (rock ? drawRock : drawShrub)(c, r, t, col, px);
  return stamps.set(key, cv);
}
// Desert scrub: a lumpy dome of small leaf clusters over a dark, open base. x runs from -0.5 to 0.5, y from 0 to 1.
function drawShrub(c, r, t, col, px) {
  const base = mix([80, 85, 54], [112, 109, 72], t), a1 = r() * 6, a2 = r() * 6, lean = (r() - 0.5) * 0.16;
  const edge = q => 1 - 0.11 * (1 + Math.sin(q * 3 + a1)) * 0.5 - 0.09 * (1 + Math.sin(q * 7 + a2)) * 0.5;       // outline at angle q
  c.fillStyle = col(base, 0.56); c.beginPath();
  for (let i = 0; i <= 24; i++) { const q = i / 24 * Math.PI, k = edge(q) * 0.9; c.lineTo(Math.cos(q) * 0.5 * k, Math.pow(Math.sin(q), 0.9) * k); }
  c.closePath(); c.fill();
  const n = px < 20 ? 16 : px < 50 ? 60 : 230, size = px < 20 ? 0.13 : px < 50 ? 0.075 : 0.042;
  for (let i = 0; i < n; i++) {
    const q = r() * Math.PI, d = Math.sqrt(0.08 + 0.92 * r()) * edge(q), s = size * (0.6 + 0.8 * r());
    let x = Math.cos(q) * 0.5 * d + lean * d * 0.3, y = Math.pow(Math.sin(q), 0.9) * d;
    x = Math.max(-0.5 + s * 0.7, Math.min(0.5 - s * 0.7, x)); y = Math.max(s, Math.min(1 - s, y));
    const lit = 0.66 + 0.42 * y - 0.3 * x + (r() - 0.5) * 0.3;                  // sun from the upper left
    c.fillStyle = col(r() < 0.14 ? mix(base, [150, 138, 98], 0.6) : base, lit);      // a few dry clusters
    c.beginPath(); c.ellipse(x, y, s * 0.72, s, (r() - 0.5) * 1.6, 0, Math.PI * 2); c.fill();
  }
}
// Weathered boulder: an angular outline split into a sunlit top, a middle face and a shaded right side.
function drawRock(c, r, t, col, px) {
  const base = mix([124, 109, 91], [158, 142, 120], t), j = k => (r() - 0.5) * k;
  const top = [[-0.36 + j(0.08), 0.56 + j(0.2)], [-0.16 + j(0.12), 0.93 + j(0.1)], [0.14 + j(0.12), 1], [0.35 + j(0.08), 0.68 + j(0.2)]];
  const ridge = [[-0.2 + j(0.08), 0.5 + j(0.14)], [0.08 + j(0.12), 0.62 + j(0.14)], [0.2 + j(0.06), 0.52 + j(0.12)]];
  const left = [-0.5, 0.12 + 0.12 * r()], right = [0.5, 0.1 + 0.14 * r()], foot = [[0.4, 0], [-0.42, 0]];
  const poly = (pts, k) => { c.fillStyle = col(base, k); c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fill(); };
  poly([left, ...top, right, ...foot], 0.84);
  poly([left, ...top, ridge[2], ridge[1], ridge[0]], 1.1);
  poly([top[3], right, foot[0], [0.16 + j(0.1), 0], ridge[2]], 0.62);
  if (px < 30) return;
  poly([left, ridge[0], [-0.24 + j(0.1), 0], foot[1]], 0.94);
  for (let i = 0; i < (px < 100 ? 10 : 46); i++) {                              // pits and lichen
    const x = -0.36 + 0.7 * r(), y = 0.08 + 0.5 * r(), s = 0.012 + 0.02 * r();
    c.fillStyle = col(base, r() < 0.6 ? 0.66 : 1.16, 0.5); c.beginPath(); c.ellipse(x, y, s, s * 1.3, 0, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = col(base, 0.48, 0.6); c.lineWidth = 0.012; c.beginPath(); c.moveTo(...ridge[1]); c.lineTo(0.02 + j(0.12), 0.28); c.lineTo(-0.04 + j(0.2), 0.05); c.stroke();
}

// Cache the cutout and its contact shadow together for distant scenery.
const ruralStamps = lru(200);
function ruralStamp(it,image,pixels) {
  const size=pixels<=12?16:pixels<=32?40:96;
  const key=it.art+':'+size;
  const cached=ruralStamps.get(key);
  if(cached) return cached;
  const cv=document.createElement('canvas');
  cv.width=cv.height=size;
  const g=cv.getContext('2d');
  g.imageSmoothingQuality='high';
  const shade=g.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,'rgba(55,40,27,0.50)');
  shade.addColorStop(1,'rgba(55,40,27,0)');
  g.save(); g.translate(size*0.47,size*0.89); g.scale(size*0.46,size*0.085);
  g.fillStyle=shade; g.fillRect(-1,-1,2,2); g.restore();
  g.drawImage(image,0,0,size*0.8,size*0.9);
  return ruralStamps.set(key,cv);
}

function drawItem(c, it, X, Y, s) {
  const pm = s * radToMil(1 / it.R), w = it.w * pm, h = it.h * pm, x = X(it.az), y = Y(it.el), ht = hazeT(it.R);
  if (w < 0.45) return;
  if (it.art) {
    const image=regionalImage(it.art);
    if (!image) return;
    const pixels=Math.max(w,h)*c.getTransform().a;
    if (pixels<=72) {
      const alpha=c.globalAlpha;
      c.globalAlpha=alpha*(1-ht);
      c.drawImage(ruralStamp(it,image,pixels),x-w/2,y-h,w/0.8,h/0.9);
      c.globalAlpha=alpha;
      return;
    }
    if (w>2) contactShadow(c,x+w*0.11,y,w*0.58,h*0.06,ht,0.48);
    drawCutout(c,image,x,y,w,h,ht);
    return;
  }
  const dev = w * c.getTransform().a;
  if (dev < 3) {                                                              // a few pixels at most: a plain mark is enough
    const base = it.rock ? mix([112, 99, 84], [144, 130, 110], it.tone) : mix([74, 79, 50], [102, 100, 66], it.tone);
    c.fillStyle = rgb(mix(base, HAZE, ht), w < 1.2 ? 0.6 : 1);
    c.beginPath(); c.ellipse(x, y - h / 2, Math.max(w / 2, 0.4), Math.max(h / 2, 0.4), 0, 0, Math.PI * 2); c.fill(); return;
  }
  const cv = pictureOf(it, dev);
  c.drawImage(cv, x - L * w, y - UP * h, (L + RT) * w, (UP + DN) * h);
}
function pictureOf(it, dev) {                                                // dev: width in device pixels
  const ht = hazeT(it.R), size = dev <= 14 ? 0 : dev <= 40 ? 1 : dev <= 130 ? 2 : 3, shape = Math.floor((it.worldX ?? it.x) * 7.31 + (it.worldY ?? it.y) * 3.17) % SHAPES;
  return stamp(it.rock, (shape + SHAPES) % SHAPES, Math.min(TONES - 1, it.tone * TONES | 0), Math.min(HAZES - 1, Math.round(ht / 0.42 * HAZES)), size, it.rock ? 0.5 : 0.72);
}
// Draw the pictures the binocular view will need while the home page is showing.
prepare((function* () {
  const s = PX_PER_MIL_BINO * (window.devicePixelRatio || 1);
  for (const it of ITEMS) { const dev = it.w * radToMil(1 / it.R) * s; if (dev >= 3 && dev <= 130 && stamps.size < 330) { pictureOf(it, dev); yield; } }
})());
const ruralCacheSize = () => ruralStamps.size;
const stampCacheSize = () => stamps.size;

export { drawItem, stampCacheSize, ruralCacheSize };
