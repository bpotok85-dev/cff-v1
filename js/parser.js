/* ================= Radio parser ================= */
const SPOKEN = { ZERO: '0', WUN: '1', ONE: '1', TOO: '2', TWO: '2', TREE: '3', THREE: '3', FOWER: '4', FOUR: '4', FIFE: '5', FIVE: '5', SIX: '6', SEVEN: '7', AIT: '8', EIGHT: '8', NINER: '9', NINE: '9' };
function normalize(raw) {
  const toks = raw.toUpperCase().replace(/[.,;:!?/()"']/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean).map(t => SPOKEN[t] || t);
  const out = []; let acc = null, cur = '';
  const flush = () => { if (cur !== '' || acc !== null) out.push(String((acc || 0) + (cur === '' ? 0 : parseInt(cur, 10)))); acc = null; cur = ''; };
  for (const t of toks) {
    if (/^\d+$/.test(t)) cur += t;
    else if (t === 'THOUSAND' && (cur !== '' || acc !== null)) { acc = (acc || 0) + parseInt(cur || '1', 10) * 1000; cur = ''; }
    else if (t === 'HUNDRED' && (cur !== '' || acc !== null)) { acc = (acc || 0) + parseInt(cur || '1', 10) * 100; cur = ''; }
    else { flush(); out.push(t); }
  }
  flush();
  return ' ' + out.join(' ') + ' ';
}
const pad4 = n => String(n).padStart(4, '0');

export { normalize, pad4 };
