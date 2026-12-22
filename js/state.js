import { appState } from './session.js';
import { FOV_MILS, MAG, SECTOR } from './core.js';

/* ================= State ================= */
const $ = id => document.getElementById(id);
const canvas = $('scene'), ctx = canvas.getContext('2d');
const staticCv = document.createElement('canvas'), sctx = staticCv.getContext('2d');
appState.cssW = 900; appState.cssH = 560; appState.dpr = 1; appState.staticKey = '';
const view = { az: SECTOR, el: -70, bino: false, map: false, zoom: 'true' };
const mapView = { cx: 2100, cy: 0, mpp: 10, fitted: false };
const TRUE_OP = () => ({ x: 0, y: 0 });
appState.mapHover = null; appState.mapRaster = null; appState.opPlot = TRUE_OP(); appState.tgtPlot = null; appState.backAz = []; appState.mapTool = 'tgt'; appState.ends = [null, null, null, null]; appState.endNext = 0;
appState.target = null; appState.targetStart = 0; appState.frame = 0; appState.mode = 'cff'; appState.bursts = [];
const ui = {
  band: $('band'), level: $('level'), compass: $('compass'), tempo: $('tempo'), mute: $('mute'),
  vEye: $('vEye'), vBino: $('vBino'), report: $('report'), form: $('estForm'), dim: $('dim'), mils: $('mils'),
  rng: $('rng'), result: $('result'), stats: $('stats'), log: $('log'), tx: $('tx'), status: $('status'),
  vMap: $('vMap'), inputMode: $('inputMode'), chips: $('chips'), preview: $('preview'), dtype: $('dtype'), sizeTog: $('sizeTog'),
};
const level = () => appState.free ? ui.level.value : 'basic';
// True eye scale: through 7x binoculars one mil subtends ~7 mrad at the eye, which is ~16 CSS px
// on a 96-dpi screen viewed from about 60 cm. The screen therefore shows the center of the field.
const PX_PER_MIL_BINO = 16;
// Full field fits the whole 7° (124-mil) binocular circle on screen; same angles, smaller picture.
const sFull = () => Math.min(appState.cssW, appState.cssH) * 0.94 / FOV_MILS;
const sBino = () => view.zoom === 'full' ? sFull() : PX_PER_MIL_BINO;
const scale = () => view.bino ? sBino() : PX_PER_MIL_BINO / MAG;

export { $, PX_PER_MIL_BINO, TRUE_OP, canvas, ctx, level, mapView, sFull, scale, sctx, staticCv, ui, view };
