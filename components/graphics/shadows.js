import { HAZE, mix, rgb } from '../../js/terrain.js';

/* ================= Contact shadows ================= */
// A soft pool of shade where an object meets the ground: stacked ellipses, darkest at the center. rx and ry are the
// outer radii, so the shadow never reaches past the size it is given.
const STEPS = [[1, 0.4], [0.86, 0.4], [0.7, 0.5]], FINE = [[1, 0.18], [0.94, 0.2], [0.87, 0.22], [0.79, 0.24], [0.7, 0.26], [0.6, 0.26]];     // more steps when it is large on screen
function contactShadow(c, x, y, rx, ry, ht, alpha) {
  const col = mix([44, 35, 25], HAZE, ht);
  for (const [k, a] of rx > 12 ? FINE : STEPS) { c.fillStyle = rgb(col, alpha * a); c.beginPath(); c.ellipse(x, y, Math.max(rx * k, 0.6), Math.max(ry * k, 0.5), 0, 0, Math.PI * 2); c.fill(); }
}

export { contactShadow };
