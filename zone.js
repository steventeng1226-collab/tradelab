/* TradeLab 股價位置 v1.9.22（純計算，只用公開收盤價，不碰畫面）
 * - at：這個價格在近 60 日的哪裡；low＝低點區（離最低 5% 內），bounce＝跌勢中的反彈（離高點跌 25% 以上、5 天內彈 10% 以上）
 * - range：最近一次「跌到底又反彈 15% 以上」的低點和高點，當作區間；跌破低點＝區間失效
 * - cases：自己做過、當時也在同一種位置的單（從對帳單找，不寫在程式裡）
 * - pchart：違規率管制圖（每 10 筆一點，前 20 筆當基準） */
(function (root) {
'use strict';
const N60 = 60, LOW = 1.05, DROP = -0.25, UP5 = 0.10, SWING = 1.15;
// 收盤序列：用還原價的形狀，換算成最後一天的實際價位（除權息、分割不會變成假的缺口）
function series(M, t, upto) {
  const S = M && M.s && M.s[t]; if (!S) return null; const d = (S.trading || S.days).filter(x => !upto || x < upto); if (!d.length) return null;
  const e = d[d.length - 1], k = S.full_c[e] ? S.native_c[e] / S.full_c[e] : 1; return { d, c: d.map(x => S.full_c[x] * k) };
}
const maxI = a => a.reduce((m, x, i) => x > a[m] ? i : m, 0), minI = a => a.reduce((m, x, i) => x < a[m] ? i : m, 0);
// s＝進場日「之前」的收盤；price＝打算進場的價格
function at(s, price) {
  if (!s || s.c.length < N60 || !(price > 0)) return null; const v = s.c.slice(-N60), v5 = v.slice(-5), hi = Math.max(...v), lo = Math.min(...v), lo5 = Math.min(...v5), hi5 = Math.max(...v5), m10 = v.slice(-10).reduce((a, x) => a + x, 0) / 10, drop = price / hi - 1, up5 = price / lo5 - 1;
  return { v, d: s.d.slice(-N60), hi, lo, hiI: maxI(v), loI: minI(v), drop, up5, lo5, hi5, pos5: hi5 > lo5 ? (price - lo5) / (hi5 - lo5) : null, m10, above: price >= m10, low: price <= lo * LOW, bounce: drop <= DROP && up5 >= UP5, price };
}
// 哪一種危險位置：放空看低點區；買進留倉看跌勢反彈
const kind = (z, dir, mode) => !z ? null : dir === 'short' ? (z.low ? 'low' : null) : mode === 'over' && z.bounce ? 'bounce' : null;
// v1.9.22 前波低點：近 60 天裡最近一次的低點（比前後兩天都低），之後反彈 5% 以上
const PREV = 1.05;
function prevLow(s) {
  if (!s || s.c.length < N60) return null; const v = s.c.slice(-N60), d = s.d.slice(-N60), n = v.length, now = v[n - 1]; let mx = -Infinity;
  for (let i = n - 2; i >= 0; i--) { mx = Math.max(mx, v[i + 1]); let ok = mx >= v[i] * PREV; for (let k = Math.max(0, i - 2); ok && k <= Math.min(n - 1, i + 2); k++) if (v[k] < v[i]) ok = false; if (ok) return { p: v[i], d: d[i], now, gap: now / v[i] - 1, broken: now < v[i] }; }
  return null;
}
function range(s) {
  if (!s || s.c.length < N60) return null; const v = s.c.slice(-N60), d = s.d.slice(-N60), n = v.length, now = v[n - 1]; let L = -1;
  for (let i = 0; i < n - 1; i++) { let mx = 0; for (let j = i + 1; j < n; j++) mx = Math.max(mx, v[j]); if (mx >= v[i] * SWING && (L < 0 || v[i] <= v[L])) L = i; }
  if (L < 0) return null; let H = L + 1; for (let j = L + 1; j < n; j++) if (v[j] > v[H]) H = j;
  return { lo: v[L], loD: d[L], hi: v[H], hiD: d[H], now, d: d[n - 1], pos: (now - v[L]) / (v[H] - v[L]), broken: now < v[L] };
}
// 目標價：這一段已經走了多少（放空從近 120 日最高往下算，買進從最低往上算）
function target(s, price, tgt, dir) {
  if (!s || !(price > 0) || !(tgt > 0)) return null; const v = s.c.slice(-120), sh = dir === 'short'; if (sh ? tgt >= price : tgt <= price) return { bad: true };
  const from = sh ? Math.max(...v, price) : Math.min(...v, price), done = (from - price) / (from - tgt); return { from, done, left: Math.abs(price - tgt), leftPct: Math.abs(price - tgt) / price, late: Math.round(done * 100) >= 80 };
}
// 對帳單裡同一種位置的留倉單；同一天進場的合成一筆，賠最多的排前面
function cases(M, groups, k) {
  const G = {}; (groups || []).forEach(g => { if (!g.lots || !g.lots.length || (g.dir === 'S') !== (k === 'low')) return; const q = g.lots.reduce((a, x) => a + x.q, 0); g.lots.forEach(l => { const key = l.d + '|' + g.t, o = G[key] = G[key] || { t: g.t, n: g.n, d: l.d, end: g.d, q: 0, a: 0, p: 0 }; o.q += l.q; o.a += l.p * l.q; o.p += g.p * l.q / q; if (g.d > o.end) o.end = g.d; }); });
  return Object.values(G).map(o => { const S = M.s[o.t]; if (!S) return null; const z = at(series(M, o.t, o.d), o.a / o.q); return z && kind(z, k === 'low' ? 'short' : 'long', 'over') === k ? { ...o, price: o.a / o.q, z } : null; }).filter(o => o && o.p < 0).sort((a, b) => a.p - b.p);
}
// 那筆進場之後的收盤（含進場當天到出場日）
function after(M, o) { const S = M.s[o.t], d = (S.trading || S.days).filter(x => x >= o.d && x <= o.end); return { d, c: d.map(x => S.native_c[x]) }; }
/* 違規率管制圖：E＝一筆一筆交易（舊到新，v＝有沒有違規）；滿 20 筆才畫，10 筆一點 */
function pchart(E) {
  const n = E.length, K = 10, B = 20; if (n < B) return { n, need: B - n, pts: null }; const pts = []; for (let i = 0; i + K <= n; i += K) pts.push({ from: E[i].d, to: E[i + K - 1].d, r: E.slice(i, i + K).filter(x => x.v).length / K });
  const p = E.slice(0, B).filter(x => x.v).length / B, s = 3 * Math.sqrt(p * (1 - p) / K); return { n, need: 0, pts, p, ucl: Math.min(1, p + s), lcl: Math.max(0, p - s) };
}
/* v1.9.14 自己的當沖放空：賣價離「前 5 天最低」多遠，分成 near（3% 內還沒破）、broke（已跌破）、far。E＝[{p 損益, avg 賣價, lo 前 5 天最低}] */
const NEAR = 0.03, side5 = (price, lo) => !(price > 0 && lo > 0) ? null : price < lo ? 'broke' : price / lo - 1 < NEAR ? 'near' : 'far';
function low5(E) { const R = { near: { n: 0, win: 0, sum: 0 }, broke: { n: 0, win: 0, sum: 0 }, far: { n: 0, win: 0, sum: 0 } }; (E || []).forEach(e => { const k = side5(e.avg, e.lo); if (!k) return; R[k].n++; if (e.p > 0) R[k].win++; R[k].sum += e.p; }); return R; }
/* v1.9.12 本益比（過去四季 EPS）：price 用當時的價位；和近 10 年每一天比。只用公開財報，day 之後才公布的不會用到 */
function pe(M, t, price, day) {
  const P = M && M.pe && M.pe[t + 'TTM'], E = M && M.eps && M.eps[t + 'TTM']; if (!P || !E || !(price > 0)) return null; const D = Object.keys(P).filter(d => P[d] > 0 && (!day || d < day)).sort(); if (D.length < 250) return null;
  const k = D[D.length - 1], from = (+k.slice(0, 4) - 10) + k.slice(4), W = D.filter(d => d >= from).map(d => P[d]).sort((a, b) => a - b), v = price / E[k], n = W.length; if (!(v > 0)) return null;
  return { v, med: n % 2 ? W[(n - 1) / 2] : (W[n / 2 - 1] + W[n / 2]) / 2, pct: W.filter(x => x <= v).length / n, n, day: k };
}
const api = { low5, side5, pe, series, at, kind, range, prevLow, PREV, target, cases, after, pchart, N60, LOW };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLZ = api;
})(this);
