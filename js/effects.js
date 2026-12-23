import { appState } from './session.js';
import { TYPES, elOf, milToRad, xyToPolar } from './core.js';
import { ground } from './terrain.js';
import { LIN_COVER, SUPP_NEED, suppP } from '../levels/linear.js';
import { AREA_NEED, areaState } from '../levels/area.js';
import { requestDraw } from '../components/canvas.js';
import { aimPoint, fdc, later, laterMs, schedule, sys } from './mission.js';
import { crump } from '../components/audio.js';
import { checkAdjustment, checkFFE } from '../components/feedback.js';
import { finish } from './completion.js';

const EFF_ORDER = ['INTACT', 'SUPPRESSED', 'NEUTRALIZED', 'DESTROYED'];
function evalEffects() {
  const t = appState.target; if (!t) return;
  if (t.area) {
    // Area target: each vehicle is suppressed by a burst inside the ECR (or killed by its own rules); the area counts
    // as suppressed when at least half the vehicles are. Adjusting rounds alone never make FFE "due on effect".
    for (const el of t.group) el.state = areaState(el.type, el.impacts);
    const at = k => t.group.filter(e => EFF_ORDER.indexOf(e.state) >= k).length / t.group.length;
    t.area.cover = at(1); t.state = at(2) >= AREA_NEED ? 'NEUTRALIZED' : at(1) >= AREA_NEED ? 'SUPPRESSED' : 'INTACT'; t.anyEffect = false;
  } else if (t.group) {
    for (const el of t.group) el.state = stateOf(t.type, el.impacts);
    const r = t.group.map(e => EFF_ORDER.indexOf(e.state)).sort((a, b) => b - a);
    t.state = EFF_ORDER[r[1]]; t.anyEffect = r[0] > 0;
  } else if (t.linear) {
    // Each 20 m of the line is judged like troops dug in; the line counts as suppressed (or neutralized) when at
    // least 80% of its length is. Adjusting rounds alone can't get there, so they never make FFE "due on effect".
    // Suppression of dug-in troops from measured data (see suppP): each 20 m stretch counts as suppressed when the
    // fire for effect gives at least a 90% chance its troops keep their heads down. Adjusting rounds don't count
    // (suppression lasts only while rounds are falling). Neutralized: 3 rounds inside the ECR.
    for (const sg of t.linear.segs) {
      const I = sg.impacts || [], k = I.filter(i => i.d <= appState.M81.ecr).length;
      sg.p = 1 - I.filter(i => i.ffe).reduce((q, i) => q * (1 - suppP(i.d)), 1);
      sg.state = k >= 3 ? 'NEUTRALIZED' : sg.p >= SUPP_NEED ? 'SUPPRESSED' : 'INTACT';
    }
    const n = t.linear.segs.length, at = k => t.linear.segs.filter(sg => EFF_ORDER.indexOf(sg.state) >= k).length / n;
    t.linear.cover = at(1); t.linear.neut = at(2);
    t.state = at(2) >= LIN_COVER ? 'NEUTRALIZED' : at(1) >= LIN_COVER ? 'SUPPRESSED' : 'INTACT'; t.anyEffect = false;
  } else { t.state = stateOf(t.type, t.impacts); t.anyEffect = t.state !== 'INTACT'; }
  t.sig = t.group ? t.group.map(e => e.state).join(',') : t.linear ? t.linear.segs.map(sg => sg.state[0]).join('') : t.state;
}
function stateOf(type, I) {
  const kind = TYPES[type].kind;
  // Effective casualty radius (ECR): 81 mm HE 35 m, 155 mm HE 50 m. Vehicle-kill distances scale with the same ratio.
  const ecr = appState.M81.ecr, k = ecr / 35, n = r => I.filter(i => i.d <= r * k).length, nf = r => I.filter(i => i.d <= r * k && i.ffe).length;
  const nE = f => I.filter(i => i.d <= ecr * f).length, nfE = f => I.filter(i => i.d <= ecr * f && i.ffe).length;
  let st = 'INTACT';
  // A close hit on a vehicle is a firepower or mobility kill, which doctrine reports as NEUTRALIZED (MCWP A-5).
  if (kind === 'armor') { if (n(6)) st = 'NEUTRALIZED'; else if (nfE(1) >= 3) st = 'SUPPRESSED'; }
  else if (kind === 'light') { if (n(8) >= 2) st = 'DESTROYED'; else if (n(8)) st = 'NEUTRALIZED'; else if (nfE(1) >= 3) st = 'SUPPRESSED'; }
  else if (kind === 'soft') { if (n(6) || n(15) >= 2) st = 'DESTROYED'; else if (n(15) || n(40) >= 2) st = 'NEUTRALIZED'; }
  else { if (nE(1) >= 3) st = 'NEUTRALIZED'; else if (nE(1.7)) st = 'SUPPRESSED'; }      // troops: 3+ rounds inside the ECR neutralize
  return st;
}
function impact(p, kind) {
  const m = appState.mission;
  const pol = xyToPolar(p.x, p.y), g = ground(pol.az, pol.R);
  appState.bursts.push({ x: p.x, y: p.y, az: pol.az, R: pol.R, el: elOf(g, pol.R), t0: performance.now(), sc: appState.M81.burst });
  if (appState.bursts.length > 40) appState.bursts.shift();
  const soundDelay = pol.R / 340 * 1000;
  const big = appState.M81.burst; laterMs(() => crump(pol.R, big), soundDelay);
  const dT = Math.hypot(p.x - appState.target.x, p.y - appState.target.y);
  appState.target.impacts.push({ d: dT, ffe: kind === 'ffe' });
  if (dT <= appState.M81.ecr) appState.target.lastEcrHit = performance.now();         // inside the ECR: the vehicle smokes for a while
  if (appState.target.group) for (const el of appState.target.group) {
    const d = Math.hypot(p.x - el.x, p.y - el.y); el.impacts.push({ d, ffe: kind === 'ffe' });
    if (d <= appState.M81.ecr) el.lastEcrHit = performance.now();
  }
  if (appState.target.linear) for (const sg of appState.target.linear.segs) (sg.impacts = sg.impacts || []).push({ d: Math.hypot(p.x - sg.x, p.y - sg.y), ffe: kind === 'ffe' });
  evalEffects(); appState.staticKey = '';
  m.rounds.push({ n: m.rounds.length + 1, x: p.x, y: p.y, aim: p.aim, kind, volley: kind === 'ffe' ? m.ffeVolleys : 0 });
  m.inFlight = Math.max(0, m.inFlight - 1);
  if (m.inFlight === 0) m.nextImpact = null;
  if (kind === 'adj') checkAdjustment(m.rounds[m.rounds.length - 1]);
  if (kind === 'adj' && m.judge && appState.target.state === 'DESTROYED' && m.inFlight === 0)
    later(() => { if (appState.mission === m && m.phase !== 'done') { sys('Target destroyed by the adjusting round. Adjustment complete.'); m.adjDone = true; finish(true); } }, 1);
  requestDraw();
}
function fireAdjust() {
  const m = appState.mission; m.phase = 'adjust';
  schedule([{ ...aimPoint(m.ap), aim: { ...m.ap }, dt: 0 }], 'adj');
}
// Rounds per piece in effect. The FDO sets the volume (3-10); for an area target sent with its size it doubles the
// mortar section's rounds (6) and adds one for the battery (3), so the sheaf can cover the area.
const volley = m => m.area ? (appState.M81.sheaf === 'circular' ? 3 : 6) : appState.M81.rounds;
function areaOffset(A, q, N, i, n) {
  if (A.shape === 'rect') {
    const cols = Math.max(1, Math.min(N, Math.round(Math.sqrt(N * A.len / A.wid)))), rows = Math.ceil(N / cols);
    const cI = q % cols, rI = Math.floor(q / cols), u = ((cI + 0.5) / cols - 0.5) * A.len, v = ((rI + 0.5) / rows - 0.5) * A.wid;
    const a = milToRad(A.att), ax = [Math.sin(a), Math.cos(a)], cr = [ax[1], -ax[0]];
    return [ax[0] * u + cr[0] * v, ax[1] * u + cr[1] * v];
  }
  // circular: artillery aim points half way from the center to the edge (5905a); mortars search and traverse
  // the circle (two thirds of the rounds on a ring at 0.65 R, the rest on a ring at 0.25 R)
  if (appState.M81.sheaf === 'circular') { const a = 2 * Math.PI * i / n; return [Math.cos(a) * A.r / 2, Math.sin(a) * A.r / 2]; }
  const outer = Math.round(N * 2 / 3), ring = q < outer, k = ring ? q : q - outer, m = ring ? outer : N - outer, rr = ring ? 0.65 : 0.25, a = 2 * Math.PI * (k + (ring ? 0 : 0.5)) / m;
  return [Math.cos(a) * A.r * rr, Math.sin(a) * A.r * rr];
}
function fireFFE() {
  const m = appState.mission; m.phase = 'ffe'; m.ffeVolleys++;
  // Only the current volley can activate the Stage 4.1 vehicle smoke cue.
  if (appState.course?.n === 4 && !appState.prog.polarStage) appState.target.lastEcrHit = 0;
  const pts = [];
  const n = appState.M81.tubes;
  const gx = m.ap.x - appState.GUN.x, gy = m.ap.y - appState.GUN.y, gR = Math.hypot(gx, gy), u = [gx / gR, gy / gR], rt = [u[1], -u[0]];
  const V = volley(m), N = n * V;
  for (let i = 0; i < n; i++) for (let j = 0; j < V; j++) {
    // mortar section: guns side by side across the GTL; battery: circular sheaf around the aim point.
    // Linear target: the pieces are spread along the sent length and attitude. Artillery: the battery's aim points
    // run end to end (outer guns on the ends, the rest evenly between). Mortars traverse an equal segment each, one
    // round per aim point, so the section's rounds run evenly from end to end (outermost within 1/24 of the length).
    let lat, rg;
    if (m.area) {
      const [wx, wy] = areaOffset(m.area, i * V + j, N, i, n);
      lat = wx * rt[0] + wy * rt[1]; rg = wx * u[0] + wy * u[1];
    } else if (m.lin) {
      const k = appState.M81.sheaf === 'circular' ? i / (n - 1) : (i + (j + 0.5) / appState.M81.rounds) / n;
      const a = milToRad(m.lin.att), off = (k - 0.5) * m.lin.len, wx = Math.sin(a) * off, wy = Math.cos(a) * off;
      lat = wx * rt[0] + wy * rt[1]; rg = wx * u[0] + wy * u[1];
    } else {
      const a = i / n * 2 * Math.PI;
      lat = appState.M81.sheaf === 'circular' ? Math.cos(a) * appState.M81.spacing : (i - (n - 1) / 2) * appState.M81.spacing; rg = appState.M81.sheaf === 'circular' ? Math.sin(a) * appState.M81.spacing : 0;
    }
    pts.push({ ...aimPoint(m.ap, lat, rg), dt: i * 0.6 + j * appState.M81.rof });
  }
  schedule(pts, 'ffe', () => { fdc(`TGT# ${appState.mission.tgtNo}, ROUNDS COMPLETE, OVER`); appState.mission.await = appState.mission.dev || appState.mission.pre ? null : 'ROUNDS COMPLETE'; checkFFE(); });
}

export { EFF_ORDER, areaOffset, evalEffects, fireAdjust, fireFFE, impact, stateOf, volley };
