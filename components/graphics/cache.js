/* ================= Bounded caches ================= */
// Least-recently-used map. onEvict receives each value that is dropped, so its storage can be reused.
function lru(max, onEvict) {
  const m = new Map();
  return {
    max,
    get size() { return m.size; },
    get(k) { const v = m.get(k); if (v !== undefined) { m.delete(k); m.set(k, v); } return v; },
    set(k, v) {
      m.set(k, v);
      while (m.size > this.max) { const old = m.keys().next().value, o = m.get(old); m.delete(old); if (onEvict) onEvict(o); }
      return v;
    },
  };
}

// Hands out small float arrays cut from shared blocks. Thousands of separate buffers would make garbage collection slow.
let block = null, used = 0;
function floats(n) {
  if (!block || used + n > block.length) { block = new Float32Array(65536); used = 0; }
  used += n; return block.subarray(used - n, used);
}

// Runs background preparation in slices of a few milliseconds, so the page stays responsive. Each job is a generator
// that yields after every small piece of work. Jobs run one after another, and nothing repeats once they finish.
const jobs = [];
let queued = false;
const soon = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 200 }) : f => setTimeout(f, 16);
function slice(deadline) {
  queued = false;
  const ms = deadline && deadline.timeRemaining ? Math.max(4, Math.min(12, deadline.timeRemaining())) : 6;
  for (const end = performance.now() + ms; jobs.length && performance.now() < end;) if (jobs[0].next().done) jobs.shift();
  if (jobs.length) { queued = true; soon(slice); }
}
function prepare(job) { jobs.push(job); if (!queued) { queued = true; setTimeout(slice, 60); } }

export { floats, lru, prepare };

// Limit simultaneous model downloads and decoded buffers during startup.
export async function loadModels(items, load) {
  const queue=items.values();
  async function worker() {
    for(const item of queue) await load(item);
  }
  await Promise.all(Array.from({length:4},worker));
}
