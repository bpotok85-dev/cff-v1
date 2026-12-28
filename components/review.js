import { appState } from '../js/session.js';
import { AGENCIES, GM, MIL, TYPES, fmtAz, fmtGrid, gradeOf, otOffsets, xyToGrid, xyToPolar } from '../js/core.js';
import { orientInfo } from '../js/models.js';
import { $ } from '../js/state.js';
import { newTarget } from '../js/targets.js';
import { LIN_COVER } from '../levels/linear.js';
import { AREA_NEED } from '../levels/area.js';
import { fmtN } from '../js/stats.js';
import { pad4 } from '../js/parser.js';
import { tempo } from '../js/mission.js';

/* ================= After action review ================= */
function renderAAR(fired) {
  const m = appState.mission, card = $('aarCard'), el = $('aar');
  card.hidden = false;
  if (appState.course?.n === 3 && m.failedCorrection) {
    el.innerHTML = '<div class="result"><h3>Expected Correction</h3><strong></strong><p>Your completed stages are saved.</p></div>';
    if (m.limitExceeded) {
      el.querySelector('h3').textContent = 'Adjustment Limit Reached';
      el.querySelector('strong').remove();
    } else el.querySelector('strong').textContent = m.lastIdeal || 'No correction';
    const count = document.createElement('p');
    count.textContent = 'Adjustments Made · ' + m.corrections.length + (m.adjustmentLimit ? ' / 1 allowed' : '');
    el.firstElementChild.prepend(count);
    return;
  }
  if (!m.called) {
    el.innerHTML = `<div class="big">Mission ended before rounds were fired.</div><button type="button" class="primary" id="aarNext">Next Target</button>`;
    $('aarNext').addEventListener('click', newTarget); return;
  }
  const T = appState.target;
  const rngErr = m.method === 'POLAR' ? Math.abs(m.dist - T.R) / T.R : null, grade = rngErr != null ? gradeOf(rngErr, T.R) : null;
  const dirErr = m.dir != null ? Math.round(((m.dir - T.az + MIL * 1.5) % MIL) - MIL / 2) : null;
  const sgn = v => (v >= 0 ? '+' : '') + v;
  const topRows = m.method === 'GRID'
    ? `<tr><td>Called grid</td><td class="n">${fmtGrid(m.grid)}</td></tr>
       <tr><td>True grid</td><td class="n">${xyToGrid(T.x, T.y)}</td></tr>
       <tr><td>OT direction (grid)</td><td class="n">${dirErr != null ? `${pad4(m.dir)} vs ${fmtAz(T.az)} · ${sgn(dirErr)} mils` : '<span class="bad">not sent</span>'}</td></tr>`
    : `<tr><td>Range estimate</td><td class="n">${fmtN(m.dist)} vs ${fmtN(Math.round(T.R))} m · <span class="${grade === 'GO' ? 'ok' : grade === 'MARGINAL' ? 'warn' : 'bad'}">${(100 * rngErr).toFixed(1)}% ${grade}</span></td></tr>
       <tr><td>Direction (grid)</td><td class="n">${pad4(m.dir)} vs ${fmtAz(T.az)} · ${sgn(dirErr)} mils</td></tr>
       ${m.vshiftTrue != null && !m.pre && !m.dev ? `<tr><td>Vertical shift</td><td class="n">${m.vshift ? `${m.vshift < 0 ? 'DOWN' : 'UP'} ${Math.abs(m.vshift)}` : 'none'} vs ${m.vshiftTrue < 0 ? 'down' : 'up'} ${fmtN(Math.abs(Math.round(m.vshiftTrue)))} m</td></tr>` : ''}`;
  const locErr = Math.hypot(m.called.x - T.x, m.called.y - T.y);
  const adj = m.rounds.filter(r => r.kind === 'adj'), ffeR = m.rounds.filter(r => r.kind === 'ffe');
  const tShot = m.tFirstShot ? (m.tFirstShot - appState.targetStart) / 1000 : null, tTot = (m.tEnd - appState.targetStart) / 1000;
  const eff = T.state, effCls = eff === 'INTACT' ? 'nogo' : eff === 'SUPPRESSED' ? 'marg' : 'go';
  const adjustmentOnly = appState.course?.n === 3;
  const effLabel = eff === 'INTACT' ? 'NO EFFECT' : eff;
  const BDA_OK = { INTACT: /NO EFFECT|MISSED|NEGATIVE/, SUPPRESSED: /SUPPRESSED/, DESTROYED: /DESTROYED/, NEUTRALIZED: /NEUTRALI|CASUALT/ };
  const bdaOK = !!(m.bda && BDA_OK[eff].test(m.bda));
  const plotRows = m.method === 'GRID'
    ? `<tr><td>My OP plot error</td><td class="n">${appState.opPlot ? fmtN(Math.hypot(appState.opPlot.x, appState.opPlot.y)) + ' m' : '<span class="bad">not plotted</span>'}</td></tr>
       <tr><td>Target plot error</td><td class="n">${appState.tgtPlot ? fmtN(Math.hypot(appState.tgtPlot.x - T.x, appState.tgtPlot.y - T.y)) + ' m' : '—'}</td></tr>` : '';
  // coaching on adjustment
  const notes = [];
  let seenOver = false, seenShort = false, prevMag = null, bracketed = false, firstRange = true;
  const bracket = T.R <= 1000 ? 100 : T.R <= 2000 ? 200 : 400;
  m.corrections.forEach((c, i) => {
    if (!c.spot) return;
    const sp = c.spot, rn = c.after;
    if (Math.abs(sp.rng) > 25) { if (sp.rng > 0) seenOver = true; else seenShort = true; }
    if (sp.rng > 25 && c.rg > 0) notes.push(`Round ${rn} was ${fmtN(sp.rng)} m over, but you sent ADD.`);
    if (sp.rng < -25 && c.rg < 0) notes.push(`Round ${rn} was ${fmtN(-sp.rng)} m short, but you sent DROP.`);
    const ideal = -Math.round(sp.lat / 10) * 10;
    if (Math.abs(c.lat - ideal) > 30) notes.push(`Round ${rn} landed ${fmtN(Math.abs(sp.lat))} m ${sp.lat > 0 ? 'right' : 'left'}; your deviation correction was ${c.lat === 0 ? 'none' : (c.lat > 0 ? 'RIGHT ' : 'LEFT ') + Math.abs(c.lat)}.`);
    if (bracketed && prevMag && c.rg && Math.abs(Math.abs(c.rg) - prevMag / 2) > 1 && !c.ffe) notes.push(`After round ${rn}, split the bracket: range change should be ${prevMag / 2} m, you sent ${Math.abs(c.rg)}.`);
    if (firstRange && c.rg && Math.abs(sp.rng) > 50 && !c.ffe) {
      if (Math.abs(c.rg) !== bracket) notes.push(`At about ${fmtN(Math.round(T.R / 100) * 100)} m, the initial bracket is ±${bracket} m; your first range correction was ${Math.abs(c.rg)}.`);
      firstRange = false;
    }
    if (seenOver && seenShort) bracketed = true;
    if (c.rg) prevMag = Math.abs(c.rg);
    if (c.ffe && (Math.abs(sp.rng + c.rg) > 50 || Math.abs(sp.lat + c.lat) > 50)) notes.push(`Fire for effect was called with the adjusted point still about ${fmtN(Math.hypot(sp.rng + c.rg, sp.lat + c.lat))} m from the target.`);
  });
  if (dirErr != null && Math.abs(dirErr + GM) < 60 && Math.abs(dirErr) > 120) notes.unshift(`Your ${m.method === 'GRID' ? 'OT ' : ''}direction was about ${GM} mils left of grid, so it looks like you sent the magnetic reading. Directions to ${appState.FDC_CS} are grid: at a GM angle of −${GM}, magnetic to grid is add ${GM}.`);
  if (!m.dev && m.method === 'POLAR' && appState.posrep && appState.posrep.err > 100) notes.unshift(`Your reported location was ${fmtN(appState.posrep.err)} m off. ${appState.FDC_CS} computes polar data from it, so the first round was displaced by about that much.`);
  if (T.linear && m.lin) {
    // How the sheaf looked from the OP: its mil width against the trench's, and why when it was narrow.
    const azOf = (x, y) => (Math.atan2(x, y) * MIL / (2 * Math.PI) + MIL) % MIL;   // as seen from the OP
    const span = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length - 1] - s[0]; };
    const ffeAz = m.rounds.filter(r => r.kind === 'ffe').map(r => azOf(r.x, r.y)), tAz = T.trench.pts.map(q => azOf(q[0], q[1]));
    const otd = m.dir != null ? m.dir : xyToPolar(T.x, T.y).az, d = Math.abs(((m.lin.att - otd) % (MIL / 2) + MIL / 2) % (MIL / 2)), off = Math.min(d, MIL / 2 - d);
    if (ffeAz.length && span(ffeAz) < 0.6 * span(tAz)) notes.unshift(`From your OP the fire for effect spread about ${Math.round(span(ffeAz))} mils against the trench's ${Math.round(span(tAz))}. ${off < 600
      ? `Your attitude ${pad4(m.lin.att)} lies within ${Math.round(off)} mils of your OT direction (${pad4(Math.round(otd))}), so the FDC laid the sheaf in depth, along your line of sight, instead of along the trench (true attitude ${pad4(Math.round(T.linear.att / 100) * 100)}). Attitude is the trench's own axis from grid north: for a line running across your view it is about your OT direction ± 1600.`
      : `Check the attitude: the trench's long axis is ${pad4(Math.round(T.linear.att / 100) * 100)} grid; you sent ${pad4(m.lin.att)}.`}`);
  }
  if (T.area && m.area && m.area.shape !== T.area.shape) notes.unshift(T.area.shape === 'rect' ? 'The vehicles were laid out in rows or along a road: a rectangle with a long axis. Send LENGTH BY WIDTH and ATTITUDE; mark the 4 corners on the map to measure it.' : 'The vehicles were gathered round a point or in a ring: a circle. Send RADIUS; mark across it on the map and halve it.');
  if (m.sheaf && T.area && T.state === 'INTACT') notes.unshift(`Fire for effect centered ${m.sheaf.where} of the area's center; ${T.group.filter(e => e.state !== 'INTACT').length} of ${T.group.length} vehicles had a burst inside the ${appState.M81.ecr} m ECR. The FDC spreads the sheaf over the size you send from the adjusted point: check the size and shape, refine to the nearest 10 m and REPEAT.`);
  else if (m.sheaf && T.linear && T.state === 'INTACT') notes.unshift(`Fire for effect centered ${m.sheaf.where} of the line's center; ${Math.round(100 * T.linear.cover)}% of the line had a burst inside the ${appState.M81.ecr} m ECR (${Math.round(100 * LIN_COVER)}% needed). The linear sheaf is laid along your length and attitude from the adjusted point, so a range or deviation error moves the whole sheaf off the line: refine to the nearest 10 m with REPEAT.`);
  else if (m.sheaf && T.state === 'INTACT') notes.unshift(`Fire for effect centered ${m.sheaf.where}, with ${m.sheaf.inside} of ${m.sheaf.n} rounds inside the ${appState.M81.ecr} m ECR. Seen from the OP, a sheaf that far over or short still looks like it is on the target.`);
  if (m.angleT >= 500) notes.push(`Angle T was ${m.angleT} mils. Range dispersion along the gun-target line shows up partly as deviation on your OT line, so don't chase small deviations.`);
  if (m.method === 'GRID') {
    if (appState.opPlot && Math.hypot(appState.opPlot.x, appState.opPlot.y) > 150) notes.unshift(`Your OP plot was ${fmtN(Math.hypot(appState.opPlot.x, appState.opPlot.y))} m off. Every grid you derive from it carries that error.`);
    if (appState.tgtPlot && m.called && Math.hypot(m.called.x - appState.tgtPlot.x, m.called.y - appState.tgtPlot.y) > 30) notes.unshift(`Your called grid is ${fmtN(Math.hypot(m.called.x - appState.tgtPlot.x, m.called.y - appState.tgtPlot.y))} m from your own target plot. Recheck how you read the grid off the map.`);
  }
  if (m.pre && m.corrections.length > 3) {
    const rows = m.corrections.filter(c => c.ideal).map(c => {
      const sent = [c.lat ? `${c.lat > 0 ? 'RIGHT' : 'LEFT'} ${Math.abs(c.lat)}` : '', c.rg ? `${c.rg > 0 ? 'ADD' : 'DROP'} ${Math.abs(c.rg)}` : ''].filter(Boolean).join(', ') || 'no change';
      return `round ${c.after}: you sent ${sent}; by successive bracketing, ${c.ideal}`;
    });
    notes.unshift(`That took ${m.corrections.length} corrections. Successive bracketing (MCWP 3-53) would have called: ${rows.join(' · ')}.`);
  }
  if (m.pre && m.ffeVerdict) notes.unshift(m.ffeVerdict);     // Level 3: the verdict on the learner's own call comes first
  if (m.pre && m.overMsg) notes.unshift(m.overMsg);
  if (!notes.length && adj.length) notes.push('Adjustment sequence was sound.');
  const rows = m.corrections.filter(c => c.spot).map(c => {
    const sp = c.spot, lt = `${fmtN(Math.abs(sp.lat))} ${sp.lat >= 0 ? 'R' : 'L'}`, rg = `${fmtN(Math.abs(sp.rng))} ${sp.rng >= 0 ? 'OVER' : 'SHORT'}`;
    const corr = [c.lat ? `${c.lat > 0 ? 'R' : 'L'} ${Math.abs(c.lat)}` : '', c.rg ? `${c.rg > 0 ? 'ADD' : 'DROP'} ${Math.abs(c.rg)}` : '', c.ffe ? 'FFE' : '', c.rep ? 'RPT' : ''].filter(Boolean).join(' · ');
    return `<tr><td>${c.after}</td><td>${lt} · ${rg}</td><td>${corr}</td></tr>`;
  }).join('');
  const li = (st, txt) => `<li><span class="${st}">${st === 'ok' ? '✓' : st === 'warn' ? '!' : '✗'}</span><span>${txt}</span></li>`;
  el.innerHTML = `
    <div class="result">
      <div class="verdict">${adjustmentOnly ? '' : `<span class="chip ${effCls}">${effLabel}</span>`}
        <div class="big">${m.method === 'GRID' ? 'Grid' : 'Polar'} mission · ${(m.tgtNo || 'no target number')} · ${T.area ? `${({ road: 'assembly area along a road', rows: 'attack position', coil: 'laager (coil)', junction: 'resupply point' })[T.area.scn]}: ${T.area.shape === 'rect' ? 'rectangular' : 'circular'} target, ${T.group.length} vehicles` : T.linear ? `trench line, ${fmtN(Math.round(T.linear.L))} m, ${T.trench.mgs.length} MG positions` : T.group ? `3 × ${TYPES[T.type].name}, herringbone` : T.trench ? `infantry squad, trench line, 2 MG positions` : `${TYPES[T.type].name} · ${orientInfo(T).label}`}<br>${adj.length} adjusting rd${adjustmentOnly ? '' : ` · ${ffeR.length} FFE rds`}${T.group && !T.area ? `<br>Vehicles (rear to front): ${T.group.map(e => e.state === 'INTACT' ? 'no effect' : e.state.toLowerCase()).join(' · ')}. The convoy counts as ${effLabel.toLowerCase()} when at least 2 of 3 are.` : ''}</div></div>
      ${plotSVG(m)}
      <table class="mtable"><tbody>
        ${adjustmentOnly ? `<tr><td>${m.adjDone && m.ffeVerdict ? 'Adjustments Before FFE' : 'Adjustments Made'}</td><td class="n">${m.corrections.length}${m.adjustmentLimit === 1 ? ' / 1 allowed' : ''}</td></tr>` : ''}
        ${adjustmentOnly ? '' : `<tr><td>Target ID</td><td class="n"><span class="${m.idOK ? 'ok' : 'bad'}">${m.idOK ? 'correct' : 'described as ' + (m.desc || '—')}</span> · ${T.area ? 'vehicles' : T.linear ? 'dug-in infantry' : TYPES[T.type].name}</td></tr>`}
        ${topRows}
        ${plotRows}
        ${m.dev || m.pre || (appState.posrep && appState.posrep.preset) ? '' : `<tr><td>Reported location</td><td class="n">${appState.posrep ? `${fmtGrid(appState.posrep.grid)} · <span class="${appState.posrep.err <= 100 ? 'ok' : 'bad'}">${fmtN(appState.posrep.err)} m off</span>` : '—'}</td></tr>`}
        ${T.area ? `<tr><td>Size sent</td><td class="n">${!m.area ? '<span class="bad">not sent</span>' : m.area.shape === 'rect' ? `${fmtN(m.area.len)} × ${fmtN(m.area.wid)} m, att ${pad4(m.area.att)}` : `radius ${fmtN(m.area.r)} m`} vs ${T.area.shape === 'rect' ? `${fmtN(Math.round(T.area.L))} × ${fmtN(Math.round(T.area.W))} m, att ${pad4(Math.round(T.area.att))}` : `radius ${fmtN(Math.round(T.area.r))} m`}</td></tr>
        <tr><td>Vehicles suppressed</td><td class="n"><span class="${T.area.cover >= AREA_NEED ? 'ok' : 'bad'}">${T.group.filter(e => e.state !== 'INTACT').length} of ${T.group.length}</span> · half needed</td></tr>` : ''}
        ${T.linear ? `<tr><td>Length / attitude</td><td class="n">${m.lin ? `${fmtN(m.lin.len)} m, ${pad4(m.lin.att)}` : '<span class="bad">not sent</span>'} vs ${fmtN(Math.round(T.linear.L))} m, ${pad4(Math.round(T.linear.att))}</td></tr>
        <tr><td>Line suppressed</td><td class="n"><span class="${T.linear.cover >= LIN_COVER ? 'ok' : 'bad'}">${Math.round(100 * T.linear.cover)}%</span> of the length · ${Math.round(100 * LIN_COVER)}% needed<br><span class="dim">a 20 m stretch counts when the fire for effect gives a 90% chance its troops took cover: ${AGENCIES[appState.agencyKey].label} bursts suppress almost surely inside about ${appState.M81.supp[0]} m, half the time at ${appState.M81.supp[1]} m</span></td></tr>` : ''}
        ${m.angleT >= 500 ? `<tr><td>Angle T</td><td class="n">${m.angleT} mils</td></tr>` : ''}
        <tr><td>Initial location error</td><td class="n">${fmtN(locErr)} m</td></tr>
        <tr><td>Time to first SHOT</td><td class="n">${tShot !== null ? fmtN(tShot) + ' s' : '—'}</td></tr>
        <tr><td>Total mission time</td><td class="n">${fmtN(tTot)} s${tempo() > 1 ? ` (${tempo()}×)` : ''}</td></tr>
        ${adjustmentOnly ? '' : `<tr><td>BDA reported</td><td class="n"><span class="${bdaOK ? 'ok' : 'bad'}">${m.bda || 'none'}</span></td></tr>`}
      </tbody></table>
      ${rows ? `<table class="mtable"><thead><tr><th>Rd</th><th>Actual Burst</th><th>Your Correction</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      ${notes.length ? `<ul class="notes">${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
      <ul class="checks">${m.errors.length ? m.errors.map(e => li('bad', e)).join('') : li('ok', 'No procedural errors.')}</ul>
      ${fired && !adjustmentOnly ? `<div class="big">${appState.agencyKey === 'sc' ? { armor: '155 mm HE can damage a tank with a close burst; fire for effect around it suppresses the crew.', light: 'Light armor: 155 mm HE within about 15 m damages or destroys it.', soft: 'Trucks are soft targets. 155 mm rounds within about 25 m usually disable them.', inf: 'Troops in the open take heavy casualties from a 155 mm battery. VT adds overhead bursts.' }[TYPES[T.type].kind] : { armor: '81 mm HE rarely kills a tank. Close fire for effect suppresses it; a near-direct hit can damage tracks and optics.', light: 'Light armor: an 81 mm round within a few meters damages or destroys it, and close fire suppresses the crew.', soft: 'Trucks are soft targets. Rounds within about 15 m usually disable them.', inf: 'Troops in the open are a good 81 mm target. VT fuze bursts overhead for more effect.' }[TYPES[T.type].kind]}</div>` : ''}
      <button type="button" class="primary" id="aarNext">Next Target</button>
    </div>`;
  $('aarNext').addEventListener('click', newTarget);
  if (!adjustmentOnly && window.matchMedia('(max-width:980px)').matches) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function plotSVG(m) {
  const T = appState.target, dir = m.dir != null ? m.dir : appState.target.az;
  const pts = [{ ...otOffsets(m.called, T, dir), k: 'called' }, ...m.rounds.map(r => ({ ...otOffsets(r, T, dir), k: r.kind, n: r.n }))];
  const ext = Math.max(100, ...pts.map(p => Math.max(Math.abs(p.lat), Math.abs(p.rng)))) * 1.15;
  const S = 300, c = S / 2, k = (S / 2 - 18) / ext, X = v => c + v * k, Y = v => c - v * k;
  const ring = r => r * k < S / 2 ? `<circle cx="${c}" cy="${c}" r="${r * k}" fill="none" stroke="#394030" stroke-dasharray="3 4"/><text x="${c + r * k * 0.71 + 3}" y="${c - r * k * 0.71 - 3}" fill="#a8a28b" font-size="9" font-family="JetBrains Mono, monospace">${r} m</text>` : '';
  let adjN = 0;
  const marks = pts.map(p => {
    if (p.k === 'called') return `<g stroke="#a8a28b" stroke-width="1.5"><line x1="${X(p.lat) - 5}" y1="${Y(p.rng) - 5}" x2="${X(p.lat) + 5}" y2="${Y(p.rng) + 5}"/><line x1="${X(p.lat) - 5}" y1="${Y(p.rng) + 5}" x2="${X(p.lat) + 5}" y2="${Y(p.rng) - 5}"/></g>`;
    if (p.k === 'adj') { adjN++; return `<circle cx="${X(p.lat)}" cy="${Y(p.rng)}" r="8" fill="#242a1c" stroke="#ebe5d1"/><text x="${X(p.lat)}" y="${Y(p.rng) + 3.5}" text-anchor="middle" fill="#ebe5d1" font-size="10" font-family="JetBrains Mono, monospace">${adjN}</text>`; }
    return `<circle cx="${X(p.lat)}" cy="${Y(p.rng)}" r="3" fill="#e56b5d"/>`;
  }).join('');
  return `<div class="plotwrap"><svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="Round impacts relative to the target, looking down the observer-target line">
    <line x1="${c}" y1="8" x2="${c}" y2="${S - 8}" stroke="#394030"/><line x1="8" y1="${c}" x2="${S - 8}" y2="${c}" stroke="#394030"/>
    ${ring(50)}${ring(100)}${ring(200)}${ring(400)}
    <text x="${S - 10}" y="${c - 5}" text-anchor="end" fill="#a8a28b" font-size="9" font-family="JetBrains Mono, monospace">RIGHT</text>
    <text x="${c + 5}" y="16" fill="#a8a28b" font-size="9" font-family="JetBrains Mono, monospace">OVER ↑ (away from OP)</text>
    ${marks}
    <rect x="${c - 5}" y="${c - 4}" width="10" height="8" fill="#e2a83c"/>
  </svg></div>
  <div class="formula">■ target · × your called point · ① adjusting rounds · • fire for effect</div>`;
}

export { plotSVG, renderAAR };
