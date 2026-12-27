import { isMissionLevel } from './stages.js';
import { appState } from './session.js';
import { AGENCIES, GM, GRID_RE, GZD, MIL, OBS_CS, OBS_NORM, SQ, TYPES, agencyIn, fmtGrid, gridToXY, posrepPend, posreps, setAgency } from './core.js';
import { level } from './state.js';
import { renderReport } from './targets.js';
import { fmtN } from './stats.js';
import { pad4 } from './parser.js';
import { addError, callOK, checkVShift, coach, fdc, later, mtoReadback, processMission, readback, sayAgain, sendMTO, sys } from './mission.js';
import { refreshChips, updatePreview } from '../components/transmission.js';
import { fireAdjust, fireFFE } from './effects.js';
import { parseCorrection } from './adjustment.js';
import { endMission } from './completion.js';

function magToGrid(s, note) {
  return s.replace(/ DIRECTION (\d+) (?:MILS )?MAGNETIC /g, (_, d) => { const g = (+d + GM) % MIL; if (note) note(+d, g); return ` DIRECTION ${g} `; })
          .replace(/ DIRECTION (\d+) MILS(?: GRID)? /g, ' DIRECTION $1 ');
}
function handle(s) {
  const m = appState.mission;
  // Standard is mils grid; a direction marked MAGNETIC is converted (MCWP 2-3: the unit must be stated if not grid).
  s = magToGrid(s, (d, g) => coach(`Magnetic ${pad4(d)} is grid ${pad4(g)} (add ${GM}). The FDC works in grid.`));
  const isAck = w => s.includes(` ${w} `) && s.replace(/TGT#?|TARGET NUMBER|AJ ?\d+/g, ' ').replace(new RegExp(`\\b(${w}|OUT|ROGER|${OBS_NORM}|THIS IS|DE|${appState.FDC_CS})\\b`, 'g'), ' ').trim() === '';
  const ackWord = ['SHOT', 'SPLASH', 'ROUNDS COMPLETE'].find(isAck);
  if (ackWord) {
    if (!/ OUT /.test(s)) addError(`Acknowledge ${ackWord.toLowerCase()} with OUT`);
    if (m.await === ackWord) m.await = null;
    return;
  }
  if (m.await) { addError(`Did not acknowledge ${m.await}`); m.await = null; }
  if (m.phase !== 'call' && !/ OVER /.test(s) && m.phase !== 'mto') addError('Transmissions that need a reply end with OVER');

  if (m.phase === 'call' && m.stage === 0 && !m.dev && !m.pre && !isMissionLevel()) { const k = agencyIn(s); if (k && k !== appState.agencyKey) setAgency(k); }
  switch (m.phase) {
    case 'call':
      if (m.stage > 0 && / (END OF MISSION|CANCEL) /.test(s)) {
        fdc('END OF MISSION, OUT');
        Object.assign(m, { stage: 0, method: null, methodImplied: false, type: null, dir: null, dist: null, grid: null, readbacks: 0 });
        sys('Call cancelled. Send a new call for fire on the same target.');
        return;
      }
      if (m.stage === 0 && / (POSREP|MY LOCATION|LOCATION|POSITION) /.test(s)) return handlePosrep(s);
      if (m.stage === 0 && appState.posrepPending) return handlePosrepGrid(s);
      if (m.stage === 0 && !appState.posrep) {
        if (Object.keys(posreps).length) sys(`${appState.FDC_CS} has not received your POSREP yet. Each firing agency needs it.`);
        fdc(`${OBS_CS} DE ${appState.FDC_CS}, SEND POSREP BEFORE FIRE MISSIONS, OVER`);
        addError('Fire mission sent before a position report');
        coach(POSREP_FMT_FN());
        return;
      }
      return parseCall(s);
    case 'dc':
      if (/ DANGER CLOSE /.test(s)) { m.dangerClose = true; fdc('DANGER CLOSE, OUT'); return later(sendMTO, 5); }
      if (/ END OF MISSION | CANCEL /.test(s)) return endMission(s);
      return sayAgain('DANGER CLOSE OR END OF MISSION', 'Send DANGER CLOSE, OVER to continue, or END OF MISSION, OVER.');
    case 'process':
      if (m.method === 'GRID' && / DIRECTION (\d+) / .test(s) && !/ (LEFT|RIGHT|ADD|DROP) /.test(s)) {   // OT direction sent right after the call
        const d = +s.match(/ DIRECTION (\d+) /)[1]; if (d <= 6399) { m.dir = d; fdc(`DIRECTION ${pad4(d)}, OUT`); return; }
      }
      fdc('WAIT, OUT'); return;
    case 'mto': return mtoReadback(s);
    case 'ready':
      if (/ CANCEL AT MY COMMAND /.test(s)) m.control = 'WR';
      if ((/ FIRE /.test(s) && !/ FIRE FOR EFFECT /.test(s)) || / CANCEL AT MY COMMAND /.test(s)) {
        fdc(/ CANCEL AT MY COMMAND /.test(s) ? 'CANCEL AT MY COMMAND, OUT' : 'FIRE, OUT');
        const fn = m.readyFire || (m.type === 'FFE' ? fireFFE : fireAdjust); m.readyFire = null; m.phase = 'process';
        return later(fn, 2);
      }
      if (/ END OF MISSION /.test(s)) return endMission(s);
      return sayAgain('ALL AFTER READY', 'At my command: send FIRE, OVER when you want the round.');
    case 'adjust': case 'ffe': return parseCorrection(s);
  }
}

const POSREP_FMT_FN = () => `${appState.FDC_CS} DE ${OBS_CS}, POSREP, OVER · then, after SEND IT: GRID ${GZD} ${SQ} #### ####, OVER`;
function rejectPosrep(issues) {
  fdc(`${OBS_CS} DE ${appState.FDC_CS}, SAY AGAIN, OVER`);
  addError(`Position report format: ${issues.join('; ')}`);
  if (level() !== 'adv') sys(`Position report not accepted: ${issues.join('; ')}. Format: ${POSREP_FMT_FN()}`);
}
function handlePosrep(s) {
  if (!callOK(s)) {
    fdc(`STATION CALLING ${appState.FDC_CS}, SAY AGAIN YOUR CALL SIGN, OVER`);
    addError('Position report: call signs missing or out of order');
    coach(`Open with both call signs: ${appState.FDC_CS} DE ${OBS_CS}, …`);
    return;
  }
  const issues = [];
  if (!/ POSREP /.test(s)) issues.push('say POSREP');
  if (!/ OVER $/.test(s)) issues.push('end with OVER');
  if (issues.length) return rejectPosrep(issues);
  if (GRID_RE.test(s)) return handlePosrepGrid(s);
  appState.posrepPending = true; posrepPend[appState.agencyKey] = true;
  fdc(`${OBS_CS} DE ${appState.FDC_CS}, SEND IT, OVER`);
  refreshChips(true); updatePreview();
}
function handlePosrepGrid(s) {
  const g = s.match(GRID_RE), issues = [];
  if (!g) issues.push(`send GRID ${GZD} ${SQ} #### ####`);
  else if (![6, 8].includes(g[1].length)) issues.push(`send a 6- or 8-digit grid (you sent ${g[1].length} digits)`);
  if (!/ OVER $/.test(s)) issues.push('end with OVER');
  if (issues.length) return rejectPosrep(issues);
  const xy = gridToXY(g[1]);
  appState.posrep = posreps[appState.agencyKey] = { x: xy.x, y: xy.y, grid: g[1], err: Math.hypot(xy.x, xy.y) };
  appState.posrepPending = false; posrepPend[appState.agencyKey] = false;
  fdc(`GRID ${fmtGrid(g[1])}, OUT`);
  sys(`${appState.FDC_CS} has your location.`);
  if (g[1].length === 6) coach('A 6-digit grid locates you to 100 m. Polar missions are plotted from it, so an 8-digit grid gives a better first round.');
  renderReport(); refreshChips(true); updatePreview();
}
function parseCall(s) {
  const m = appState.mission, over = / OVER /.test(s), consumed = [];
  let rest = s;
  if (m.stage === 0) {
    if (!callOK(s)) {
      fdc(`STATION CALLING ${appState.FDC_CS}, SAY AGAIN YOUR CALL SIGN, OVER`);
      addError('Observer identification incomplete');
      coach(`Open with both call signs: ${appState.FDC_CS} DE ${OBS_CS}, …`);
      return;
    }
    const wo = s.match(/ (ADJUST FIRE|FIRE FOR EFFECT) /), meth = s.match(/ (POLAR|GRID|SHIFT) /);
    if (!wo) { sayAgain('WARNING ORDER', 'Warning order: ADJUST FIRE (or FIRE FOR EFFECT), then POLAR. No method means GRID.'); return; }
    if (meth && meth[1] === 'SHIFT') {
      fdc(`${OBS_CS} DE ${appState.FDC_CS}, SEND POLAR OR GRID THIS EXERCISE, OVER`);
      coach('Shift from a known point is the next build. Use POLAR or GRID for now.');
      return;
    }
    if (meth && meth.index < wo.index) addError('Warning order out of sequence: mission type comes before method of location');
    m.type = wo[1] === 'ADJUST FIRE' ? 'ADJUST' : 'FFE';
    m.method = meth ? meth[1] : 'GRID';                 // no method stated = grid mission
    m.methodImplied = !meth;
    if (!meth && / (DIRECTION|DISTANCE) /.test(s)) coach('No method was given, so this is a GRID mission. Say POLAR for a polar mission.');
    if (m.method === 'GRID') coach('Grid mission: open the Map (M), plot your OP from the HUD grid, plot the target from it, then read off the target grid.');
    consumed.push(wo[1]); if (meth) consumed.push(m.method);
    m.stage = 1;
    rest = s.slice(Math.max(wo.index + wo[0].length, meth ? meth.index + meth[0].length : 0) - 1);
  }
  if (m.stage === 1 && m.method === 'GRID') {
    const g = rest.match(GRID_RE) || rest.match(/^ (?:11S )?(?:NU )?(\d{5,10}) /);
    if (!g) {
      if (consumed.length) return readback(consumed, over);
      if (m.methodImplied && / DIRECTION \d+ /.test(rest)) {
        addError('Polar data sent on a grid mission (no method in the warning order means GRID)');
        return sayAgain('GRID', `Your warning order had no method, so ${appState.FDC_CS} is running a GRID mission. Send the target grid, or end the mission and call again with POLAR.`);
      }
      return sayAgain('GRID', `Send the target grid: GRID ${GZD} ${SQ} #### ####, OVER (at least 6 digits, easting then northing).`);
    }
    if (![6, 8, 10].includes(g[1].length)) return sayAgain('GRID', 'A grid is 6 or 8 digits: easting, then northing.');
    m.grid = g[1];
    consumed.push(`GRID ${fmtGrid(m.grid)}`);
    m.stage = 2;
    rest = rest.slice(g.index + g[0].length - 1);
  }
  if (m.stage === 1) {
    const dir = rest.match(/ DIRECTION (\d+) /), dist = rest.match(/ DISTANCE (\d+) /);
    if (!dir && !dist) {
      if (consumed.length) return readback(consumed, over);
      return sayAgain('TARGET LOCATION', 'Send: DIRECTION ####, DISTANCE ####, OVER');
    }
    if (!dir || !dist) return sayAgain('TARGET LOCATION', 'Polar needs both: DIRECTION in mils, then DISTANCE in meters.');
    const d = +dir[1], r = +dist[1];
    if (d > 6399) return sayAgain('DIRECTION', 'Direction runs 0000 to 6399 mils.');
    if (r < 50 || r > 10000) return sayAgain('DISTANCE', 'Distance is in meters from your position.');
    if (dist.index < dir.index) addError('Distance sent before direction');
    const vs = rest.match(/ (UP|DOWN) (\d+) /);
    m.dir = d; m.dist = r; m.vshift = vs ? (vs[1] === 'UP' ? 1 : -1) * +vs[2] : 0;
    checkVShift(m, vs);
    if (d % 10) addError('Express OT direction to the nearest 10 mils');
    if (r % 100) addError('Express OT distance to the nearest 100 m');
    consumed.push(`DIRECTION ${pad4(d)}`, `DISTANCE ${r}`); if (vs) consumed.push(`${vs[1]} ${vs[2]}`);
    m.stage = 2;
    rest = rest.slice(Math.max(dir.index + dir[0].length, dist.index + dist[0].length, vs ? vs.index + vs[0].length : 0) - 1);
  }
  if (m.stage === 2) {
    let body = rest.replace(/\b(OVER|OUT)\b/g, ' ');
    const otd = m.method === 'GRID' ? body.match(/ DIRECTION (\d+) /) : null;
    if (otd) {
      if (+otd[1] > 6399) return sayAgain('DIRECTION', 'Direction runs 0000 to 6399 mils.');
      m.dir = +otd[1]; body = body.replace(otd[0], ' ');
      if (m.dir % 10) addError('Express OT direction to the nearest 10 mils');
      coach('On a grid mission the OT direction normally goes with the MTO readback or the first correction, not in the call.');
      consumed.push(`DIRECTION ${pad4(m.dir)}`);
    }
    const dc = / DANGER CLOSE /.test(body), amc = / AT MY COMMAND /.test(body);
    const rqSplash = / SPLASH /.test(body), rqTof = / (TIME OF FLIGHT|TOF) /.test(body);
    const fz = body.match(/ (VT|PROXIMITY|DELAY|QUICK) /), alt = body.match(/ (SMOKE|ILLUM|ILLUMINATION|WP|WHITE PHOSPHORUS) /);
    // Target size and shape. Taken from any transmission of the call (with the location, or with the description),
    // tolerant of LEN/ATT/WID/RAD, "400M", METERS/MILS and "400 X 250"; read back as soon as it is heard so the
    // observer can see the FDC has it.
    body = body.replace(/ (\d+) ?(?:M|METERS?|MTRS?) /g, ' $1 ').replace(/ (\d+) MILS? /g, ' $1 ')
      .replace(/ LEN /g, ' LENGTH ').replace(/ ATT /g, ' ATTITUDE ').replace(/ WID /g, ' WIDTH ').replace(/ RAD /g, ' RADIUS ').replace(/ (\d+) ?X ?(\d+) /g, ' $1 BY $2 ');
    const byM = body.match(/ (\d+) BY (\d+) /); if (byM) body = body.replace(byM[0], ' ');
    const lenM = body.match(/ LENGTH (\d+) /), attM = body.match(/ ATTITUDE (\d+) /), widM = body.match(/ WIDTH (\d+) /), radM = body.match(/ RADIUS (\d+) /);
    for (const x of [lenM, attM, widM, radM]) if (x) body = body.replace(x[0], ' ');
    const shp = m.shapeIn = m.shapeIn || {}, shapeTok = [];
    if (byM) { shp.len = +byM[1]; shp.wid = +byM[2]; shapeTok.push(`${byM[1]} BY ${byM[2]}`); }
    if (lenM) { shp.len = +lenM[1]; shapeTok.push(`LENGTH ${lenM[1]}`); }
    if (widM) { shp.wid = +widM[1]; shapeTok.push(`WIDTH ${widM[1]}`); }
    if (attM) { shp.att = +attM[1]; shapeTok.push(`ATTITUDE ${pad4(+attM[1])}`); }
    if (radM) { shp.rad = +radM[1]; shapeTok.push(`RADIUS ${radM[1]}`); }
    const desc = body.replace(/\b(DANGER CLOSE|AT MY COMMAND|WHEN READY|HE|FUZE|VT|PROXIMITY|DELAY|QUICK|SMOKE|ILLUMINATION|ILLUM|WHITE PHOSPHORUS|WP|REQUEST|SPLASH|TIME OF FLIGHT|TOF|OVER|OUT)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!desc) {
      consumed.push(...shapeTok);
      if (consumed.length) return readback(consumed, over);
      return sayAgain('TARGET DESCRIPTION', 'Describe the target: what, how many, what it is doing. Example: TANK IN THE OPEN, OVER');
    }
    const iDesc = body.indexOf(' ' + desc.split(' ')[0] + ' ');
    if ((dc && body.indexOf(' DANGER CLOSE ') < iDesc) || (amc && body.indexOf(' AT MY COMMAND ') < iDesc)) addError('Method of engagement or control sent before target description');
    m.idOK = appState.target.area ? / (VEHICLES?|TRUCKS?|URALS?|BTRS?|BMPS?|APCS?|IFVS?|ASSEMBLY|LOGISTICS|SUPPLY|CONVOY|ARMOR|ARMORED|LAAGER) /.test(' ' + desc + ' ') : TYPES[appState.target.type].ids.test(' ' + desc + ' ');
    if (!m.idOK) coach('Name the target type in the description. Check it against the size card.');
    m.desc = desc; m.dangerClose = dc; m.control = amc ? 'AMC' : 'WR'; m.splash = rqSplash || !!AGENCIES[appState.agencyKey].highAngle; m.reqTof = rqTof;   // high-angle fire: splash automatic (3-23)
    if (fz) m.fuze = fz[1] === 'PROXIMITY' ? 'VT' : fz[1];
    consumed.push(desc, ...shapeTok); if (dc) consumed.push('DANGER CLOSE'); if (fz) consumed.push(m.fuze); if (amc) consumed.push('AT MY COMMAND'); if (rqSplash) consumed.push('REQUEST SPLASH'); if (rqTof) consumed.push('REQUEST TIME OF FLIGHT');
    if (alt) coach(`This build fires HE only, so ${alt[1]} is replaced with HE.`);
    checkShape(m, m.shapeIn, []);
    m.stage = 3;
    readback(consumed, over);
    m.phase = 'process';
    later(processMission, 2.5);
  }
}
// Linear target size and shape (3104a(3)): LENGTH and ATTITUDE go in the target description. When both are sent
// the FDC fires a linear sheaf along them. Graded against the true line: length within 25%, attitude within 150 mils.
function checkShape(m, { len, wid, att, rad }, consumed) {
  const attOK = a => { if (a >= MIL / 2) addError('Attitude is always less than 3200 mils (the long axis, measured from grid north)'); if (a % 100) addError('Send attitude to the nearest 100 mils'); };
  if (rad != null) { m.area = { shape: 'circle', r: rad }; consumed.push(`RADIUS ${rad}`); }
  else if (len != null && wid != null) {
    if (att == null) addError('A rectangular target needs LENGTH, WIDTH and ATTITUDE');
    else { attOK(att); m.area = { shape: 'rect', len, wid, att: att % (MIL / 2) }; }
    consumed.push(`${len} BY ${wid}`); if (att != null) consumed.push(`ATTITUDE ${pad4(att)}`);
  } else checkLinear(m, len, att, consumed);
  const A = appState.target.area;
  if (appState.target.linear && m.area) addError('This is a linear target: send LENGTH and ATTITUDE, not an area');
  if (!A) return;
  const want = A.shape === 'rect' ? 'LENGTH BY WIDTH and ATTITUDE (e.g. 400 BY 250, ATTITUDE 2800)' : 'RADIUS (e.g. RADIUS 200)';
  if (!m.area) { addError(`Area target: send its size in the target description, ${want}`); return; }
  if (m.area.shape !== A.shape) { addError(`This area is ${A.shape === 'rect' ? 'rectangular' : 'circular'}: send ${want}`); return; }
  if (A.shape === 'circle') { if (Math.abs(m.area.r - A.r) > 0.3 * A.r) addError(`Radius ${fmtN(m.area.r)} m is more than 30% off the area's true radius`); m.areaErr = { r: m.area.r - A.r }; return; }
  const dA = Math.abs(m.area.att - A.att), aErr = Math.min(dA, MIL / 2 - dA);
  m.areaErr = { len: m.area.len - A.L, wid: m.area.wid - A.W, att: aErr };
  if (Math.abs(m.area.len - A.L) > 0.25 * A.L) addError(`Length ${fmtN(m.area.len)} m is more than 25% off the area's true length`);
  if (Math.abs(m.area.wid - A.W) > 0.3 * A.W) addError(`Width ${fmtN(m.area.wid)} m is more than 30% off the area's true width`);
  if (aErr > 150) addError(`Attitude ${pad4(m.area.att)} is more than 150 mils off the area's long axis`);
}
function checkLinear(m, len, att, consumed) {
  if (len != null && att != null) {
    if (att >= MIL / 2) addError('Attitude is always less than 3200 mils (the long axis, measured from grid north)');
    if (att % 100) addError('Send attitude to the nearest 100 mils');
    m.lin = { len, att: att % (MIL / 2) };
    consumed.push(`LENGTH ${len}`, `ATTITUDE ${pad4(att)}`);
  } else if (len != null || att != null) {
    addError('A linear target needs both LENGTH and ATTITUDE');
    if (len != null) consumed.push(`LENGTH ${len}`); if (att != null) consumed.push(`ATTITUDE ${pad4(att)}`);
  }
  const L = appState.target.linear;
  if (!L) return;
  if (!m.lin) { addError(`Linear target: send LENGTH and ATTITUDE in the target description (this line is longer than 200 m)`); return; }
  const dA = Math.abs(m.lin.att - L.att), aErr = Math.min(dA, MIL / 2 - dA);
  m.linErr = { len: m.lin.len - L.L, att: aErr };
  if (Math.abs(m.lin.len - L.L) > 0.25 * L.L) addError(`Length ${fmtN(m.lin.len)} m is more than 25% off the line's true length`);
  if (aErr > 150) addError(`Attitude ${pad4(m.lin.att)} is more than 150 mils off the line's long axis`);
}
// Vertical shift (MCWP 2-37): send UP/DOWN to the nearest 5 m when the target is 35 m or more above or below the OP.

export { handle, magToGrid };
