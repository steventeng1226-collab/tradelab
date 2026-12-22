/* TradeLab 分析 v1.2.0：漲跌停標記、進場時段／盤型分析、持股漲停後怎麼賣、大戶籌碼（純計算，node 可測） */
(function (root) {
'use strict';
// 歷史統計（2015/06～2026/12/18，國巨＋華新科＋禾伸堂，依實際股價與 ±10% 漲跌幅）
const LIMIT_STATS = {
  up: { n: 188, gapUp: 0.707, flat: 0.096, gapDown: 0.197, fadeAfterGapUp: 0.586, chaseWin: 0.399, chaseAvg: -0.0049, sellOpen: 0.0194, sellClose: 0.0142, worstGap: -0.066 },
  dn: { n: 82, gapDown: 0.463, flat: 0.024, gapUp: 0.512, bigGap: 0.232, again: 0.207 }
};
const tick = p => p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
const r2 = x => Math.round(x * 100) / 100;
function limUp(ref) { const x = ref * 1.1, t = tick(x); return r2(Math.floor(x / t + 1e-9) * t); }
function limDn(ref) { const x = ref * 0.9, t = tick(x); return r2(Math.ceil(x / t - 1e-9) * t); }
// ref：前一日收盤（已依除權事件調整）
function limitFlag(close, ref) {
  if (close == null || !ref) return null;
  if (close >= limUp(ref) - 1e-6) return 'up';
  if (close <= limDn(ref) + 1e-6) return 'dn';
  return null;
}
// 時段
const BUCKETS = [['09:00', '09:30', '09:00–09:30'], ['09:30', '10:00', '09:30–10:00'], ['10:00', '11:00', '10:00–11:00'], ['11:00', '13:25', '11:00–13:25'], ['13:25', '13:31', '收盤前 13:25–13:30']];
function bucket(time) { const hm = String(time || '').slice(0, 5); const b = BUCKETS.find(x => hm >= x[0] && hm < x[1]); return b ? b[2] : '其他'; }
function dayType(o, c, ref) {
  if (o == null || c == null || !ref) return null;
  const g = o > ref ? '開高' : o < ref ? '開低' : '平開', m = c > o ? '走高' : c < o ? '走低' : '平收';
  return g === '平開' ? '平開' + m : g + m;
}
/* 進場分析
 * fills：D 實際帳本的成交（含 status、blocked）；ctx：{ px(t,d,k) 原始價 o/h/l/c, ref(t,d) 前日收盤, next(d) 下一交易日, intra(t,d) 5 分 K 列 }
 */
function entries(fills, ctx) {
  const out = [];
  for (const f of fills) {
    if (f.blocked || (f.status !== 'ok' && f.status !== 'late')) continue;
    const side = ['現買', '資買'].includes(f.kind) ? 1 : -1, d = f.date, t = f.t, p = +f.price;
    const o = ctx.px(t, d, 'o'), h = ctx.px(t, d, 'h'), l = ctx.px(t, d, 'l'), c = ctx.px(t, d, 'c'), ref = ctx.ref(t, d), n = ctx.next(d), cn = n ? ctx.px(t, n, 'c') : null;
    const e = { id: f.id, t, d, time: f.time, dir: side > 0 ? 'long' : 'short', price: p, shares: +f.shares, bucket: bucket(f.time),
      ret: c != null ? side * (c / p - 1) : null, retNext: cn != null ? side * (cn / p - 1) : null, type: dayType(o, c, ref),
      pos: h != null && l != null && h > l ? (p - l) / (h - l) : null, limitPrev: ctx.limitPrev ? ctx.limitPrev(t, d) : null };
    const it = ctx.intra ? ctx.intra(t, d) : null;
    if (it) {
      if (it.vwap) e.vwapEdge = side > 0 ? (it.vwap - p) / p : (p - it.vwap) / p;
      const hm = String(f.time).slice(0, 5), after = (it.bars || []).filter(b => b[0] >= hm.slice(0, 4) + (+hm[4] >= 5 ? '5' : '0'));
      if (after.length) e.mae = side > 0 ? Math.min(...after.map(b => b[3])) / p - 1 : p / Math.max(...after.map(b => b[2])) - 1;
    }
    out.push(e);
  }
  return out;
}
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
function group(E, key) {
  const g = {};
  for (const e of E) { const k = key(e); if (k == null) continue; (g[k] = g[k] || []).push(e); }
  return Object.entries(g).map(([k, a]) => { const r = a.filter(x => x.ret != null), rn = a.filter(x => x.retNext != null);
    return { k, n: a.length, win: r.length ? r.filter(x => x.ret > 0).length / r.length : null, avg: mean(r.map(x => x.ret)), winNext: rn.length ? rn.filter(x => x.retNext > 0).length / rn.length : null, few: a.length < 10 }; });
}
function timeStats(E) {
  const order = BUCKETS.map(b => b[2]).concat(['其他']);
  const byBucket = group(E, e => e.bucket).sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
  const byType = group(E, e => e.type ? (e.dir === 'long' ? '做多・' : '放空・') + e.type : null).sort((a, b) => b.n - a.n);
  // 被誘多：10:00 前做多、當天開高走低；被誘空：10:00 前放空、當天開低走高
  const trapped = E.filter(e => String(e.time) < '10:00' && ((e.dir === 'long' && e.type === '開高走低') || (e.dir === 'short' && e.type === '開低走高')));
  const highBuy = E.filter(e => e.pos != null && e.dir === 'long' && e.pos >= 0.8), lowShort = E.filter(e => e.pos != null && e.dir === 'short' && e.pos <= 0.2);
  const vw = E.filter(e => e.vwapEdge != null), mae = E.filter(e => e.mae != null), lim = E.filter(e => e.limitPrev === 'up' && e.dir === 'long');
  return { n: E.length, byBucket, byType, trapped: { n: trapped.length, avg: mean(trapped.filter(x => x.ret != null).map(x => x.ret)) },
    highBuy: { n: highBuy.length, avg: mean(highBuy.filter(x => x.ret != null).map(x => x.ret)) }, lowShort: { n: lowShort.length, avg: mean(lowShort.filter(x => x.ret != null).map(x => x.ret)) },
    vwap: { n: vw.length, better: vw.filter(x => x.vwapEdge > 0).length, avg: mean(vw.map(x => x.vwapEdge)) }, mae: { n: mae.length, avg: mean(mae.map(x => x.mae)), worst: mae.length ? Math.min(...mae.map(x => x.mae)) : null },
    chaseAfterLimit: { n: lim.length, win: lim.filter(x => x.ret != null).length ? lim.filter(x => x.ret > 0).length / lim.filter(x => x.ret != null).length : null } };
}
/* 持股收漲停後，隔天怎麼賣：跟「隔天開盤賣」比較
 * fills：已排除擋下／作廢的真實成交；days：交易日；ctx 同上
 */
function limitExits(fills, days, ctx) {
  const F = fills.filter(f => !f.blocked && !f.void).slice().sort((a, b) => (a.date + a.time) < (b.date + b.time) ? -1 : 1);
  const pos = {}, ev = []; let i = 0;
  for (let k = 0; k < days.length; k++) {
    const d = days[k];
    while (i < F.length && F[i].date <= d) { const f = F[i++], s = ['現買', '資買', '券買'].includes(f.kind) ? 1 : -1; pos[f.t] = (pos[f.t] || 0) + s * f.shares; }
    for (const t in pos) {
      if (pos[t] <= 0 || !days[k + 1] || ctx.limitPrev(t, days[k + 1]) !== 'up') continue;
      const n = days[k + 1], o = ctx.px(t, n, 'o'), c = ctx.px(t, n, 'c'), lim = ctx.px(t, d, 'c');
      const sells = F.filter(f => f.date === n && f.t === t && ['現賣', '資賣'].includes(f.kind));
      const sh = sells.reduce((s, f) => s + f.shares, 0), avg = sh ? sells.reduce((s, f) => s + f.price * f.shares, 0) / sh : null;
      ev.push({ t, d, n, held: pos[t], limit: lim, open: o, close: c, sold: sh, avg, vsOpen: avg != null && o ? avg / o - 1 : null, vsLimit: avg != null && lim ? avg / lim - 1 : null,
        openVsLimit: o && lim ? o / lim - 1 : null, closeVsLimit: c && lim ? c / lim - 1 : null });
    }
  }
  const sold = ev.filter(e => e.sold > 0);
  return { events: ev, n: ev.length, sold: sold.length, kept: ev.length - sold.length, avgVsOpen: mean(sold.map(e => e.vsOpen)), avgVsLimit: mean(sold.map(e => e.vsLimit)) };
}
// 大戶籌碼：每檔最新一週與 4 週前比較；大戶降＋股東增 → 標記
function holders(rows) {
  const by = {};
  for (const r of rows || []) (by[r.t] = by[r.t] || []).push(r);
  return Object.entries(by).map(([t, a]) => {
    a.sort((x, y) => x.date < y.date ? -1 : 1);
    const L = a[a.length - 1], P = a[Math.max(0, a.length - 5)], W = a[a.length - 2] || null;
    const d400 = L.p400 - P.p400, d1000 = L.p1000 - P.p1000, dPeople = L.people - P.people;
    return { t, date: L.date, from: P.date, weeks: a.length, p400: L.p400, p1000: L.p1000, people: L.people, d400, d1000, dPeople,
      w400: W ? L.p400 - W.p400 : null, wPeople: W ? L.people - W.people : null, spread: a.length > 1 && d400 < 0 && dPeople > 0, series: a.slice(-52) };
  });
}
// v1.4.0 前一天三檔中最弱、當天大盤又開低：開盤放空、收盤回補（2018/1～2026/12/18，已扣手續費 5 折和當沖稅，未含滑價）[次數, 勝率, 平均]
const WEAK_STATS = { '2327': [289, 0.488, -0.0003], '2492': [310, 0.506, 0.0005], '3026': [284, 0.426, -0.0023] };
const api = { WEAK_STATS, LIMIT_STATS, limUp, limDn, limitFlag, bucket, dayType, entries, timeStats, limitExits, holders, BUCKETS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLA = api;
})(this);
