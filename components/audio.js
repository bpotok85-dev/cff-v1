import { appState } from '../js/session.js';
import { clamp } from '../js/core.js';
import { ui } from '../js/state.js';

function ensureAudio() {
  try { if (!appState.actx) appState.actx = new (window.AudioContext || window.webkitAudioContext)(); if (appState.actx.state === 'suspended') appState.actx.resume(); } catch (_) { appState.actx = null; }
}
function crump(dist, big = 1) {
  if (!appState.actx || ui.mute.checked) return;
  const dur = 1.4, sr = appState.actx.sampleRate, buf = appState.actx.createBuffer(1, Math.floor(sr * dur), sr), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * (t < 0.05 ? 2 : 4.5)); }
  const src = appState.actx.createBufferSource(); src.buffer = buf;
  const lp = appState.actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(900 - dist * 0.15, 220, 900);
  const g = appState.actx.createGain(); g.gain.value = clamp(1.2 * big * 1200 / (dist + 1200), 0.08, 1); lp.frequency.value /= big;
  src.connect(lp); lp.connect(g); g.connect(appState.actx.destination); src.start();
}

export { crump, ensureAudio };
