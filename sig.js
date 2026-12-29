/* TradeLab 開盤前訊號 v1.9.15（純計算，前端與 node 測試共用）：開盤前燈號、倒U／碗狀、當沖比率、條件計畫 */
(function (root) {
'use strict';
const STK = ['2327', '2492', '3026', '6173'], JP = ['6981.T', '6976.T', '6762.T'], NM = { '2327': '國巨', '2492': '華新科', '3026': '禾伸堂', '6173': '信昌電' };   // v1.9.21 加信昌電
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, rate = (a, f) => a.length ? a.filter(f).length / a.length : null;
const qt = (a, p) => { const s = a.slice().sort((x, y) => x - y), k = (s.length - 1) * p, i = Math.floor(k); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i); };

// ---------- 倒U／碗狀（日線）：倒U＝上影 2% 以上、收在當天最低 40%；碗狀（U）＝下影 2% 以上、收在當天上半部（v1.9.15 由最高 40% 放寬到 50%，連兩天後比較準；倒U 放寬會變差，不改） ----------
function shape(o, h, l, c) {
  if (![o, h, l, c].every(x => x > 0) || h <= l) return null; const pos = (c - l) / (h - l), up = h / Math.max(o, c) - 1, dn = Math.min(o, c) / l - 1;
  return { up, dn, pos, k: up >= 0.02 && pos <= 0.4 ? 'dome' : dn >= 0.02 && pos >= 0.5 ? 'bowl' : '' };
}
function patterns(px, ref, cal, from) {
  const out = {}, D = cal.filter(d => d >= (from || '2015-06-01')); if (!D.length) return out; const yr = D[D.length - 1].slice(0, 4);
  for (const t of STK) {
    const R = [], P = D.filter(d => px(t, d, 'c') != null).map(d => { const o = px(t, d, 'o'), c = px(t, d, 'c'), p = ref(t, d); return { d, s: shape(o, px(t, d, 'h'), px(t, d, 'l'), c), g: p ? o / p - 1 : null, oc: c / o - 1, cc: p ? c / p - 1 : null }; });
    for (let i = 2; i < P.length; i++) { const x = P[i], a = P[i - 2].s, b = P[i - 1].s; if (x.g == null || Math.abs(x.g) > 0.11 || !a || !b) continue; R.push({ ...x, two: a.k && a.k === b.k ? a.k : '' }); }
    const st = (A, k) => { const Z = A.filter(r => r.two === k), hit = r => k === 'dome' ? r.oc < 0 : r.g > 0; return { n: Z.length, hit: Z.filter(hit).length, rate: rate(Z, hit), base: rate(A, hit), avg: avg(Z.map(r => k === 'dome' ? r.oc : r.g)), lim: Z.filter(r => r.cc >= 0.095).length }; };
    const Y = R.filter(r => r.d.slice(0, 4) === yr), L = P.slice(-2), run = k => { let n = 0; for (let i = P.length - 1; i >= 0 && P[i].s && P[i].s.k === k; i--) n++; return n; };
    out[t] = { all: { dome: st(R, 'dome'), bowl: st(R, 'bowl') }, year: { dome: st(Y, 'dome'), bowl: st(Y, 'bowl') }, yr, last: L.length ? L[L.length - 1] : null, dome: run('dome'), bowl: run('bowl') };
  }
  return out;
}
/* v1.9.15 連兩天 U 之後的第三天，分大盤（0053）開高、平、開低。三檔合計
 * cc＝收盤比昨收高；oc＝收盤比開盤高；stop＝開盤價放空，當天碰到 3% 停損；ctl＝前兩天波動差不多（±10%）、但不是連兩天 U 的日子，碰到停損的比率 */
const mkOf = v => v == null ? '' : v > FLAT ? 'up' : v < -FLAT ? 'dn' : 'mid';
function bowlMk(px, ref, cal, from) {
  const D = cal.filter(d => d >= (from || '2015-06-01')), G = {}, R = [];
  D.forEach(d => { const o = px('0053', d, 'o'), p = ref('0053', d), v = o && p ? o / p - 1 : null; G[d] = v == null || Math.abs(v) > 0.11 ? '' : mkOf(v); });
  for (const t of STK) {
    const P = D.filter(d => px(t, d, 'c') != null).map(d => { const o = px(t, d, 'o'), h = px(t, d, 'h'), l = px(t, d, 'l'), c = px(t, d, 'c'), s = shape(o, h, l, c); return { d, o, h, l, c, p: ref(t, d), b: !!s && s.k === 'bowl', w: l > 0 ? (h - l) / l : null }; });
    for (let i = 2; i < P.length; i++) { const x = P[i], a = P[i - 2], b = P[i - 1]; if (!x.p || !(x.o > 0) || !(x.h > 0) || Math.abs(x.o / x.p - 1) > 0.11 || a.w == null || b.w == null) continue; R.push({ d: x.d, u: a.b && b.b, w: (a.w + b.w) / 2, m: G[x.d], cc: x.c > x.p, oc: x.c > x.o, stop: x.h / x.o - 1 >= 0.03 }); }
  }
  const st = A => ({ n: A.length, cc: rate(A, r => r.cc), oc: rate(A, r => r.oc), stop: rate(A, r => r.stop) }), U = R.filter(r => r.u), N = R.filter(r => !r.u), C = U.map(u => { let n = 0, s = 0; for (const r of N) if (Math.abs(r.w / u.w - 1) < 0.1) { n++; if (r.stop) s++; } return n >= 20 ? s / n : null; }).filter(v => v != null);
  return { all: st(U), up: st(U.filter(r => r.m === 'up')), mid: st(U.filter(r => r.m === 'mid')), dn: st(U.filter(r => r.m === 'dn')), days: new Set(U.map(r => r.d)).size, base: st(R), ctl: C.length ? avg(C) : null };
}
// v1.9.15 前一晚費半的漲跌：先用當天早上的紀錄，沒有就用歷史；那一晚沒開市或還沒收盤＝null
function soxOf(h, p, d, prev) {
  const s = p && p.SOX; if (s && s.c != null && s.d < d && (!prev || s.d >= prev)) return s.c; if (!h || !h.d) return null;
  let i = h.d.length - 1; while (i >= 0 && h.d[i] >= d) i--; return i < 1 || h.d[i] < prev ? null : h.c[i] / h.c[i - 1] - 1;
}
// 多空不明：漲跌不到 1.5%
const MIX = 0.015, mixed = v => v == null ? null : Math.round(Math.abs(v) * 1e6) / 1e6 < MIX;
// v1.9.1 倒碗／正碗（ChatGPT 的定義，持續觀察）：開在昨收 ±1% 內、盤中離開盤價 1% 以上、收在開盤價另一側；連兩天後看第三天開盤到收盤
// net：照紀律做一次的平均報酬＝碰到 3% 停損就用 -3% 算，再扣當沖費用（放空多 0.08% 借券費）；假設停損剛好成交在 3%
function cup(o, h, l, c, p) { if (![o, h, l, c, p].every(x => x > 0) || Math.abs(o / p - 1) > 0.01) return ''; const a = h / o - 1 >= 0.01 && c < o, b = l / o - 1 <= -0.01 && c > o; return a && !b ? 'A' : b && !a ? 'B' : ''; }
function cups(px, ref, cal, from) {
  const R = [], now = {}, D = cal.filter(d => d >= (from || '2015-06-01'));
  for (const t of STK) {
    const P = D.filter(d => px(t, d, 'c') != null).map(d => { const o = px(t, d, 'o'), h = px(t, d, 'h'), l = px(t, d, 'l'), c = px(t, d, 'c'), p = ref(t, d); return { d, o, h, l, c, g: p ? o / p - 1 : null, k: cup(o, h, l, c, p) }; });
    for (let i = 3; i < P.length; i++) { const x = P[i]; if (x.g == null || Math.abs(x.g) > 0.11 || !(x.h > 0) || !(x.l > 0)) continue; R.push({ t, d: x.d, oc: x.c / x.o - 1, up: x.h / x.o - 1, dn: x.l / x.o - 1, two: P[i - 1].k && P[i - 1].k === P[i - 2].k ? P[i - 1].k : '' }); }
    let n = 0; const k = P.length ? P[P.length - 1].k : ''; for (let i = P.length - 1; i >= 0 && k && P[i].k === k; i--) n++; now[t] = { k, n };
  }
  const st = k => { const s = k === 'A' ? -1 : 1, Z = R.filter(r => r.two === k), hit = r => r.oc * s > 0, stop = r => s < 0 ? r.up >= 0.03 : r.dn <= -0.03, cost = 0.0015 + 0.001425 + (s < 0 ? 0.0008 : 0); return { n: Z.length, hit: Z.filter(hit).length, rate: rate(Z, hit), base: rate(R, hit), stop: Z.filter(stop).length, net: avg(Z.map(r => (stop(r) ? -0.03 : r.oc * s) - cost)), last: Z.map(r => r.d).sort().pop() || '' }; };
  return { A: st('A'), B: st('B'), now };
}
function total(S, k, w) { const A = Object.values(S || {}).map(x => x[w || 'all'][k]), n = A.reduce((a, x) => a + x.n, 0), h = A.reduce((a, x) => a + x.hit, 0), B = A.filter(x => x.base != null); return { n, hit: h, rate: n ? h / n : null, base: B.length ? avg(B.map(x => x.base)) : null, lim: A.reduce((a, x) => a + x.lim, 0) }; }

// ---------- 開盤前燈號 ----------
// v1.9.1：固定標準（不再用一年最差 10%）。費半、日本三檔 ±3%；台指期開盤 ±1.5%（2018 年起大盤開低 1.5% 以上，68% 收盤跌 3% 以上）
const TH = { big: 0.03, mid: 0.01, lo: -0.03, hi: 0.03 }, TXF_TH = { big: 0.015, mid: 0.005, lo: -0.015, hi: 0.015 }, FLAT = 0.003;
const rets = h => { const o = {}; if (h) for (let i = 1; i < h.d.length; i++) o[h.d[i]] = h.c[i] / h.c[i - 1] - 1; return o; };
const thresholds = () => ({ sox: TH, jp: TH, txf: TXF_TH });
const level = (v, th) => { if (v == null || !th) return null; const a = Math.round(Math.abs(v) * 1e6) / 1e6, n = a >= th.big ? 3 : a >= th.mid ? 2 : a >= FLAT ? 1 : 0; return v < 0 && n ? -n : n; };
const WORD = { '-3': '大跌', '-2': '跌', '-1': '小跌', 0: '平', 1: '小漲', 2: '漲', 3: '大漲' };
// p：當天的開盤前紀錄 { SOX:{c,d}, TXF:{o,c,d}, J:{代號:{o,c,d}} }；prev：前一個台股交易日
function lamps(p, D, prev, th) {
  p = p || {}; th = th || {}; const sox = p.SOX && p.SOX.c != null && (!prev || p.SOX.d >= prev) && p.SOX.d < D ? p.SOX.c : null, x = p.TXF && p.TXF.d === D ? (p.TXF.o != null ? p.TXF.o : p.TXF.c) : null;
  const js = JP.map(s => p.J && p.J[s] && p.J[s].d === D ? (p.J[s].o != null ? p.J[s].o : p.J[s].c) : null).filter(v => v != null), j = js.length ? avg(js) : null;
  const L = [{ k: 'sox', n: '費半（昨晚）', v: sox, th: th.sox }, { k: 'txf', n: '台指期開盤', v: x, th: th.txf }, { k: 'jp', n: '日本三檔開盤', v: j, th: th.jp, m: js.length }].map(z => ({ ...z, lv: level(z.v, z.th) }));
  const miss = L.filter(z => z.lv == null), dn = L.filter(z => z.lv < 0 && z.lv != null).length, up = L.filter(z => z.lv > 0).length;
  return { L, miss: miss.map(z => z.n), dir: miss.length ? '' : dn === 3 ? 'dn' : up === 3 ? 'up' : 'mix', any: miss.length < 3 };
}
const DIR = { dn: '三項都偏弱', up: '三項都偏強', mix: '方向不一致' };
// 費半大跌（漲）的隔天，三檔開盤和收盤怎麼走：過去 250 個台股交易日
function afterSox(H, px, ref, cal, th, sg) {
  const R = rets(H && H['^SOX']), U = Object.keys(R).sort(); if (!th || !U.length) return null; const out = {}, last = U[U.length - 1];
  const D = cal.filter(d => d > U[0]).slice(-251); let k = 0; const hit = [];
  for (let i = 1; i < D.length; i++) { if (D[i] > last && U.filter(u => u >= D[i - 1] && u < D[i]).length === 0) continue; while (k + 1 < U.length && U[k + 1] < D[i]) k++; const u = U[k]; if (u < D[i] && u >= D[i - 1] && (sg < 0 ? R[u] <= th.lo : R[u] >= th.hi)) hit.push(D[i]); }
  for (const t of STK) { const z = hit.map(d => { const p = ref(t, d), o = px(t, d, 'o'), c = px(t, d, 'c'); return p && o && c ? [o / p - 1, c / p - 1] : null; }).filter(Boolean); out[t] = { n: z.length, open: rate(z, x => sg * x[0] > 0), close: rate(z, x => sg * x[1] > 0) }; }
  return { n: hit.length, by: out };
}
// 每天的燈號和後來的結果（三檔平均），自動累積
function record(pre, cal, th, px, ref) {
  const S = {}, rows = []; (pre || []).forEach(p => { const i = cal.indexOf(p.date); if (i < 1) return; const l = lamps(p.v, p.date, cal[i - 1], th); if (!l.dir) return; const z = STK.map(t => { const r = ref(t, p.date), o = px(t, p.date, 'o'), c = px(t, p.date, 'c'); return r && o && c ? [o / r - 1, c / r - 1, c / o - 1] : null; }).filter(Boolean); if (!z.length) return;
    const x = { d: p.date, dir: l.dir, o: avg(z.map(a => a[0])), c: avg(z.map(a => a[1])), oc: avg(z.map(a => a[2])) }; rows.push(x); const s = S[l.dir] = S[l.dir] || { n: 0, od: 0, cd: 0 }; s.n++; if (x.o < 0) s.od++; if (x.c < 0) s.cd++; });
  return { n: rows.length, by: S, rows };
}

// ---------- 當沖比率：當沖成交股數 ÷ 當天總成交股數 ----------
function dayTrade(dt, vol, px, ref, cal) {
  const out = {}, X = {}; (dt || []).forEach(r => { X[r.t + '|' + r.date] = r.shares; }); const ix = {}; cal.forEach((d, i) => { ix[d] = i; });
  for (const t of STK) {
    const R = cal.filter(d => X[t + '|' + d] && vol(t, d) > 0).map(d => ({ d, r: X[t + '|' + d] / vol(t, d) })).filter(x => x.r > 0 && x.r <= 1); if (!R.length) continue; const mid = qt(R.map(x => x.r), 0.5), K = { hi: [], lo: [] };
    R.forEach(x => { const n = cal[ix[x.d] + 1], p = ref(t, x.d), c = px(t, x.d, 'c'), o = n && px(t, n, 'o'), q = n && ref(t, n); if (!p || !c || !o || !q || c === p || o === q) return; K[x.r > mid ? 'hi' : 'lo'].push((c - p) * (o - q) > 0); });
    const L = R.slice(-20); out[t] = { n: R.length, last: R[R.length - 1], avg: avg(L.map(x => x.r)), m: L.length, mid, hi: { n: K.hi.length, same: rate(K.hi, x => x) }, lo: { n: K.lo.length, same: rate(K.lo, x => x) } };
  }
  return out;
}

// ---------- 條件計畫：前一晚寫好，早上自動判斷；全部成立才算 ----------
const COND = [['sox_dn', '費半大跌'], ['sox_up', '費半大漲'], ['txf_dn', '台指期開低'], ['txf_up', '台指期開高'], ['jp_dn', '日本三檔開低'], ['jp_up', '日本三檔開高'], ['dome2', '這檔連兩天倒U'], ['bowl2', '這檔連兩天碗狀']];
const OPP = { sox_dn: 'sox_up', sox_up: 'sox_dn', txf_dn: 'txf_up', txf_up: 'txf_dn', jp_dn: 'jp_up', jp_up: 'jp_dn', dome2: 'bowl2', bowl2: 'dome2' };
function judge(conds, l, pat) {   // true 成立、false 不成立、null 還不知道
  const g = k => l.L.find(x => x.k === k).lv, R = conds.map(c => { let v = null; if (c === 'dome2' || c === 'bowl2') v = pat ? pat[c.slice(0, 4)] >= 2 : null; else { const [k, s] = c.split('_'), x = g(k), n = k === 'sox' ? 3 : 1; v = x == null ? null : s === 'dn' ? x <= -n : x >= n; } return { c, n: (COND.find(z => z[0] === c) || [c, c])[1], v }; });
  return { R, st: !R.length ? '' : R.some(x => x.v === false) ? 'no' : R.every(x => x.v) ? 'yes' : 'wait' };
}
const api = { STK, NM, JP, WORD, DIR, COND, OPP, MIX, mixed, soxOf, mkOf, bowlMk, shape, patterns, cup, cups, total, thresholds, level, lamps, afterSox, record, dayTrade, judge };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLP = api;
})(this);
