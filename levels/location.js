import { appState } from '../js/session.js';
import { GM, GZD, MIL, SQ, fmtAz, gridToXY, magOf, xyToGrid, xyToPolar } from '../js/core.js';
import { $ } from '../js/state.js';
import { newTarget, tgtEls } from '../js/targets.js';
import { requestDraw } from '../components/canvas.js';
import { levelResult } from '../js/progression.js';
import { fmtN } from '../js/stats.js';

/* ---------- Level 2: target location ---------- */
function checkLoc() {
  const el = $('locResult'), raw = $('locGrid').value.toUpperCase().replace(/\b11S\b|\bNU\b/g, ''), dg = raw.replace(/\D/g, '');
  el.hidden = false;
  if (dg.length !== 8) { el.innerHTML = `<div class="big">Send an 8-digit grid: four easting digits, then four northing (you entered ${dg.length}).</div>`; return; }
  const p = gridToXY(dg), T = tgtEls().reduce((a, e) => Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(p.x - a.x, p.y - a.y) ? e : a), err = Math.hypot(p.x - T.x, p.y - T.y);
  // Allowance grows with distance: a 1–2 mil target can't be read finer than a few tenths of a mil, so the
  // range error, and with it the grid error, grows with distance.
  const tol = Math.max(100, 0.07 * T.R);
  const q = xyToPolar(p.x, p.y);
  let dAz = q.az - T.az; if (dAz > MIL / 2) dAz -= MIL; if (dAz < -MIL / 2) dAz += MIL;
  const dR = q.R - T.R, dirOK = Math.abs(dAz) <= 10, rngOK = Math.abs(dR) / T.R <= 0.10;
  const ok = (dirOK && rngOK) || err <= tol;
  const reason = dirOK && rngOK ? 'Direction and distance both passed.'
    : err <= tol ? 'Within the grid tolerance.'
    : 'Outside the grid tolerance. Both checks must pass for this grid to count.';
  const li = (st, txt) => `<li><span class="${st}">${st === 'ok' ? '✓' : '✗'}</span><span>${txt}</span></li>`;
  el.innerHTML = `
    <div class="verdict"><span class="chip ${ok ? 'go' : 'nogo'}">${ok ? 'GO' : 'NO-GO'}</span>
      <div class="big">Grid error <b>${fmtN(Math.round(err))} m</b> · grid tolerance ${fmtN(Math.round(tol))} m<br>${reason}<br>
      ${appState.target.group ? 'Nearest vehicle' : 'Target'} ${GZD} ${SQ} <b>${xyToGrid(T.x, T.y)}</b>${appState.target.group ? ` <span class="dim">(any of the 3 counts)</span>` : ''}</div></div>
    <ul class="checks">
      ${li(dirOK ? 'ok' : 'bad', `Direction from your OP: yours ${fmtAz(q.az)}, true ${fmtAz(T.az)} grid (${fmtAz(magOf(T.az))} mag). ${dirOK ? 'Within 10 mils.' : `${fmtN(Math.abs(Math.round(dAz)))} mils ${dAz > 0 ? 'right' : 'left'}. Check the GM conversion: grid = mag + ${GM}.`}`)}
      ${li(rngOK ? 'ok' : 'bad', `Distance: yours ${fmtN(Math.round(q.R))} m, true ${fmtN(Math.round(T.R))} m (${(100 * Math.abs(dR) / T.R).toFixed(1)}% ${dR > 0 ? 'over' : 'short'}).`)}
    </ul>
    <button type="button" class="primary" id="locNext">Next Target</button>`;
  $('locNext').addEventListener('click', newTarget);
  if (!appState.target.locChecked) {
    appState.target.locChecked = true;
    const notes = Array.from(el.querySelectorAll('.checks li'), item =>
      item.querySelector('.ok') ? '' : item.textContent.slice(1).trim()).filter(Boolean);
    if (!ok) notes.unshift(`Grid error ${fmtN(Math.round(err))} m. ${reason}`);
    (appState.prog.locationReview ||= []).push({ stage: appState.course.prev.band, summary: ok ? 'GO' : 'NO-GO', notes });
    levelResult(ok, `Grid error ${fmtN(Math.round(err))} m. ${reason}`);
  }
  requestDraw();
}
$('locGo').addEventListener('click', checkLoc);
$('locGrid').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkLoc(); } });
