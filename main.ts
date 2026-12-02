// Nonogram solver: exact line DP with queue propagation; belief propagation over rows and columns picks each search decision;
// probing joins once most cells are known; chronological depth-first search.
// Deterministic: every limit is counted in WORK units, never time.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const TOTAL = 5e9; // work units for the whole set (~290M a second locally)
let WORK = 0;
// Probing starts once PF of the cells are known; BP lines are recomputed when an incoming message moved more than EPS.
const INIT = 30, PF = 0.8, EPS = 0.01, LW = 9, BW = 9;

function solve(W, H, clues, budget) {
  const N = W * H, L = W + H, M = Math.max(W, H);
  const g = new Uint8Array(N); // 0 unknown, 1 filled, 2 empty
  const st = new Int32Array(L), sp = new Int32Array(L), ln = new Int32Array(L);
  let K = 1;
  for (let l = 0; l < L; l++) {
    if (l < H) { st[l] = l * W; sp[l] = 1; ln[l] = W; } else { st[l] = l - H; sp[l] = W; ln[l] = H; }
    if (clues[l].length + 1 > K) K = clues[l].length + 1;
  }
  const x = new Uint8Array(M + 1), FP = new Int32Array(M + 2), EP = new Int32Array(M + 2);
  const f = new Uint8Array(K * (M + 2)), b = new Uint8Array(K * (M + 2)), d = new Int32Array(M + 2);
  const trail = new Int32Array(N);
  let tn = 0;
  WORK = 0;
  const q = new Int32Array(L), inq = new Uint8Array(L);
  let qh = 0, qn = 0;
  const push = (l) => { if (!inq[l]) { inq[l] = 1; q[(qh + qn++) % L] = l; } };
  const lt = new Int32Array(L), pa = new Int32Array(N);
  let clk = 1, stamp = 1;
  const dl = new Float64Array(L).fill(1);
  const touch = (i) => { if (stamp) { const r = (i / W) | 0, c = H + (i % W); lt[r] = lt[c] = ++clk; dl[r] = dl[c] = 1; } };
  const set = (i, v) => { g[i] = v; trail[tn++] = i; push((i / W) | 0); push(H + (i % W)); touch(i); };
  const undo = (m) => { while (tn > m) { const i = trail[--tn]; g[i] = 0; touch(i); } };
  const clearq = () => { while (qn) { inq[q[qh]] = 0; qh = (qh + 1) % L; qn--; } };

  // Block j of line l starts in [pre[j], pre[j] + slack]; every DP below runs inside those windows.
  const PRE = [], SL = new Int32Array(L), ce = new Uint8Array(M), E = new Float64Array(M);
  for (let l = 0; l < L; l++) {
    const c = clues[l], k = c.length, pre = new Int32Array(k + 1);
    for (let j = 0; j < k; j++) pre[j + 1] = pre[j] + c[j] + 1;
    PRE[l] = pre; SL[l] = ln[l] + 1 - (k ? pre[k] : 0);
  }
  // Solve line l exactly against the grid: false on contradiction, else sets every forced cell.
  function line(l) {
    const n = ln[l], s0 = st[l], s1 = sp[l], c = clues[l], k = c.length, R = n + 1, pre = PRE[l], sl = SL[l];
    WORK += (k + 1) * (sl + 2) * LW + n * 6;
    for (let i = 0; i < n; i++) {
      const v = g[s0 + i * s1];
      x[i] = v; FP[i + 1] = FP[i] + (v === 1); EP[i + 1] = EP[i] + (v === 2);
    }
    const h0 = k ? sl : n;
    for (let i = 0; i <= h0; i++) f[i] = FP[i] === 0 ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = c[j - 1], r = j * R, p = r - R, a = pre[j] - 1, hi = j < k ? pre[j] + sl : n, pe = pre[j - 1] + sl;
      for (let i = a; i <= hi; i++) {
        let v = i > a && f[r + i - 1] && x[i - 1] !== 1 ? 1 : 0;
        if (!v) {
          const s = i - len;
          if (s <= pe && EP[i] === EP[s]) v = j === 1 ? (FP[s] === 0 ? 1 : 0) : x[s - 1] !== 1 ? f[p + s - 1] : 0;
        }
        f[r + i] = v;
      }
    }
    if (!f[k * R + n]) return false;
    for (let i = k ? pre[k] - 1 : 0; i <= n; i++) b[k * R + i] = FP[n] === FP[i] ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = c[j], r = j * R, nx = r + R, lo = pre[j], hi = lo + sl;
      b[r + hi + 1] = 0;
      for (let i = hi; i >= lo; i--) {
        let v = b[r + i + 1] && x[i] !== 1 ? 1 : 0;
        if (!v) {
          const e = i + len;
          if (EP[e] === EP[i]) v = j === k - 1 ? (FP[n] === FP[e] ? 1 : 0) : x[e] !== 1 ? b[nx + e + 1] : 0;
        }
        b[r + i] = v;
      }
    }
    d.fill(0, 0, n + 1);
    for (let j = 0; j < k; j++) {
      const len = c[j], r = j * R, lo = pre[j], hi = lo + sl;
      for (let s = lo; s <= hi; s++) {
        const e = s + len;
        if (EP[e] !== EP[s]) continue;
        if (j === 0 ? FP[s] !== 0 : !(x[s - 1] !== 1 && f[r + s - 1])) continue;
        if (j === k - 1 ? FP[n] !== FP[e] : !(x[e] !== 1 && b[r + R + e + 1])) continue;
        d[s]++; d[e]--;
      }
    }
    ce.fill(0, 0, n);
    for (let j = 0; j <= k; j++) {
      const r = j * R, hi = j < k ? pre[j] + sl : n - 1;
      for (let i = j ? pre[j] - 1 : 0; i <= hi; i++) if (f[r + i] && b[r + i + 1]) ce[i] = 1;
    }
    let run = 0;
    for (let i = 0; i < n; i++) {
      run += d[i];
      if (x[i]) continue;
      if (run > 0) { if (!ce[i]) set(s0 + i * s1, 1); } else if (ce[i]) set(s0 + i * s1, 2); else return false;
    }
    return true;
  }

  function prop() {
    while (qn) {
      const l = q[qh]; qh = (qh + 1) % L; qn--; inq[l] = 0;
      if (!line(l)) { clearq(); return false; }
    }
    return true;
  }

  const mk = new Int32Array(N), mv = new Uint8Array(N);
  let ps = 0;
  // Probe every unknown cell both ways until nothing changes; false when the state is contradictory.
  function probe() {
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < N; i++) {
        if (g[i] || (pa[i] >= lt[(i / W) | 0] && pa[i] >= lt[H + (i % W)])) continue;
        if (WORK > budget) return true;
        pa[i] = clk;
        stamp = 0;
        const m = tn;
        set(i, 1);
        const ok1 = prop();
        ps++;
        for (let t = m; t < tn; t++) { const y = trail[t]; mk[y] = ps; mv[y] = g[y]; }
        undo(m);
        set(i, 2);
        const ok2 = prop();
        let fixed = [];
        if (ok1 && ok2) for (let t = m + 1; t < tn; t++) { const y = trail[t]; if (mk[y] === ps && mv[y] === g[y]) fixed.push(y, g[y]); }
        undo(m);
        stamp = 1;
        if (ok1 && ok2) {
          for (let t = 0; t < fixed.length; t += 2) set(fixed[t], fixed[t + 1]);
          if (fixed.length) changed = true;
          if (!prop()) return false;
        } else if (ok1 || ok2) {
          set(i, ok1 ? 1 : 2);
          changed = true;
          if (!prop()) return false;
        } else return false;
      }
    }
    return true;
  }

  // Belief propagation: rm/cm hold each row's/column's message (probability filled) to its cells.
  const rm = new Float64Array(N).fill(0.5), cm = new Float64Array(N).fill(0.5);
  const w0 = new Float64Array(M), w1 = new Float64Array(M), A = new Float64Array(K * (M + 2)), B = new Float64Array(K * (M + 2));
  function bp(l) {
    const n = ln[l], s0 = st[l], s1 = sp[l], c = clues[l], k = c.length, R = n + 1, me = l < H ? rm : cm, ot = l < H ? cm : rm, pre = PRE[l], sl = SL[l];
    WORK += (k + 1) * (sl + 2) * BW + n * 6;
    dl[l] = 0;
    for (let i = 0; i < n; i++) {
      const y = s0 + i * s1, v = g[y];
      if (v) { w1[i] = v === 1 ? 1 : 0; w0[i] = 1 - w1[i]; }
      else { const p = Math.min(0.999, Math.max(0.001, ot[y])); w1[i] = p; w0[i] = 1 - p; }
    }
    A[0] = 1;
    for (let i = 1, h0 = k ? sl : n; i <= h0; i++) A[i] = A[i - 1] * w0[i - 1];
    for (let j = 1; j <= k; j++) {
      const len = c[j - 1], r = j * R, a = pre[j] - 1, hi = j < k ? pre[j] + sl : n, pe = pre[j - 1] + sl;
      for (let i = a; i <= hi; i++) {
        let v = i > a ? A[r + i - 1] * w0[i - 1] : 0;
        const s = i - len;
        if (s <= pe) {
          let pr = j === 1 ? A[s] : w0[s - 1] * A[r - R + s - 1];
          for (let t = s; t < i && pr; t++) pr *= w1[t];
          v += pr;
        }
        A[r + i] = v;
      }
    }
    const Z = A[k * R + n];
    if (!(Z > 0)) return;
    B[k * R + n] = 1;
    for (let i = n - 1, a = k ? pre[k] - 1 : 0; i >= a; i--) B[k * R + i] = B[k * R + i + 1] * w0[i];
    for (let j = k - 1; j >= 0; j--) {
      const len = c[j], r = j * R, lo = pre[j], hi = lo + sl;
      B[r + hi + 1] = 0;
      for (let i = hi; i >= lo; i--) {
        let pr = j === k - 1 ? B[k * R + i + len] : w0[i + len] * B[r + R + i + len + 1];
        for (let t = i; t < i + len && pr; t++) pr *= w1[t];
        B[r + i] = B[r + i + 1] * w0[i] + pr;
      }
    }
    E.fill(0, 0, n);
    for (let j = 0; j <= k; j++) {
      const r = j * R, hi = j < k ? pre[j] + sl : n - 1;
      for (let i = j ? pre[j] - 1 : 0; i <= hi; i++) E[i] += A[r + i] * B[r + i + 1];
    }
    for (let i = 0; i < n; i++) {
      const y = s0 + i * s1;
      if (g[y]) continue;
      const e = E[i];
      const q0 = Math.min(1, (e * w0[i]) / Z), a = (1 - q0) / w1[i], b0 = q0 / w0[i];
      const o = me[y], nv = 0.5 * o + (0.5 * a) / (a + b0), ol = l < H ? H + (y % W) : (y / W) | 0, dd = Math.abs(nv - o);
      me[y] = nv;
      if (dd > dl[ol]) dl[ol] = dd;
    }
  }
  const sweep = (t) => { while (t--) for (let l = 0; l < L; l++) if (dl[l] > EPS) bp(l); };
  const late = () => tn < PF * N || probe();

  // Search: decide the cell BP is surest of, its likelier value first; on a contradiction flip the latest open decision.
  for (let l = 0; l < L; l++) push(l);
  let ok = prop() && late();
  if (ok) sweep(INIT);
  const stack = []; // cell, value (-1 once both tried), trail mark
  while (WORK <= budget) {
    if (ok) {
      sweep(1);
      let best = -1, bs = -1, bv = 0;
      for (let i = 0; i < N; i++) if (!g[i]) {
        const a = rm[i] * cm[i], p = a / (a + (1 - rm[i]) * (1 - cm[i])), s = Math.abs(p - 0.5);
        if (s > bs) { bs = s; best = i; bv = p >= 0.5 ? 1 : 2; }
      }
      if (best < 0) return g;
      stack.push(best, bv, tn);
      set(best, bv);
      ok = prop() && late();
    } else {
      let w = stack.length - 3;
      while (w >= 0 && stack[w + 1] < 0) w -= 3;
      if (w < 0) return null;
      const i = stack[w], v = stack[w + 1];
      undo(stack[w + 2]); clearq();
      stack.length = w;
      stack.push(i, -1, tn);
      set(i, 3 - v);
      ok = prop() && late();
    }
  }
  return null;
}

const ids = readdirSync(I).sort();
const puzzles = ids.map((id) => {
  const t = readFileSync(join(I, id, 'puzzle.txt'), 'utf8').trim().split('\n');
  const [W, H] = t[0].split(' ').map(Number);
  const clues = t.slice(1, 1 + H + W).map((s) => s.trim().split(/\s+/).map(Number).filter((n) => n > 0));
  return { id, W, H, clues };
});
let left = TOTAL, cells = puzzles.reduce((a, p) => a + p.W * p.H, 0);
for (const p of puzzles) {
  const share = Math.floor((left * p.W * p.H) / cells);
  const g = solve(p.W, p.H, p.clues, share);
  const rows = [];
  for (let r = 0; r < p.H; r++) {
    let s = '';
    for (let c = 0; c < p.W; c++) s += g && g[r * p.W + c] === 1 ? '#' : '.';
    rows.push(s);
  }
  mkdirSync(join(O, p.id), { recursive: true });
  writeFileSync(join(O, p.id, 'solution.txt'), rows.join('\n') + '\n');
  cells -= p.W * p.H;
  left -= WORK;
}
