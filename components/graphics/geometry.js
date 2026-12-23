import { elOf, xyToPolar } from '../../js/core.js';

// Projects a world point (meters from the OP, z = height above datum) to screen pixels.
function projW(x, y, z, X, Y) { const q = xyToPolar(x, y); return [X(q.az), Y(elOf(z, q.R))]; }

export { projW };
