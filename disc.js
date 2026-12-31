/* TradeLab 紀律 v1.9.27（純計算，不碰畫面；個人數字全部從試算表資料算，不寫在程式裡）
 * - stats：八條守則「沒守的時候」的紀錄；dayScore：一天守了幾條；trial：3% 停損試用；marks：近 20 日交易點；monthly：每月四個指標 */
(function (root) {
'use strict';
const TLA = (typeof module !== 'undefined' && module.exports) ? require('./analysis.js') : root.TLA;
const FROM = '2026-12-28', NEAR = 0.03, M1 = 0.01;
const RULES = [['early', '09:30 前，我不下單', '越南 08:30'], ['plan', '沒寫在計畫裡的，我不做', ''], ['afterwin', '昨天賺錢的股票，今天不做', ''], ['touch', '碰過漲停的，整天不放空，打開了也不放空', ''], ['mkt', '大盤漲 1% 不放空，跌 1% 不買進', '試行'], ['cond', '成交後，馬上掛 3% 停損單', ''], ['stop', '碰到停損就出場，不再等等', ''], ['flat', '多空不明，不當沖', '前一晚費半不到 ±1.5%'], ['gap', '開盤已跌超過 2%，不追空', '試行'], ['back', '站回開盤價就回補，不抱到收盤', '試行'], ['rest', '連續 3 天虧損，隔天不交易', '試行']];
// v1.9.15 第 8 條從 12/29 開始算（試行）；之前的日子還是 7 條
// v1.9.27 第 9～11 條從 2027-01-01 開始算（試行）
const FLAT0 = '2026-12-29', NEW0 = '2027-01-01', NEWK = ['gap', 'back', 'rest'], rulesOf = d => RULES.filter(r => (r[0] !== 'flat' || d >= FLAT0) && (!NEWK.includes(r[0]) || d >= NEW0)), isDay = e => !!e.d1 && e.d1 === e.d0;
const GAP = 0.02, mins = s => +s.slice(0, 2) * 60 + +s.slice(3, 5), plus = (s, k) => { const v = mins(s) + k; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); };
const hm = s => String(s || '').slice(0, 5), sum = a => a.reduce((x, y) => x + y, 0), tot = A => ({ n: A.length, win: A.filter(x => x.p > 0).length, p: sum(A.map(x => x.p)) });
const isSell = k => /賣/.test(k), openF = e => e.F.filter(f => isSell(f.kind) === (e.dir === 'short'));
// 進場那一刻的漲跌：用進場時間之前最後一根 5 分 K
const at = (bars, t) => { const b = (bars || []).filter(x => x[0] < t).pop(); return b ? b[4] : null; };
/* 每一筆補上：tu＝放空前已碰過漲停；m5＝大盤方向不對（true／false／null 沒資料）
 * c：{ ref(t,d), barsOf(t,d), prevTd(d), mix(d) } */
function tag(E, c) {
  E.forEach(e => { e.mx = c.mix ? c.mix(e.d0) : null; const o = openF(e), r = e.t !== '0053' ? c.ref(e.t, e.d0) : null; e.tu = e.dir === 'short' && e.t !== '0053' ? null : false;
    if (e.dir === 'short' && r) { const lu = TLA.limUp(r) - 0.001; if (o.some(f => +f.price >= lu)) e.tu = true; else { const S = o.map(f => { const it = c.barsOf(e.t, f.date), t = hm(f.time); return it && it.bars && it.bars.length > 5 && t ? it.bars.some(b => b[0].slice(0, 4) + (b[0][4] >= '5' ? '5' : '0') < t && +b[0].slice(0, 2) * 60 + +b[0].slice(3, 5) + 5 <= +t.slice(0, 2) * 60 + +t.slice(3, 5) && b[2] >= lu) : null; }); e.tu = S.includes(true) ? true : S.includes(null) ? null : false; } }
    const f = o[0], t = hm(f && f.time), z = ['0053', '^TWII'].map(k => { const it = c.barsOf(k, e.d0), p = t && it ? at(it.bars, t) : null, y = k === '0053' ? c.ref('0053', e.d0) : ((c.barsOf(k, c.prevTd(e.d0)) || {}).bars || []).slice(-1).map(b => b[4])[0]; return p && y ? p / y - 1 : null; });
    // v1.9.27 gp＝放空成交價比昨收低超過 2%（開低追空）；bk＝當沖時站回開盤價（買進是跌破）後超過 15 分鐘才出場
    e.gp = e.dir !== 'short' || e.t === '0053' ? false : r && f ? +f.price < r * (1 - GAP) : null;
    if (!isDay(e)) e.bk = false; else { const it = c.barsOf(e.t, e.d0), B = it && it.bars, x = e.F.filter(g => isSell(g.kind) !== (e.dir === 'short')).map(g => hm(g.time)).filter(Boolean).sort().pop();
      if (!B || B.length < 6 || !t || !x) e.bk = null; else { const o0 = B[0][1], h = B.find(b => b[0] >= '09:00' && mins(b[0]) + 5 > mins(t) && (e.dir === 'short' ? b[4] > o0 : b[4] < o0));
        e.bk = !!h && mins(x) > mins(plus(h[0], 5)) + 15; e.bkAt = h ? plus(h[0], 5) : null; e.bkO = o0; } }
    e.mk = z; const bad = z.map(v => v == null ? null : e.dir === 'short' ? v >= M1 : v <= -M1); e.m5 = bad.includes(true) ? true : bad.every(v => v == null) ? null : false; });
  return E;
}
/* c：{ past, E（App 的單，已 tag）, groups（對帳單＋之後）, hi(t,d), ref(t,d), afterwin, cmp, base } */
function stats(c) {
  const o = {}, done = c.E.filter(e => e.d1), seen = {}, A = [];
  (c.past || []).forEach(x => { if (x.forced) return; const t = x.entries && x.entries[0] && x.entries[0][0]; if (x.earlyFlag || (t && t < '09:30')) { A.push({ p: x.pnl }); seen[x.date + '|' + x.t] = 1; } });
  done.forEach(e => { const f = openF(e)[0], t = hm(f && f.time); if (t && t < '09:30' && !seen[e.d0 + '|' + e.t]) A.push({ p: e.pnl }); }); o.early = tot(A);
  o.plan = tot(done.filter(e => e.V.includes('noplan') || e.V.includes('late')).map(e => ({ p: e.pnl })));
  const w = c.afterwin; if (w) o.afterwin = { n: w.n, win: w.n - w.bad, p: w.p };
  const G = {}; (c.groups || []).forEach(g => { if (g.dir !== 'S' || g.t === '0053' || !/當沖|買不回/.test(g.cat)) return; const h = c.hi(g.t, g.d), r = c.ref(g.t, g.d); if (!h || !r || h < TLA.limUp(r) - 0.001) return; const k = g.d + '|' + g.t; G[k] = (G[k] || 0) + g.p; }); o.touch = tot(Object.values(G).map(p => ({ p }))); o.touchL = Object.keys(G).sort().map(k => ({ k, p: G[k] }));
  const DT = (c.groups || []).filter(g => g.cat === '當沖' && g.p && c.mix && c.mix(g.d) != null); o.flat = tot(DT.filter(g => c.mix(g.d))); o.flatO = tot(DT.filter(g => !c.mix(g.d)));
  const b = c.base, L = b ? done.filter(e => e.d0 > b.to && e.dir === 'short' && e.m5).map(e => ({ p: e.pnl })) : []; if (b && b.mkt) { const z = tot(L); o.mkt = { n: b.mkt.n + z.n, win: b.mkt.win + z.win, p: b.mkt.p + z.p }; } if (b && b.rs) o.rs = b.rs;
  if (c.cmp && c.cmp.top.length) { const T = c.cmp.top, x = T.reduce((m, y) => y.act < m.act ? y : m), up = T.filter(y => y.diff > 0), dn = T.filter(y => y.diff < 0); o.cond = { act: x.act, rule: x.rule, d: x.d, t: x.t }; o.stop = { n: T.length, up: up.length, upP: sum(up.map(y => y.diff)), dn: dn.length, dnP: -sum(dn.map(y => y.diff)), net: c.cmp.gain, over: c.cmp.overGain, day: c.cmp.dayGain }; }
  // v1.9.27 第 9、10 條：App 裡的單；第 11 條：連續 3 天虧損後那一天的損益（對帳單＋之後，每天加總）
  o.gap = tot(done.filter(e => e.gp).map(e => ({ p: e.pnl }))); o.back = tot(done.filter(e => e.bk).map(e => ({ p: e.pnl })));
  if (c.cal) { const D = {}; (c.groups || []).forEach(g => { if (g.p) D[g.d] = (D[g.d] || 0) + g.p; }); const cal = c.cal, R = []; for (let i = 3; i < cal.length; i++) if (D[cal[i]] && [1, 2, 3].every(k => D[cal[i - k]] < 0)) R.push({ p: D[cal[i]] }); o.rest = tot(R); }
  return o;
}
// v1.9.27 連續 3 個交易日都虧損（沒交易的日子不算虧損）→ 這一天不交易。dayTot(d)＝那天全部損益
function restDay(d, cal, dayTot) { const i = cal.indexOf(d), P = i < 0 ? cal.filter(x => x < d).slice(-3) : cal.slice(Math.max(0, i - 3), i); return P.length === 3 && P.every(x => dayTot(x) < 0); }
/* 一天守了幾條：true 守住、false 沒守、null 沒資料。沒交易＝全部守住。condOk＝有按「停損單掛好了」 */
function dayScore(d, E, condOk, rest) {
  const A = E.filter(e => e.d0 === d), H = E.filter(e => e.d0 <= d && (!e.d1 || e.d1 >= d)), v = f => { const z = A.map(f); return z.includes(false) ? false : z.includes(null) ? null : true; }, not = k => e => !e.V.includes(k);
  const R = { early: v(not('early')), plan: v(e => not('noplan')(e) && not('late')(e)), afterwin: v(not('afterwin')), touch: v(e => e.tu == null ? null : !e.tu), mkt: v(e => e.m5 == null ? null : !e.m5), cond: !A.length || !!condOk, flat: v(e => !isDay(e) ? true : e.mx == null ? null : !e.mx), gap: v(e => e.gp == null ? null : !e.gp), back: v(e => e.bk == null ? null : !e.bk), rest: !A.length || !rest };
  const z = H.map(e => e.obey === false && (!e.touch || e.touch.d === d) ? false : e.obey == null && A.includes(e) ? null : true); R.stop = z.includes(false) ? false : z.includes(null) ? null : true;
  const K = rulesOf(d).map(r => r[0]); Object.keys(R).forEach(k => { if (!K.includes(k)) delete R[k]; }); const L = K.map(k => R[k]); return { d, R, of: L.length, ok: L.filter(x => x === true).length, bad: L.filter(x => x === false).length, unk: L.filter(x => x == null).length, n: A.length };
}
function streak(S) { let n = 0; for (let i = S.length - 1; i >= 0; i--) { if (S[i].ok < (S[i].of || 7)) break; n++; } return n; }
// 3% 停損試用：當沖、留倉分開數；沒守停損或碰漲停還放空＝破例
function trial(E, from) {
  const A = E.filter(e => e.d0 >= (from || FROM)), D = A.filter(e => e.d1 && e.obey != null), B = A.filter(e => e.obey === false || e.tu === true); return { n: D.length, day: D.filter(e => e.d0 === e.d1).length, over: D.filter(e => e.d0 !== e.d1).length, bad: B.length, B, wait: A.filter(e => e.d1 && e.obey == null).length };
}
/* 近 20 日交易點：L＝[{ d 進場日, t, dir, price, p, over, cost, prevWin }]；標 1 賺錢隔天 2 貼近漲停放空 3 留倉沒停損（只標賠錢的） */
function marks(L, c) {
  return L.map(x => { const r = c.ref(x.t, x.d), h = c.hi(x.t, x.d), lu = r ? TLA.limUp(r) : null, T = []; if (x.p < 0) { if (x.prevWin) T.push(1); if (x.dir === 'S' && lu && (x.price >= lu * (1 - NEAR) || (h && h >= lu - 0.001))) T.push(2); if (x.over && x.cost && x.p < -0.035 * x.cost) T.push(3); } return { ...x, T }; });
}
function monthly(E) {
  const M = {}; E.filter(e => e.d1).forEach(e => { const k = e.d1.slice(0, 7); (M[k] = M[k] || []).push(e); });
  return Object.keys(M).sort().reverse().map(m => { const A = M[m], V = A.filter(e => e.V.length), K = A.filter(e => !e.V.length), s = B => ({ n: B.length, win: B.filter(e => e.pnl > 0).length, p: sum(B.map(e => e.pnl)) }), w = A.reduce((a, e) => e.pnl < (a ? a.pnl : 0) ? e : a, null); return { m, n: A.length, keep: K.length / A.length, tmp: A.filter(e => e.V.includes('noplan')).length, V: s(V), K: s(K), worst: w }; });
}
// v1.9.15 同一種錯，這個月和上個月各幾次
function repeat(E, keys, day) { const m = day.slice(0, 7), p = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 2, 1)).toISOString().slice(0, 7), c = (k, x) => E.filter(e => e.d0.slice(0, 7) === x && e.V.includes(k)).length; return { m, p, L: keys.map(k => ({ k, now: c(k, m), prev: c(k, p) })).filter(x => x.now || x.prev).sort((a, b) => b.now - a.now || b.prev - a.prev) }; }
// v1.9.17 規則 ⑧ 檢討：前一晚費半分六組，自己的當沖放空、買進各賺賠多少（買賣方向查不到的另外算）
const SOXB = [['漲 3% 以上', v => v >= 0.03], ['漲 1.5～3%', v => v >= 0.015 && v < 0.03], ['漲 0～1.5%', v => v >= 0 && v < 0.015], ['跌 0～1.5%', v => v < 0 && v > -0.015], ['跌 1.5～3%', v => v <= -0.015 && v > -0.03], ['跌 3% 以上', v => v <= -0.03]];
function soxBins(groups, sox) {
  const z = () => ({ n: 0, win: 0, p: 0 }), R = SOXB.map(([k, f], i) => ({ k, f, flat: i === 2 || i === 3, S: z(), L: z() })), un = z(), off = z(), add = (o, p) => { o.n++; if (p > 0) o.win++; o.p += p; };
  (groups || []).filter(g => g.cat === '當沖' && g.p).forEach(g => { const v = sox(g.d); if (v == null) return add(off, g.p); const x = Math.round(v * 1e6) / 1e6, r = R.find(b => b.f(x)); if (g.dir === 'S') add(r.S, g.p); else if (g.dir === 'L') add(r.L, g.p); else add(un, g.p); });
  return { R: R.map(({ f, ...o }) => o), un, off };
}
// v1.9.19 每個進場理由的輸贏：一筆勾幾個理由就算幾次，所以不同理由的金額不能相加
function reasonStats(rows, skip) {
  const G = {}; (rows || []).forEach(x => [...new Set(x.rs)].filter(r => !(skip || []).includes(r)).forEach(r => { const g = G[r] = G[r] || { r, n: 0, win: 0, p: 0, wp: 0, lp: 0, ln: 0 }; g.n++; g.p += x.p; if (x.p > 0) { g.win++; g.wp += x.p; } else if (x.p < 0) { g.ln++; g.lp += x.p; } }));
  return Object.values(G).map(g => ({ r: g.r, n: g.n, win: g.win, p: g.p, aw: g.win ? g.wp / g.win : null, al: g.ln ? g.lp / g.ln : null })).sort((a, b) => a.p - b.p);
}
const api = { reasonStats, soxBins, RULES, FROM, FLAT0, NEW0, GAP, restDay, rulesOf, isDay, repeat, tag, stats, dayScore, streak, trial, marks, monthly, openF };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLD = api;
})(this);
