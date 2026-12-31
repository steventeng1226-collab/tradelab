/* TradeLab 先賣後買總表、停損計算 v1.6.0（純計算，前端與 node 測試共用，不碰畫面）
 * - 實際損益：以券商實際數字或 D 組帳本為準（已扣手續費和稅）
 * - 盤中最大虧損：5 分 K 估算的帳面虧損，未扣費用；進場那根 K 只看收盤價，之後看最高／最低
 * - 舊紀錄（D_Past）放在試算表，不寫在程式裡
 */
(function (root) {
'use strict';
const BUY = ['現買', '資買', '券買'], side = k => BUY.includes(k) ? 1 : -1;
const COST = { fee: 0.001425, dt: 0.0015, tax: 0.003 };
const hm = t => String(t || '').slice(0, 5);
const mins = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] - 540 : null; };

/* 單檔當天的帳面損益路徑。fills：[{time, side, price, shares}]；bars：[[HH:MM, 開, 高, 低, 收, 量]]；start：昨日留倉股數；ref：前一日收盤 */
function path(fills, bars, start, ref) {
  const F = fills.slice().sort((a, b) => a.time < b.time ? -1 : 1), out = [];
  let cash = -(start || 0) * (ref || 0), sh = start || 0, i = 0;
  const take = f => { cash -= f.side * f.price * f.shares; sh += f.side * f.shares; };
  (bars || []).forEach((b, j) => {
    const t0 = b[0], t1 = j + 1 < bars.length ? bars[j + 1][0] : '99:99';
    while (i < F.length && hm(F[i].time) < t0) take(F[i++]);
    let worst = sh > 0 ? cash + sh * b[3] : sh < 0 ? cash + sh * b[2] : cash;   // 進到這根 K 之前就有的部位：用最不利價
    let moved = false; while (i < F.length && hm(F[i].time) < t1 && t1 !== '99:99') { take(F[i++]); moved = true; }
    if (moved) worst = Math.min(worst, cash + sh * b[4]);
    out.push([t0, worst, sh]);
  });
  while (i < F.length) take(F[i++]);
  out.push(['13:30', cash + (sh && bars && bars.length ? sh * bars[bars.length - 1][4] : 0), sh]);
  return out;
}
const minOf = p => p.reduce((m, x) => x[1] < m[1] ? x : m, ['', 0, 0]);

// 從帳本找「先賣後買」：同一天、同一檔，由空手（或原本就是空單）賣出開倉，當天又買回
function fromLedger(L, names) {
  const g = {};
  for (const f of L.fills) { if (f.blocked) continue; (g[f.date + '|' + f.t] = g[f.date + '|' + f.t] || []).push(f); }
  const rows = [];
  for (const k of Object.keys(g)) {
    const a = g[k].slice().sort((x, y) => (x.time || '') < (y.time || '') ? -1 : 1), sells = a.filter(f => side(f.kind) < 0 && f.status !== 'exit'), covers = a.filter(f => side(f.kind) > 0 && f.status === 'exit');
    if (!sells.length || !covers.length || covers[covers.length - 1].time < sells[0].time) continue;
    const [date, t] = k.split('|');
    rows.push({ id: k, date, t, name: names[t], src: 'app', forced: null, est: false, pnl: covers.reduce((s, f) => s + f.realized, 0), entries: sells.map(f => [hm(f.time), +f.price, +f.shares]), exits: covers.map(f => [hm(f.time), +f.price, +f.shares]), worst: null, note: '' });
  }
  // 現賣後當天沒買回、之後才買回：算「買不回來」，記在賣出那天（券賣可以合法留倉，不算）
  const by = {}; rows.forEach(r => { by[r.id] = r; });
  const carry = {};
  for (const f of L.fills) {
    if (f.blocked) continue; const s = side(f.kind), c = carry[f.t];
    if (s < 0 && f.kind === '現賣' && f.status !== 'exit') { if (c && c.date === f.date) { c.left += +f.shares; c.e.push(f); } else if (!c || !c.left) carry[f.t] = { date: f.date, left: +f.shares, e: [f] }; }
    else if (s > 0 && f.status === 'exit' && c && c.left > 0) {
      const q = Math.min(c.left, +f.shares), id = c.date + '|' + f.t; c.left -= +f.shares; if (f.date === c.date) continue;
      let r = by[id]; if (!r) { r = by[id] = { id, date: c.date, t: f.t, name: names[f.t], src: 'app', est: false, pnl: 0, entries: c.e.map(x => [hm(x.time), +x.price, +x.shares]), exits: [], worst: null, note: '' }; rows.push(r); }
      r.pnl += f.realized * q / +f.shares; r.forced = r.forced || [f.date, +f.price];
    }
  }
  return rows;
}
// 合併舊紀錄與 App 帳本：同日同檔以 App 帳本為準，不會重複計算
function merge(past, live) {
  const by = {}; for (const r of past || []) by[r.id] = r; for (const r of live || []) by[r.id] = { ...(by[r.id] || {}), ...r, worst: (by[r.id] || {}).worst ?? null, curve: (by[r.id] || {}).curve || null };
  return Object.values(by).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}
// 補上張數、均價、盤中最大虧損（有 5 分 K 就重算，沒有就用紀錄值）
function enrich(rows, barsOf, refOf, limit) {
  return rows.map(r => {
    const q = a => a.reduce((s, x) => s + x[2], 0), avg = a => q(a) ? a.reduce((s, x) => s + x[1] * x[2], 0) / q(a) : null;
    const o = { ...r, sold: q(r.entries), covered: q(r.exits), avgIn: avg(r.entries), avgOut: avg(r.exits), first: r.entries[0] ? r.entries[0][0] : '', kept: q(r.entries) - q(r.exits) };
    o.early = r.earlyFlag || (!!o.first && o.first < '09:30'); o.noTime = !o.first; if (o.avgOut == null && r.forced) o.avgOut = r.forced[1];
    const it = barsOf ? barsOf(r.t, r.date) : null; o.ref = r.ref || (refOf ? refOf(r.t, r.date) : null);
    if (r.forced && it && it.bars && it.bars.length > 5) {   // 沒買回來：盤中虧損沒有意義，只推算最早碰到賣出價的時段
      o.bars = it.bars; const h = o.noTime ? it.bars.find(b => b[2] >= o.avgIn - 0.26) : null; o.touch = h ? h[0] : null;
    } else if (!r.forced && it && it.bars && it.bars.length > 5) {
      const F = r.entries.map(e => ({ time: e[0], side: -1, price: e[1], shares: e[2] })).concat(r.exits.map(e => ({ time: e[0], side: 1, price: e[1], shares: e[2] })));
      const p = path(F, it.bars, 0, 0), w = minOf(p); o.worst = w[1]; o.worstAt = w[0]; o.bars = it.bars; o.fromBars = true;
      const hit = limit ? p.find(x => x[1] <= -limit) : null; o.hitAt = hit ? hit[0] : null;
    }
    o.over = !limit ? null : r.forced ? r.pnl <= -limit : o.worst != null ? o.worst <= -limit : null;
    return o;
  });
}
function summary(rows) {
  const sum = a => a.reduce((s, r) => s + r.pnl, 0), w = rows.filter(r => r.worst != null), early = rows.filter(r => r.early), fc = rows.filter(r => r.forced);
  return { n: rows.length, total: sum(rows), est: rows.some(r => r.est), lose: rows.filter(r => r.pnl < 0).length, worst: w.length ? w.reduce((m, r) => r.worst < m.worst ? r : m) : null,
    worstN: rows.filter(r => r.over != null).length, forced: { n: fc.length, total: sum(fc), last: fc.reduce((m, r) => !m || r.date > m.date ? r : m, null), rows: fc }, over: rows.filter(r => r.over).length, early: { n: early.length, total: sum(early), known: rows.filter(r => !r.noTime).length }, last: rows[0] || null };
}
/* 某一天全部標的合計（含昨日留倉，以昨收起算）：盤中最差、幾點碰到每日上限、碰到之後還有沒有再進場 */
function dayRisk(L, date, barsOf, refOf, limit) {
  const T = {}, prev = {};
  for (const f of L.fills) { if (f.blocked) continue; const s = side(f.kind) * f.shares; if (f.date < date) prev[f.t] = (prev[f.t] || 0) + s; else if (f.date === date) (T[f.t] = T[f.t] || []).push({ time: f.time || '', side: side(f.kind), price: +f.price, shares: +f.shares, opens: f.status !== 'exit' }); }
  const ts = [...new Set(Object.keys(T).concat(Object.keys(prev).filter(t => prev[t])))]; if (!ts.length) return null;
  const P = {}; for (const t of ts) { const it = barsOf(t, date); if (!it || !it.bars || it.bars.length < 6) return { date, missing: true }; P[t] = path(T[t] || [], it.bars, prev[t] || 0, refOf(t, date) || it.bars[0][1]); }
  const times = [...new Set(ts.flatMap(t => P[t].map(x => x[0])))].sort(), cur = {}; let worst = ['', 0], hit = null, end = 0;
  for (const x of times) { let s = 0; for (const t of ts) { const q = P[t].find(y => y[0] === x); if (q) cur[t] = q[1]; s += cur[t] || 0; } if (s < worst[1]) worst = [x, s]; if (!hit && s <= -limit) hit = x; end = s; }
  const after = hit ? ts.flatMap(t => T[t] || []).filter(f => f.opens && hm(f.time) > hit).length : 0;
  return { date, worst: worst[1], worstAt: worst[0], hitAt: hit, after, end };
}
// 每日上限：調高要到下一個交易日才生效
function limitNow(cfg, today) {
  const base = cfg && cfg.dayLossLimit !== '' && cfg.dayLossLimit != null ? +cfg.dayLossLimit : 50000, nx = cfg && cfg.dayLossNext ? +cfg.dayLossNext : 0, from = cfg && cfg.dayLossFrom ? String(cfg.dayLossFrom).replace(/^'/, '').slice(0, 10) : '';
  return nx && from && today >= from ? { limit: nx, next: 0, from: '' } : { limit: base, next: nx && from ? nx : 0, from };
}
// 張數試算：每張停損會虧多少（含手續費與稅）、每日上限內最多幾張、碰到漲跌停會虧多少
const STOP = 0.03;   // v1.6.0：當沖 3%、留倉 3%
const tick = p => p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
// 停損價：照升降單位取「比較緊」的那一檔（買進往上取、放空往下取）
function stopPrice(dir, entry, pct) {
  if (!(entry > 0)) return null; const p = pct || STOP, x = entry * (dir === 'short' ? 1 + p : 1 - p), t = tick(x);
  return Math.round((dir === 'short' ? Math.floor(x / t + 1e-6) : Math.ceil(x / t - 1e-6)) * t * 100) / 100;
}
// v1.9.16 賺 3% 的價位：檔位取「真的有到 3%」的那一格
function tpPrice(dir, entry, pct) { if (!(entry > 0)) return null; const p = pct || STOP, x = entry * (dir === 'short' ? 1 - p : 1 + p), t = tick(x); return Math.round((dir === 'short' ? Math.floor(x / t + 1e-6) : Math.ceil(x / t - 1e-6)) * t * 100) / 100; }
const tighter = (dir, a, b) => a == null ? b : b == null ? a : dir === 'short' ? Math.min(a, b) : Math.max(a, b);
function sizing({ dir, entry, stop, limit, lots, disc, extreme, mode, etf }) {
  if (!(entry > 0) || !(stop > 0)) return null;
  const s = dir === 'short' ? 1 : -1, gap = s * (stop - entry); if (gap <= 0) return { bad: true };
  const f = COST.fee * (disc || 0.5), per = (x) => { const sell = dir === 'short' ? entry : x, buy = dir === 'short' ? x : entry; return s * (x - entry) * 1000 + (sell + buy) * 1000 * f + sell * 1000 * (etf ? 0.001 : mode === 'day' ? COST.dt : mode === 'over' ? COST.tax + (dir === 'short' ? 0.0008 : 0) : dir === 'short' ? COST.dt : COST.tax); };
  const one = per(stop), max = Math.floor(limit / one);
  return { perLot: one, max, loss: one * lots, over: one * lots > limit, extremeLoss: extreme ? per(extreme) * lots : null };
}
// v1.9.14 想賺多少 → 要補在（賣在）哪個價：items＝[{dir,entry,lots,mode,etf}]；兩檔一起時，用同樣的漲跌幅
function gainAt(o, x, disc) { const s = o.dir === 'short' ? 1 : -1, f = COST.fee * (disc || 0.5), sell = o.dir === 'short' ? o.entry : x, buy = o.dir === 'short' ? x : o.entry; return (s * (o.entry - x) - (sell + buy) * f - sell * (o.etf ? 0.001 : o.mode === 'day' ? COST.dt : COST.tax + (o.dir === 'short' ? 0.0008 : 0))) * 1000 * o.lots; }
function goal(items, amount, disc) {
  const I = (items || []).filter(o => o.entry > 0 && o.lots > 0); if (!I.length || !(amount > 0)) return null;
  const at = (o, r) => { const x = o.entry * (o.dir === 'short' ? 1 - r : 1 + r), t = tick(x); return Math.round((o.dir === 'short' ? Math.floor(x / t + 1e-6) : Math.ceil(x / t - 1e-6)) * t * 100) / 100; };
  const find = L => { for (let r = 0.0005; r < 0.6; r += 0.0005) { const p = L.map(o => at(o, r)), g = L.reduce((a, o, i) => a + gainAt(o, p[i], disc), 0); if (g >= amount) return { p, g, move: L.map((o, i) => Math.abs(p[i] / o.entry - 1)) }; } return null; };
  const all = find(I), loss = I.reduce((a, o) => a - gainAt(o, stopPrice(o.dir, o.entry), disc), 0); return all && { ...all, loss, need: loss / (loss + all.g), one: I.length > 1 ? I.map(o => (find([o]) || { p: [null] }).p[0]) : [] };
}
// 理由失效檢查：昨收、停損價這兩種可以用 5 分 K 自動檢查（看每根 K 的收盤價，從進場那根的下一根開始）
// v1.9.26：再加「大盤翻紅／翻黑」（用加權 5 分 K 和前一天收盤 ix）和「創當天新高／新低」（進場後超過進場前的最高／最低）
function invalCheck({ dir, inval, stop, bars, ref, entry, exits, ix }) {
  const iv = inval || '', mk = /大盤/.test(iv), nh = /新高|新低/.test(iv), B = mk ? ix && ix.bars : bars;
  const level = mk ? ix && ix.ref : /昨收/.test(iv) ? ref : /停損/.test(iv) ? stop : nh ? -1 : null;
  if (!level || !entry || !B || B.length < 6) return null;
  const e = hm(entry), i0 = B.findIndex((b, i) => e >= b[0] && (i + 1 >= B.length || e < B[i + 1][0])), end = (exits || []).map(hm).sort().pop() || null;
  let hit;
  if (nh) { const pre = B.slice(0, Math.max(0, i0) + 1), hi = Math.max(...pre.map(b => b[2])), lo = Math.min(...pre.map(b => b[3])); hit = B.slice(Math.max(0, i0) + 1).find(b => /新高/.test(iv) ? b[2] > hi : b[3] < lo); }
  else if (mk) hit = B.slice(Math.max(0, i0) + 1).find(b => /翻紅/.test(iv) ? b[4] > level : b[4] < level);
  else hit = B.slice(Math.max(0, i0) + 1).find(b => dir === 'short' ? b[4] > level : b[4] < level);
  if (!hit) return { level, at: null, end };
  return { level, at: hit[0], end, late: end ? Math.max(0, mins(end) - mins(hit[0])) : null };
}
// 目前部位的停損價：每次加碼用新的平均價重算，只能縮緊不能放寬；extra＝計畫或計算機記下的停損價
function posStop(fills, t, dir, extra) {
  let sh = 0, cost = 0, s = null; for (const f of fills) { if (f.blocked || f.t !== t) continue; const q = side(f.kind) * f.shares;
    if (!sh || Math.sign(q) === Math.sign(sh)) { cost += f.price * f.shares; sh += q; const d = sh < 0 ? 'short' : 'long'; s = tighter(d, s, stopPrice(d, cost / Math.abs(sh))); }
    else { cost *= 1 - Math.min(1, f.shares / Math.abs(sh)); sh += q; if (!sh) { s = null; cost = 0; } } }
  return (extra || []).reduce((a, x) => tighter(dir, a, x), s);
}
/* v1.6.0 有沒有守住 3%：從成交紀錄切成一筆一筆交易，用 5 分 K 看碰到停損後 15 分鐘內有沒有全部出場
 * 回傳 kept：true 守住（沒碰到或有出場）、false 沒守、null 缺走勢；diff＝守住會多（少）多少錢 */
function obey(fills, barsOf, days) {
  const E = [], cur = {}; for (const f of fills) { if (f.blocked) continue; const s = side(f.kind); let e = cur[f.t]; if (!e) e = cur[f.t] = { t: f.t, dir: s < 0 ? 'short' : 'long', d0: f.date, d1: null, sh: 0, F: [], pnl: 0 }; e.F.push(f); e.sh += s * f.shares; e.pnl += f.realized || 0; if (!e.sh) { e.d1 = f.date; E.push(e); delete cur[f.t]; } }
  const open = Object.values(cur).map(e => ({ ...e, open: true })), last = days[days.length - 1];
  return E.concat(open).map(e => {
    const sg = e.dir === 'short' ? -1 : 1, ds = days.filter(d => d >= e.d0 && d <= (e.d1 || last)); let sh = 0, cost = 0, stop = null, real = 0, i = 0, touch = null, miss = false; const F = e.F, key = f => f.date + ' ' + hm(f.time);
    const take = f => { const q = f.shares, op = side(f.kind) === sg; if (op) { cost += f.price * q; sh += q; stop = tighter(e.dir, stop, stopPrice(e.dir, cost / sh)); } else { cost *= 1 - q / sh; sh -= q; real += f.realized || 0; } };
    for (const d of ds) { const it = barsOf(e.t, d), b = it && it.bars; if (!b || b.length < 6) { miss = true; break; }
      for (let j = 0; j < b.length; j++) { const t0 = d + ' ' + b[j][0], t1 = j + 1 < b.length ? d + ' ' + b[j + 1][0] : d + ' 99:99'; while (i < F.length && key(F[i]) < t0) take(F[i++]);
        const x = b[j]; if (sh && stop && (sg > 0 ? x[3] <= stop : x[2] >= stop) && !(i < F.length && key(F[i]) < t1 && side(F[i].kind) === sg)) {
          const fill = sg > 0 ? Math.min(stop, x[1]) : Math.max(stop, x[1]), avg = cost / sh; touch = { d, at: b[j][0], stop, rule: real + sg * (fill - avg) * sh - 0.003 * cost }; break; }
        while (i < F.length && key(F[i]) < t1) take(F[i++]); }
      if (touch) break; }
    const o = { t: e.t, dir: e.dir, d0: e.d0, d1: e.d1, open: !!e.open, pnl: e.pnl, stop, touch };
    if (touch) { const lim = mins(touch.at) + 15, end = F[F.length - 1]; o.kept = !e.open && e.d1 === touch.d && mins(end.time) <= lim; o.diff = e.open || o.kept ? null : touch.rule - e.pnl; } else o.kept = miss ? null : true;
    return o; }).sort((a, b) => (a.d1 || '9') < (b.d1 || '9') ? 1 : -1);
}
function obeySum(A) { const K = A.filter(x => x.kept != null && (x.d1 || x.kept === false)), n = K.length, ok = K.filter(x => x.kept).length; let run = 0; for (const x of K) { if (!x.kept) break; run++; } return { n, ok, run, miss: A.filter(x => x.kept == null).length, bad: K.filter(x => !x.kept), diff: K.reduce((s, x) => s + (x.diff || 0), 0) }; }
/* v1.9.7 違規判斷（v1.9.10 起 7 種，碰過漲停在 disc.js 判斷）：一買一賣合成一筆，張數不管，只看「碰到 3% 停損會賠多少」
 * fills＝DL.ledger 的 fills；c：{ plans, prevTd(d)→前一個交易日, dayPnl(d,t)→那天那檔損益, limitOf(d)→每日上限, disc, barsOf, days } */
const VT = { noplan: '計畫外進場', late: '計畫是事後寫的', early: '09:30 前下單', afterwin: '賺錢隔天又做同一檔', touch: '碰過漲停還放空', flat: '多空不明還當沖', gap: '開低超過 2% 還追空', back: '站回開盤價沒回補', rest: '連續虧損 3 天還交易', stop: '碰停損沒出場', amount: '可能賠超過每日上限' };
function episodes(fills) {
  const E = [], cur = {}; for (const f of fills) { if (f.blocked) continue; const s = side(f.kind); let e = cur[f.t]; if (!e) { e = cur[f.t] = { t: f.t, dir: s < 0 ? 'short' : 'long', d0: f.date, d1: null, sh: 0, F: [], pnl: 0, V: [], risk: 0 }; E.push(e); } e.F.push(f); e.sh += s * f.shares; e.pnl += f.realized || 0; if (!e.sh) { e.d1 = f.date; delete cur[f.t]; } }
  return E;
}
function judge(fills, c) {
  const E = episodes(fills), Q = obey(fills, c.barsOf, c.days), H = {}, own = new Map(); E.forEach(e => e.F.forEach(f => own.set(f, e))); let day = null, lost = 0;
  const op = (e, f) => (side(f.kind) < 0) === (e.dir === 'short'), add = (e, k) => { if (!e.V.includes(k)) e.V.push(k); };
  for (const e of E) { const O = e.F.filter(f => op(e, f)), p = c.plans[e.d0], it = p && (p.items || []).find(x => x.t === e.t && x.act === 'open' && x.dir === e.dir);
    if (!it || O.some(f => ['noplan', 'dir', 'reverse', 'max2', 'pick2', 'noshort'].includes(f.status))) add(e, 'noplan'); else if (p.late) add(e, 'late');
    if (hm(O[0].time) && hm(O[0].time) < '09:30' && !(it && !p.late)) add(e, 'early');
    if (e.t !== '0053' && c.dayPnl(c.prevTd(e.d0), e.t) > 0) add(e, 'afterwin');
    const q = Q.find(x => x.t === e.t && x.d0 === e.d0 && Math.abs(x.pnl - e.pnl) < 1); e.obey = q ? q.kept : null; if (q && q.touch) e.touch = q.touch; if (q && q.kept === false) add(e, 'stop'); }
  // 同時持有的一起算；當天已經賠掉的也佔額度；先賣掉的不佔
  for (const f of fills) { const e = own.get(f); if (!e) continue; if (f.date !== day) { day = f.date; lost = 0; } const h = H[f.t] = H[f.t] || { q: 0, a: 0, dir: e.dir };
    if (!op(e, f)) { h.a *= Math.max(0, 1 - f.shares / h.q); h.q -= f.shares; if (h.q <= 0) delete H[f.t]; lost += Math.max(0, -(f.realized || 0)); continue; }
    h.q += +f.shares; h.a += f.price * f.shares; const own1 = x => { const y = H[x], av = y.a / y.q, z = sizing({ dir: y.dir, entry: av, stop: stopPrice(y.dir, av), limit: 1, lots: y.q / 1000, disc: c.disc, mode: 'day', etf: x === '0053' }); return z && !z.bad ? z.loss : 0; }, tot = Object.keys(H).reduce((a, x) => a + own1(x), 0) + lost; e.risk = Math.max(e.risk, own1(f.t)); if (tot > c.limitOf(f.date)) { add(e, 'amount'); e.riskAll = Math.max(e.riskAll || 0, tot); } }
  E.forEach(e => { const o = e.F.filter(f => op(e, f)), x = e.F.filter(f => !op(e, f)), av = A => A.reduce((a, f) => a + f.price * f.shares, 0) / (A.reduce((a, f) => a + +f.shares, 0) || 1); e.q = o.reduce((a, f) => a + +f.shares, 0); e.pin = av(o); e.pout = x.length ? av(x) : null; e.V.sort((a, b) => Object.keys(VT).indexOf(a) - Object.keys(VT).indexOf(b)); });
  return E;
}
/* 我的交易警示榜：groups＝對帳單＋之後成交（每天每檔每種做法一筆）；失敗率比平均高 10% 以上、至少 5 次才上榜（漲停買不回例外） */
function board(groups, cal) {
  const sum = A => A.reduce((a, g) => a + g.p, 0), G = groups.filter(g => g.p), base = G.length ? G.filter(g => g.p < 0).length / G.length : 0, C = [], hold = g => g.cat === '融資' || g.cat === '現股', nx = {}; cal.forEach((d, i) => { nx[d] = cal[i + 1]; });
  const D = {}; G.forEach(g => { const k = g.d + '|' + g.t, o = D[k] = D[k] || { d: g.d, t: g.t, n: g.n, p: 0 }; o.p += g.p; });
  const add = (k, name, A, o) => { const bad = A.filter(g => g.p < 0).sort((a, b) => a.d < b.d ? 1 : -1); if (A.length) C.push({ k, name, n: A.length, bad: bad.length, rate: bad.length / A.length, p: sum(A), last: bad[0] || null, ...o }); };
  [...new Set(G.filter(g => g.t !== '0053').map(g => g.t))].forEach(t => { const A = G.filter(g => g.t === t && hold(g)); if (A.length) add('hold' + t, A[0].n + '買進留過夜', A, { t, mode: 'over', dir: 'long' }); });
  add('limit', '放空遇漲停，買不回', G.filter(g => g.cat === '漲停買不回'), { dir: 'short', must: true }); add('margin', '用融資買進', G.filter(g => g.cat === '融資'), { dir: 'long', mode: 'over' }); add('shortsell', '融券留過夜', G.filter(g => g.cat === '融券'), { dir: 'short', mode: 'over' });
  add('afterwin', '賺錢隔天，又做同一檔', Object.values(D).filter(x => x.p > 0 && D[nx[x.d] + '|' + x.t]).map(x => D[nx[x.d] + '|' + x.t]), {}); add('dayL', '先買後賣當沖', G.filter(g => g.cat === '當沖' && g.dir === 'L'), { dir: 'long', mode: 'day' }); add('dayS', '先賣後買當沖', G.filter(g => g.cat === '當沖' && g.dir === 'S'), { dir: 'short', mode: 'day' });
  return { n: G.length, base, list: C.filter(x => x.p < 0 && (x.must || (x.n >= 5 && x.rate >= base + 0.1))).sort((a, b) => b.rate - a.rate || a.p - b.p).slice(0, 5) };
}
const api = { VT, episodes, judge, board, STOP, tick, stopPrice, tpPrice, tighter, posStop, obey, obeySum, invalCheck, path, fromLedger, merge, enrich, summary, dayRisk, limitNow, sizing, goal, gainAt, mins };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLX = api;
})(this);
