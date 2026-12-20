/* TradeLab 模型 v1.0.6：把原始資料算成五個頁面要的數字（不碰畫面，node 可測） */
(function (root) {
'use strict';
const TL = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.TL;
const { Market, simulate, diagnose, segStats, ddiff, addDays, STOCKS, NAMES, LOT } = TL;

const REASONS_BY = {   // v1.0.6：依動作分開的快速選項（可複選）
  buy: ['估值便宜', '基本面改善', '技術面止跌', '國際股市大漲', '害怕錯過（FOMO）', '開盤追價', '想攤平', '財經節目影響', '直覺判斷', '其他'],
  sell: ['達到目標價', '基本面惡化', '跌破支撐', '國際股市重挫', '恐慌賣出', '過早獲利了結', '缺乏持有信心', '財經節目影響', '直覺判斷', '其他'],
  hold: ['等待訊號', '估值偏高', '看不清方向', '不願停損', '照計畫持有', '其他'] };
REASONS_BY.sellall = REASONS_BY.sell; REASONS_BY.none = REASONS_BY.hold;
const REASONS = [...new Set([].concat(REASONS_BY.buy, REASONS_BY.sell, REASONS_BY.hold))];
const ACCOUNTS = [
  { k: 'A', name: 'A　全部 0053' }, { k: 'Ap', name: "A'　50% 0053" }, { k: 'B', name: 'B　固定紀律' },
  { k: 'C', name: 'C　紀律＋AI' }, { k: 'D', name: 'D　我的決定' }, { k: 'S', name: 'D 即時追價影子線' }];

function nowTW(date) {
  const s = (date || new Date()).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' });
  return s.replace(' ', 'T').slice(0, 19);
}
function nowVN(date) { return (date || new Date()).toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(11, 16); }
const weekday = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();

function build(data, now) {
  now = now || nowTW();
  const cfg = data.config || {}, user = data.user || { decisions: [], reviews: [], eps: [] };
  const capital = +cfg.capital || 1500000, start = String(cfg.start || '2027-01-04'), trialStart = String(cfg.trialStart || '2026-12-21');
  const holidays = new Set(String(cfg.holidays || '').split(',').map(x => x.trim()).filter(Boolean));
  const today = now.slice(0, 10), hm = now.slice(11, 16);
  const phase = today < start ? '試跑' : '正式', runStart = phase === '試跑' ? trialStart : start;
  const M = new Market(data.prices, data.ref, user);
  const cal = M.cal, last = cal[cal.length - 1], calSet = new Set(cal);
  const isTd = d => d <= last ? calSet.has(d) : (weekday(d) % 6 !== 0 && !holidays.has(d));
  const nextTdAfter = d => { let x = addDays(d, 1); for (let k = 0; k < 30 && !isTd(x); k++) x = addDays(x, 1); return x; };
  const fillFor = at => { const d = at.slice(0, 10), t = at.slice(11, 16); return (isTd(d) && t < '09:00') ? d : nextTdAfter(d); };
  const remap = f => (f <= last && !calSet.has(f)) ? (M.tdOnAfter(f) || f) : f;

  // D 組決策：依成交日分組，第一筆為原始決策，其餘為看過訊號後的修改
  const decs = (user.decisions || []).map(d => ({ ...d, fill: remap(d.fill || fillFor(d.at)) })).filter(d => d.fill >= runStart)   // 以成交日歸屬試跑／正式
    .sort((a, b) => a.at < b.at ? -1 : 1);
  const seen = {};
  for (const d of decs) {
    d.original = !seen[d.fill] && !d.afterReveal; seen[d.fill] = true;
    d.impIntraday = !!(d.impPrice && calSet.has(d.impDay) && d.impTime && d.impTime.slice(11, 16) >= '09:00' && d.impTime.slice(11, 16) <= '13:30');
  }

  const started = runStart <= last;
  const preDay = (() => { const i = TL.bisectL(cal, runStart) - 1; return i >= 0 ? cal[i] : null; })();
  const reviews = (user.reviews || []).filter(r => preDay && r.signal >= preDay);
  const opt = { start: runStart, capital, basis: '2Q', cool: 20, reset: false };
  const R = {};
  const X0 = fillFor(now);
  const armed = started || (preDay === last && X0 === runStart);   // 起跑前一交易日收盤後：先算 B、C 的起跑訊號
  if (armed) {
    R.A = simulate(M, { ...opt, mode: 'A' }); R.Ap = simulate(M, { ...opt, mode: 'Ap' });
    R.B = simulate(M, { ...opt, mode: 'B', preStart: true });
    const bSignals = {}; for (const x of R.B.sigs) bSignals[x.day] = x.t;     // C 組只審查 B 組的訊號
    R.C = simulate(M, { ...opt, mode: 'C', reviews, preStart: true, bSignals });
    R.D = simulate(M, { ...opt, mode: 'D', decisions: decs }); R.S = simulate(M, { ...opt, mode: 'S', decisions: decs });
  }
  const acc = ACCOUNTS.map(a => {
    const r = R[a.k]; if (!r || !r.nav.length) return { ...a, nav: capital, ret: 0, dd: 0, mdd: 0, trades: [], fills: [], series: [], log: { costs: 0 } };
    const st = segStats(r.nav, runStart, last) || { ret: 0, dd: 0, mdd: 0 };
    const navL = r.nav[r.nav.length - 1][1];
    const stkW = r.nav.map(p => p[2]), risk = { n: r.trades.length, avgW: stkW.reduce((x, y) => x + y, 0) / stkW.length,
      worst: r.trades.length ? Math.min(...r.trades.map(t => t.pnl)) : null, avgDays: r.trades.length ? r.trades.reduce((x, t) => x + t.days, 0) / r.trades.length : null };
    return { ...a, risk, nav: navL, ret: navL / capital - 1, dd: st.dd, mdd: st.mdd, pos: r.pos, trades: r.trades, fills: r.fills, log: r.log, series: r.nav };
  });

  // 下一個成交日與訊號揭曉
  const X = fillFor(now);
  const dataReady = nextTdAfter(last) === X || (last === X);   // 收盤資料是否已涵蓋 X 的前一個交易日
  const dForX = decs.filter(d => d.fill === X);
  const revealed = dForX.length > 0;
  const bSignal = armed && dataReady ? sig(R.B, last) : null;
  const cSignal = armed && dataReady ? sig(R.C, last) : null;
  function sig(r, sigDay) {
    if (!r.pending) return { act: 'wait', text: r.pos ? `繼續持有 ${NAMES[r.pos.t]}` : '等待（沒有符合條件的股票）' };
    const p = r.pending;
    if (p.side === 'buy') return { act: 'buy', t: p.t, lots: p.lots, sigDay, text: `買進 ${NAMES[p.t]} ${p.lots} 張` };
    return { act: 'sell', t: p.t, reason: p.reason, text: `賣出 ${NAMES[p.t]}（${p.reason === 'stop' ? '停損' : 'PE 到 P75 出場'}）` };
  }
  const cNeedReview = cSignal && cSignal.act === 'buy' ? { signal: last, t: cSignal.t, lots: cSignal.lots, deadline: X + 'T08:30',
    done: reviews.filter(r => r.signal === last && r.t === cSignal.t).pop() || null } : null;

  // 未填寫天數
  const filled = new Set(decs.filter(d => d.original).map(d => d.fill));
  const tdays = started ? cal.filter(d => d >= runStart) : [];
  const missed = tdays.filter(d => !filled.has(d));
  let missStreak = 0; for (let k = tdays.length - 1; k >= 0 && !filled.has(tdays[k]); k--) missStreak++;

  // 今日規則判斷
  const diag = diagnose(M, '2Q', last);
  const quotes = {}; for (const t of TL.TICKERS) { const S = M.s[t], tr = S.trading, n = tr.length; quotes[t] = { close: S.native_c[tr[n - 1]], prev: S.native_c[tr[n - 2]], day: tr[n - 1] }; }

  return { now, today, hm, vn: null, phase, runStart, start, capital, cfg, M, last, X, dataReady, revealed, dForX, bSignal, cSignal, cNeedReview,
    acc, R, decs, reviews, missed, missStreak, diag, quotes, started, armed, tdays, fillFor, isTd, pdca: started ? pdca() : null };

  // ---------- 檢討（PDCA）統計 ----------
  function pdca() {
    const S = t => M.s[t], fwd = (t, day, base, k) => { const tr = S(t).trading, i = TL.bisectL(tr, day) + k; return i < tr.length ? S(t).native_c[tr[i]] / base - 1 : null; };
    const D = R.D, orig = decs.filter(d => d.original), mod = decs.filter(d => !d.original);
    const follow = d => {
      if (!['buy', 'sell', 'sellall'].includes(d.act) || !d.t) return null;
      const f = D.fills.find(x => x.day === d.fill && x.t === d.t && x.side === (d.act === 'buy' ? 'buy' : 'sell'));
      const base = f ? f.price : (d.impPrice || (calSet.has(d.fill) ? S(d.t).native_o[d.fill] : null)); if (!base || !calSet.has(d.fill)) return { d, pend: true };
      const sign = d.act === 'buy' ? 1 : -1, r = [1, 5, 20].map(k => fwd(d.t, d.fill, base, k));
      return { d, filled: !!f, base, r, s20: r[2] == null ? null : sign * r[2] };
    };
    const fo = orig.map(follow).filter(Boolean), fm = mod.map(follow).filter(Boolean);
    const byKey = (arr, keyf) => { const m = {}; for (const x of arr) for (const k of keyf(x)) { (m[k] = m[k] || { n: 0, s: 0, m: 0 }); m[k].n++; if (x.s20 != null) { m[k].s += x.s20; m[k].m++; } } return m; };
    const reasons = byKey(fo, x => x.d.reasons && x.d.reasons.length ? x.d.reasons : ['（未選）']);
    const conf = byKey(fo, x => [x.d.conf || '（未選）']);
    const cnt = a => a.length;
    const acts = { buy: cnt(orig.filter(d => d.act === 'buy')), sell: cnt(orig.filter(d => d.act === 'sell' || d.act === 'sellall')), hold: cnt(orig.filter(d => d.act === 'hold')), none: cnt(orig.filter(d => d.act === 'none')), modified: mod.length, missed: missed.length };
    const chase = orig.filter(d => d.act === 'buy' && ((d.reasons || []).some(r => /追價|FOMO/.test(r)) || (d.impPrice && quotesPrev(d) && d.impPrice >= quotesPrev(d) * 1.03))).length;
    function quotesPrev(d) { const tr = S(d.t).trading, i = TL.bisectL(tr, d.impDay || d.fill) - 1; return i >= 0 ? S(d.t).native_c[tr[i]] : null; }
    const adds = D.fills.filter(f => f.add), addsLoss = adds.filter(f => f.add.atLoss).length;
    const heavy = D.fills.filter(f => f.side === 'buy' && f.t !== '0053' && f.posPct > 0.25).length;
    let noStop = 0, inLoss = false, curT = null;
    for (const p of D.nav) { if (p[5] !== curT) { inLoss = false; curT = p[5]; } if (p[4] != null && p[4] <= -0.10) { if (!inLoss) noStop++; inLoss = true; } else if (p[4] == null || p[4] > -0.10) inLoss = false; }
    // B 組買進、D 組同一成交日沒買 → 錯失買點
    const bBuys = R.B.fills.filter(f => f.side === 'buy' && f.t !== '0053');
    const missedBuys = bBuys.filter(f => !orig.some(d => d.fill === f.day && d.act === 'buy')).map(f => ({ day: f.day, t: f.t, r20: fwd(f.t, f.day, f.price, 20) }));
    const sizing = D.trades.map(tr => ({ ...tr, std: tr.ret * 0.25 * tr.nav0, sizeEff: tr.pnl - tr.ret * 0.25 * tr.nav0 }));
    return { acts, fo, fm, reasons, conf, chase, adds: adds.length, addsLoss, heavy, noStop, missedBuys, sizing,
      costs: { B: R.B.log.costs, C: R.C.log.costs, D: R.D.log.costs }, cReview: R.C.cReview };
  }
}

const api = { build, nowTW, nowVN, REASONS, REASONS_BY, ACCOUNTS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLM = api;
})(this);
