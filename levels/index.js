import { level1 } from './level-1.js';
import { level2 } from './level-2.js';
import { level3 } from './level-3.js';
import { level4 } from './level-4.js';
import { level5 } from './level-5.js';
import { level6 } from './level-6.js';
import { level7 } from './level-7.js';

/* ================= Levels and free play ================= */
// n remains the legacy save slot. Stable keys describe content, never its position.
function course(definition, id, parts = []) {
  return { ...definition, id, stageIds: parts.map(part => id + '/' + part),
    ...(parts.length ? { stages: parts.length } : {}) };
}
export const FORMAT = 8;
export const numberOf = slot => slot === FORMAT ? 3 : slot >= 3 ? slot + 1 : slot;
export const ACTIVE_LEVELS = [
  course(level1, 'range', ['identify','measure','repeat','intermediate','advanced','independent']),
  course(level2, 'location', ['orient','near','intermediate','advanced','independent']),
  course({n:FORMAT,name:'Message Formatting',progressKey:'formatStage',rule:'Complete one conversation per stage.'}, 'format', ['polar','grid','independent']),
  course(level3, 'adjustment', ['near','intermediate','advanced','single-adjustment']),
  course(level4, 'polar', ['guided','independent']),
  course(level5, 'grid', ['guided','independent']),
];
export const LEVELS = [...ACTIVE_LEVELS, course(level6,'linear'), course(level7,'area')];
export const levelBySlot = n => LEVELS.find(level => level.n === n);
export const nextActive = n => ACTIVE_LEVELS.find((l,i) => ACTIVE_LEVELS[i-1]?.n === n);
