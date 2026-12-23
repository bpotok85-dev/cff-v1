import { appState } from '../js/session.js';
import { TYPES } from '../js/core.js';
import { MODELS, MODEL_BOUNDS } from '../js/models.js';
import { $, ui } from '../js/state.js';
import { drawField, fieldReady } from './graphics/field.js';
import { drawMan, drawVehicle } from './canvas.js';

/* ---------- Known-size card ---------- */
function sizeCardHTML() {
  const rows = Object.entries(TYPES).map(([k, t]) => `<tr><td><canvas data-thumb="${k}" width="128" height="48" aria-hidden="true"></canvas></td><td><b>${t.name}</b><span class="role">${t.role}</span></td><td class="n">${t.L ?? '—'}</td><td class="n">${t.W ?? '—'}</td><td class="n">${t.H}</td></tr>`).join('');
  const extra = `<tr data-extra-size><td></td><td><b>MG Position</b><span class="role">Sandbagged ring, dug-in troops</span></td><td class="n">—</td><td class="n">3.5</td><td class="n">0.6</td></tr>
    <tr data-extra-size><td></td><td><b>Head And Shoulders</b><span class="role">Soldier in a trench</span></td><td class="n">—</td><td class="n">0.5</td><td class="n">0.5</td></tr>`;
  return `<table class="sztable"><thead><tr><th></th><th>Type</th><th class="n">L</th><th class="n">W</th><th class="n">H</th></tr></thead><tbody>${rows}${extra}</tbody></table>
    <div class="szrule">Broadside → length (hull, not gun)<br>Head-on / tail-on → width<br>Oblique or unsure → height<br>WeRM: W = R × m (R in km)<br>Power-line poles stand 70 m apart</div>`;
}
function drawThumbs() {
  document.querySelectorAll('canvas[data-thumb]').forEach(cv => {
    const k = cv.dataset.thumb, c = cv.getContext('2d'), W = cv.width, H = cv.height;
    c.clearRect(0, 0, W, H);
    if (drawField(c,k,W/2,H-4,k==='inf'?21:12,0,0.03,0)) return;
    if (k === 'inf') { const pm = (H - 6) / 1.8; for (let i = 0; i < 3; i++) drawMan(c, W * 0.3 + i * W * 0.2, H - 3, pm, false, '#cdc6ac'); return; }
    const b = MODEL_BOUNDS[k], pm = Math.min((W - 8) / (b.x1 - b.x0), (H - 6) / b.y1);
    drawVehicle(c, MODELS[k], 4 - b.x0 * pm, H - 3, pm, 0, 0.06, 0, [205, 198, 172]);
  });
}
function corrCardHTML(tableFirst = false) {
  const ots = [0.5, 1, 2, 3, 4], mils = [10, 20, 30, 50, 100];
  const tbl = `<table class="sztable"><thead><tr><th>Mils</th>${ots.map(o => `<th class="n">OT ${o}</th>`).join('')}</tr></thead><tbody>${mils.map(m => `<tr><td class="n" style="text-align:left">${m}</td>${ots.map(o => `<td class="n">${Math.round(m * o / 10) * 10}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `${tableFirst ? tbl : ''}<h4>Deviation</h4>
    <p class="eq">Correction (m) = OT factor × mils</p>
    <ul><li>OT factor = OT distance ÷ 1000. 1,000 m or more: nearest whole number (ends in 5 → nearest even). Under 1,000 m: nearest tenth.</li>
      <li>Read the burst to the nearest 5 mils. Correct the opposite way: burst right → LEFT.</li>
      <li>Big spotting off the edge? Switch the binoculars to Full field (Z) to see the whole ±50 scale.</li>
      <li>Send to the nearest 10 m. HE minimum 30 m.</li></ul>
    ${tableFirst ? '' : tbl}
    <h4>Range</h4>
    <ul><li>Spot OVER or SHORT from your OT line. Over → DROP, short → ADD.</li>
      <li>Multiples of 100 m while adjusting. 50 m only when entering fire for effect.</li>
      <li>Bracket with ADD/DROP 100, 200, 400 or 800: large enough to put the next round on the other side. Guide by OT distance: up to 1,000 m 100 · 1,001–2,000 m 200 · beyond 400.</li>
      <li>Once bracketed, split toward the target: 400 → 200 → 100. At a 100 m bracket: ADD/DROP 50, FIRE FOR EFFECT.</li>
      <li>Fire for effect when a round has effect, lands inside 30 m deviation and 50 m range, or at the 100 m split.</li>
      <li>Effective casualty radius (HE): 81 mm 35 m · 155 mm 50 m.</li>
      <li>Danger close: creep, 100 m or less per correction.</li></ul>
    ${tableFirst ? '' : `<h4>Sequence</h4>
    <p>Target number, direction (if changed 100+ mils), deviation, range, height of burst, change in mission, repeat or FFE.</p>
    <p class="ex">TGT# AJ2200, LEFT 30, DROP 200, OVER</p>
    <h4>After Fire For Effect</h4>
    <ul><li>Refinements: deviation and range to the nearest 10 m, with REPEAT to fire again.</li>
      <li>End of mission: target number, END OF MISSION, surveillance.</li></ul>`}
    <h4>Angle T</h4>
    <p>At 500 mils or more, range dispersion shows up as deviation. If a correction overshoots, cut the next one by half or a third.</p>`;
}
const corrTog = $('corrTog');
function syncOverlay() {
  const hideExtras = [1, 2, 3].includes(appState.course?.n);
  for (const row of document.querySelectorAll('[data-extra-size]')) row.hidden = hideExtras;
  // Reference cards live in the battleboard tabs; nothing is drawn over the optic.
  $('sizeOverlay').hidden = true; $('corrOverlay').hidden = true;
  $('corrCardAside').hidden = appState.mode !== 'cff';
}
corrTog.addEventListener('change', () => { try { localStorage.setItem('cff-corr-card', corrTog.checked ? 'on' : 'off'); } catch (_) {} syncOverlay(); });
$('corrOverlay').innerHTML = '<button type="button" class="szclose" id="corrClose" aria-label="Hide corrections card">Hide</button><h3>Corrections</h3>' + corrCardHTML();
$('corrClose').addEventListener('click', () => { corrTog.checked = false; corrTog.dispatchEvent(new Event('change')); });
ui.sizeTog.addEventListener('change', () => { try { localStorage.setItem('cff-size-card', ui.sizeTog.checked ? 'on' : 'off'); } catch (_) {} syncOverlay(); });
$('sizeOverlay').innerHTML = '<button type="button" class="szclose" id="szClose" aria-label="Hide size card">Hide</button><h3>Known sizes · meters</h3>' + sizeCardHTML();
$('szClose').addEventListener('click', () => { ui.sizeTog.checked = false; ui.sizeTog.dispatchEvent(new Event('change')); });
$('sizeAside').innerHTML = sizeCardHTML();
drawThumbs();
fieldReady.then(drawThumbs);

export { corrCardHTML, syncOverlay };
