import '../components/lesson.js';
// Load shared state and UI event bindings before starting the page.
import { appState } from './session.js';
import './core.js';
import './terrain.js';
import './models.js';
import './state.js';
import './targets.js';
import '../levels/linear.js';
import '../levels/area.js';
import './stages.js';
import { requestDraw } from '../components/canvas.js';
import { buildMap } from '../components/map.js';
import { resize } from '../components/viewport.js';
import '../components/plotting.js';
import '../components/reference.js';
import { syncInputMode } from '../components/settings.js';
import { showHome } from './navigation.js';
import '../levels/index.js';
import './storage.js';
import { renderLevelList } from './progression.js';
import '../components/popups.js';
import '../levels/location.js';
import '../components/tabs.js';
import { renderStats } from './stats.js';
import '../levels/estimation.js';
import './parser.js';
import './mission.js';
import '../levels/adjustment-ui.js';
import '../components/audio.js';
import '../components/transmission.js';
import './calls.js';
import '../components/feedback.js';
import './effects.js';
import './adjustment.js';
import './completion.js';
import '../components/review.js';
import { runTests } from '../tests/self-checks.js';
import '../tests/hooks.js';

/* ================= Boot ================= */
syncInputMode(); runTests(); renderStats(); resize(); renderLevelList(); showHome();
setTimeout(() => { if (!appState.mapRaster) appState.mapRaster = buildMap(); }, 1200);   // build the map off the critical path
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { appState.staticKey = ''; requestDraw(); });
