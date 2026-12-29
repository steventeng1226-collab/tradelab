/* TradeLab 模型 v1.9.25（D 組改為開盤前計畫＋真實成交）：把原始資料算成五個頁面要的數字（不碰畫面，node 可測） */
(function (root) {
'use strict';
const TL = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.TL;
const DL = (typeof module !== 'undefined' && module.exports) ? require('./dlab.js') : root.DL;
const TLX = (typeof module !== 'undefined' && module.exports) ? require('./loss.js') : root.TLX;
const TLH = (typeof module !== 'undefined' && module.exports) ? require('./hist.js') : root.TLH;
const TLA = (typeof module !== 'undefined' && module.exports) ? require('./analysis.js') : root.TLA;
const TLP = (typeof module !== 'undefined' && module.exports) ? require('./sig.js') : root.TLP;
const { Market, simulate, diagnose, segStats, ddiff, addDays, STOCKS, NAMES, LOT } = TL;

const REASONS_BY = {   // v1.0.6：依動作分開的快速選項（可複選）
  buy: ['估值便宜', '基本面改善', '技術面止跌', '國際股市大漲', '害怕錯過（FOMO）', '開盤追價', '想攤平', '財經節目影響', '直覺判斷', '其他'],
  sell: ['達到目標價', '基本面惡化', '跌破支撐', '國際股市重挫', '恐慌賣出', '過早獲利了結', '缺乏持有信心', '財經節目影響', '直覺判斷', '其他'],
  hold: ['等待訊號', '估值偏高', '多空不明', '不願停損', '照計畫持有', '其他'] };
REASONS_BY.short = ['漲多了', '估值過高', '技術面轉弱', '國際股市重挫', '財經節目影響', '直覺判斷', '其他'];
REASONS_BY.close = REASONS_BY.sell; REASONS_BY.sellall = REASONS_BY.sell; REASONS_BY.none = REASONS_BY.hold;
// v1.2.1：D 組理由分三組（可複選）；舊紀錄的理由文字照樣保留、照樣統計
const REASON_GROUPS = [
  { k: 'up', label: '有利因素（可能會漲）', list: ['美股／費半大漲', '日系被動元件大漲', '台指期夜盤大漲', '連續大漲3天以上（追強勢）', '連續大跌3天以上（超跌反彈）', '估值偏低'] },
  { k: 'down', label: '不利因素（可能會跌）', list: ['美股／費半大跌', '日系被動元件大跌', '台指期夜盤大跌', '連續大漲3天以上（過熱）', '前一天最弱勢', '估值偏高'] },
  { k: 'stay', label: '不進場或要賣掉的理由', list: ['等待訊號', '多空不明', '照計畫持有', '停損／停利', '其他'] }];
// v1.9.19 當時的心態：成交後補理由時選，計畫表不放。EXITR 是出場理由，不拿來算進場理由的輸贏
const MIND = { k: 'mind', label: '當時的心態', list: ['照計畫做', '忍不住追價', '怕錯過', '盤中覺得它弱', '盤中覺得它強', '想把虧的賺回來'] }, EXITR = ['停損／停利', '照計畫持有'];
const reasonSide = r => { for (const g of REASON_GROUPS) if (g.list.includes(r)) return g.k; return ''; };
const OLDR = { 看不清方向: '多空不明' }, reasonNow = r => OLDR[r] || r;   // v1.9.15 改名，舊紀錄一起統計
const WAIT = ['等待訊號', '多空不明'];   // v1.9.12 還在等，就不該選進場
// 方向檢查：做多卻只勾不利、放空卻只勾有利 → 提醒（不擋）
function reasonWarn(items, reasons) {
  const up = reasons.some(r => reasonSide(r) === 'up'), dn = reasons.some(r => reasonSide(r) === 'down'), w = [];
  for (const it of items || []) {
    if (it.act !== 'open') continue;
    if (it.dir === 'long' && dn && !up) w.push('做多，但只勾了「不利因素」，方向是不是選反了？');
    if (it.dir === 'short' && up && !dn) w.push('放空，但只勾了「有利因素」，方向是不是選反了？');
    const wt = reasons.filter(r => WAIT.includes(r)); if (wt.length) w.push(`你選了「${wt.join('、')}」，為什麼要進場？`);
  }
  return [...new Set(w)];
}
const INVAL = { short: ['站回昨收', '碰到停損價', '大盤翻紅', '創當天新高'], long: ['跌破昨收', '碰到停損價', '大盤翻黑', '創當天新低'] };   // v1.4.0 理由失效條件
const REASONS = [...new Set([].concat(REASONS_BY.buy, REASONS_BY.sell, REASONS_BY.hold, ...REASON_GROUPS.map(g => g.list)))];
const ACCOUNTS = [
  { k: 'A', name: 'A　全部 0053' }, { k: 'Ap', name: "A'　50% 0053" }, { k: 'B', name: 'B　固定紀律' },
  { k: 'C', name: 'C　紀律＋AI' }];

function nowTW(date) {
  const s = (date || new Date()).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' });
  return s.replace(' ', 'T').slice(0, 19);
}
function nowVN(date) { return (date || new Date()).toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(11, 16); }
const weekday = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();

function build(data, now) {
  now = now || nowTW();
  const cfg = data.config || {}; let user = data.user || { decisions: [], reviews: [], eps: [] }; (user.plans || []).forEach(p => { if (p.reasons) p.reasons = p.reasons.map(reasonNow); });
  const capital = +cfg.capital || 1500000, start = String(cfg.start || '2027-01-04'), trialStart = String(cfg.trialStart || '2026-12-21');
  const holidays = new Set(String(cfg.holidays || '').split(',').map(x => x.trim()).filter(Boolean).concat('2026-12-25'));   // v1.9.9 補上行憲紀念日休市（證交所公告）
  const today = now.slice(0, 10), hm = now.slice(11, 16);
  const phase = today < start ? '試跑' : '正式', runStart = phase === '試跑' ? trialStart : start;
  const M = new Market(data.prices, data.ref, user);
  const cal = M.cal, last = cal[cal.length - 1], calSet = new Set(cal);
  const isTd = d => d <= last ? calSet.has(d) : (weekday(d) % 6 !== 0 && !holidays.has(d));
  const nextTdAfter = d => { let x = addDays(d, 1); for (let k = 0; k < 30 && !isTd(x); k++) x = addDays(x, 1); return x; };
  const fillFor = at => { const d = at.slice(0, 10), t = at.slice(11, 16); return (isTd(d) && t < '09:00') ? d : nextTdAfter(d); };
  const remap = f => (f <= last && !calSet.has(f)) ? (M.tdOnAfter(f) || f) : f;

  const mvd = f => f > last && !isTd(f) ? nextTdAfter(f) : f, mv = (A, k) => Array.isArray(A) ? A.map(x => x[k] && mvd(x[k]) !== x[k] ? { ...x, [k]: mvd(x[k]) } : x) : A;   // 後端把休市日當成交易日時，移到下一個交易日
  user = { ...user, plans: mv(user.plans, 'fill'), checks: mv(user.checks, 'date'), conds: mv(user.conds, 'date') };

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
  }
  // ---------- D 組 v1.1.0：開盤前計畫線 vs 真實成交線（本金不限，看損益金額） ----------
  const plansAll = (user.plans || []).filter(p => p.fill >= runStart), plansBy = DL.originalPlans(plansAll);
  const raw = data.prices || {}, hl = {};
  for (const t of M.all) { const r = raw[t], m = {}; if (r && r.h) r.ts.forEach((ts, i) => { const d = new Date((ts + 8 * 3600) * 1000).toISOString().slice(0, 10); if (d) m[d] = [r.h[i], r.l[i]]; }); hl[t] = m; }
  const px = (t, d, k) => { const S = M.s[t]; if (!S || !calSet.has(d) || !(S.vol[d] > 0)) return null;
    if (k === 'o') return S.native_o[d]; if (k === 'c') return S.native_c[d];
    const x = hl[t][d]; if (!x || x[0] == null) return null; const f = S.native_c[d] / S.adj_c[d]; return (k === 'h' ? x[0] : x[1]) * f; };
  // v1.9.21 手續費 2027/1/1 起 4 折（Config：feeDiscount2、feeFrom；沒有就用預設）
  const disc0 = cfg.feeDiscount === '' || cfg.feeDiscount == null ? 0.5 : +cfg.feeDiscount, feeFrom = cfg.feeFrom ? String(cfg.feeFrom).slice(0, 10) : '2027-01-01', disc2 = cfg.feeDiscount2 === '' || cfg.feeDiscount2 == null ? 0.4 : +cfg.feeDiscount2, discAt = DL.discOf(disc0, [[feeFrom, disc2]]);
  const dOpt = { disc: discAt(hm > '13:30' ? addDays(today, 1) : today), discAt, disc0, disc2, feeFrom, rate: cfg.marginRate === '' || cfg.marginRate == null ? 0.065 : +cfg.marginRate,
    px, days: cal.filter(d => d >= runStart), start: runStart, div: (t, d) => M.div[t] && M.div[t][d] ? M.div[t][d][0] : 0 };
  // ---------- v1.2.0 分析用：前一日收盤（依除權事件調整）、漲跌停標記、下一交易日 ----------
  const cIdx = Object.fromEntries(cal.map((d, i) => [d, i]));
  const prevTd = d => { const i = cIdx[d]; return i > 0 ? cal[i - 1] : null; }, nextTd = d => { const i = cIdx[d]; return i != null && i < cal.length - 1 ? cal[i + 1] : null; };
  const ref = (t, d) => { const p = prevTd(d), S = M.s[t]; if (!p || !S || !(S.vol[p] > 0)) return null; return S.native_c[p] / S.factorBetween(p, d); };
  const limitOn = (t, d) => TLA.limitFlag(px(t, d, 'c'), ref(t, d));
  const limitPrev = (t, d) => { const p = d && prevTd(d); return p ? limitOn(t, p) : null; };
  const actx = { px, ref, next: nextTd, limitPrev };
  const limitLast = Object.fromEntries(M.all.filter(t => t !== '0053').map(t => [t, limitOn(t, last)]));
  // v1.9.0：試跑前就有的部位（對帳單），賣掉時不能當成放空
  const old0 = Array.isArray(user.stmt) && user.stmt.length ? TLH.holdAt(TLH.fix(user.stmt.map(TLH.row), user.past).rows, trialStart) : {}, uFills = DL.markOld(user.fills || [], old0);
  const dAct = DL.ledger(uFills.filter(f => f.date >= runStart), { ...dOpt, check: true, plans: plansBy });   // v1.2.2：違規照實入帳
  const dPlan = DL.ledger(DL.planFills(plansBy, (t, d) => px(t, d, 'o'), px, (t, d) => uFills.some(f => f.t === t && f.date === d && !f.void)), dOpt);
  const dFillsRun = uFills.filter(f => f.date >= runStart);
  const human = DL.humanCost(dFillsRun, { ...dOpt, plans: plansBy }, dPlan);   // v1.2.2 人性成本拆解
  // ---------- v1.5.0 歷史區：券商對帳單 ----------
  const stmtReady = Array.isArray(user.stmt), stRows = (user.stmt || []).map(TLH.row), sFrom = stRows.length ? stRows[0].d : null, sTo = stRows.length ? stRows[stRows.length - 1].d : null;
  const hist = stRows.length ? TLH.build(stRows, user.past, (user.stmtCalc || {}).dirs, cal.filter(d => d >= sFrom && d <= sTo)) : null;
  if (hist) {
    const P = TLH.positions(hist.rows, user.fills, hist.to); let stops = {}; try { stops = JSON.parse(cfg.stops || '{}'); } catch (e) {}
    hist.pos = P.list.map(o => { const c = px(o.t, last, 'c'), ck = (user.checks || []).filter(x => x.st !== 'none' && x.t === o.t && x.dir === o.dir && x.mode === 'over' && x.date > hist.to && (x.acct === '融資') === (o.a === '融資')).pop(), s = stops[o.t + '|' + o.a] || (ck ? { p: ck.stop, at: ck.date } : null); return { ...o, k: o.t + '|' + o.a, close: c, un: TLH.unreal(o, c, dOpt.disc), stop: s ? +s.p : null, stopAt: s ? s.at : null, hit: s && c != null ? (o.dir === 'long' ? c <= +s.p : c >= +s.p) : false }; });
    hist.later = P.later; hist.un = hist.pos.every(o => o.un != null) ? hist.pos.reduce((a, o) => a + o.un, 0) : null; hist.net = hist.un == null ? null : hist.total + hist.un; hist.stop = (user.stmtCalc || {}).stop || null;
    for (const x of user.past || []) { const v = hist.dayT(x.date + '|' + x.t); if (x.est && v != null && Math.abs(v - x.pnl) <= 2) x.est = false; }   // 對帳單已證實的估算值，不再標「約」
  }
  // ---------- v1.3.0 先賣後買總表：跨試跑與正式期，全部成交一起算 ----------
  const fAll = uFills.filter(f => !f.void), f0 = fAll.length ? fAll.map(f => f.date).sort()[0] : null;
  const dAll = DL.ledger(fAll, { ...dOpt, start: null, days: f0 ? cal.filter(d => d >= f0) : [] });
  // v1.9.2 你賠掉的錢：只列虧損。對帳單到哪天就用對帳單，之後的用 App 成交，不會重複
  // v1.9.5 對帳單之後的已結束交易（App 成交）。有券商金額而且對得上就用券商的，沒有就用估算
  const lastRec = {}; (user.recons || []).forEach(r => { lastRec[r.date + '|' + r.t] = +r.broker; });
  const sideAmt = (d, t) => dAll.fills.filter(f => f.date === d && f.t === t && (f.status === 'old' || !f.blocked)).reduce((a, f) => a + f.price * f.shares, 0), oldTol = (d, t) => Math.max(2, sideAmt(d, t) * 0.003);   // 融資利息、進位的差
  const after = (() => {
    const G = {}, to = hist ? hist.to : '', seen = {}, DT = {}; if (!hist) (user.past || []).forEach(x => { if (x.pnl < 0) seen[x.date + '|' + x.t] = 1; });
    dAll.fills.forEach(f => { const v = f.status === 'old' ? f.oldPnl : f.blocked || f.status !== 'exit' ? null : f.realized; if (v == null || f.date <= to || seen[f.date + '|' + f.t]) return; const dir = /買/.test(f.kind) ? 'S' : 'L', k = [f.date, f.t, dir, f.kind[0], f.dayTrade ? 1 : 0].join('|'), g = G[k] = G[k] || { d: f.date, t: f.t, n: NAMES[f.t], cat: f.kind[0] === '資' ? '融資' : f.kind[0] === '券' ? '融券' : f.status === 'old' ? '現股' : f.dayTrade ? '當沖' : '現股', dir, p: 0 }; g.p += v; });
    const L = Object.values(G); L.forEach(g => { (DT[g.d + '|' + g.t] = DT[g.d + '|' + g.t] || []).push(g); }); let est = 0;
    Object.keys(DT).forEach(k => { const A = DT[k], [d, t] = k.split('|'), b = lastRec[k], diff = b == null ? null : b - A.reduce((a, g) => a + g.p, 0); if (diff != null && Math.abs(diff) <= oldTol(d, t)) A.reduce((m, g) => Math.abs(g.p) > Math.abs(m.p) ? g : m).p += diff; else est++; });
    return { list: L, p: L.reduce((a, g) => a + g.p, 0), est };
  })();
  if (hist) {
    TLH.extend(hist, after.list); hist.after = after; hist.net = hist.un == null ? null : hist.view.total + hist.un;
    hist.cmp = TLH.compare({ ...hist, daily: hist.view.daily }, (user.stmtCalc || {}).disc, t => px(t, last, 'c'), dOpt.disc, last, after.list);   // v1.6.0 守紀律 vs 實際
  }
  const lossOnly = (() => {
    const A = [], to = hist ? hist.to : ''; if (hist) hist.groups.forEach(g => { if (g.p < 0) A.push({ d: g.d, t: g.t, n: g.n, cat: g.cat, dir: g.dir || '?', p: g.p, h: true }); }); else (user.past || []).forEach(x => { if (x.pnl < 0) A.push({ d: x.date, t: x.t, n: x.name || NAMES[x.t] || x.t, cat: x.forced ? '漲停買不回' : '當沖', dir: 'S', p: x.pnl }); });
    const day = {}; if (hist) hist.daily.forEach(x => { day[x.d] = x.p; });
    after.list.forEach(g => { day[g.d] = (day[g.d] || 0) + g.p; if (g.p < 0) A.push(g); }); if (!A.length) return null; const s = k => { const z = A.filter(a => a.dir === k); return { n: z.length, p: z.reduce((a, x) => a + x.p, 0) }; }, wd = Object.keys(day).reduce((m, d) => m == null || day[d] < day[m] ? d : m, null);
    return { list: A.sort((a, b) => a.p - b.p), n: A.length, p: A.reduce((a, x) => a + x.p, 0), S: s('S'), L: s('L'), Q: s('?'), worst: A.slice(0, 3), day: wd && day[wd] < 0 ? { d: wd, p: day[wd] } : null, to };
  })();
  const lim = TLX.limitNow(cfg, today), lossBase = TLX.merge(user.past, TLX.fromLedger(dAll, NAMES)), lastFillDay = fAll.length ? fAll.map(f => f.date).sort().pop() : null;
  const loss = { ready: Array.isArray(user.past), base: lossBase, lim, all: dAll, lastDay: lastFillDay, ref, rows: barsOf => TLX.enrich(lossBase, barsOf, ref, lim.limit), risk: barsOf => lastFillDay ? TLX.dayRisk(dAll, lastFillDay, barsOf, ref, lim.limit) : null };
  // v1.4.0 缺股價的日子（起跑後）、昨天三檔最弱
  const missing = []; for (const t of TL.TICKERS) for (const d of cal) if (d >= runStart && !(M.s[t].vol[d] > 0)) missing.push({ t, d });
  const W = DL.STOCKS.filter(t => M.s[t]), weak = W.map(t => ({ t, chg: px(t, last, 'c') / ref(t, last) - 1 })).filter(x => isFinite(x.chg)).sort((a, b) => a.chg - b.chg), weakest = weak.length === W.length ? weak[0] : null;
  // v1.6.0 下單前紀錄；當沖／留倉選定後不能改：計畫（或第一次記下的）選當沖，收盤還沒平 → 違規
  const checks = user.checks || [], checkReady = Array.isArray(user.checks), modeOf = {}, modeBad = [];
  Object.keys(plansBy).forEach(d => (plansBy[d].items || []).forEach(x => { if (x.act === 'open' && x.mode) modeOf[[d, x.t, x.dir]] = x.mode; }));
  checks.filter(c => c.st !== 'none').forEach(c => { const k = [c.date, c.t, c.dir]; if (!modeOf[k]) modeOf[k] = c.mode; else if (modeOf[k] !== c.mode) modeBad.push({ date: c.date, t: c.t, why: `原本選${modeOf[k] === 'day' ? '當沖' : '留倉'}，後來改成${c.mode === 'day' ? '當沖' : '留倉'}` }); });
  Object.keys(modeOf).forEach(k => { const [d, t, dir] = k.split(','); if (modeOf[k] !== 'day' || d > last || d < runStart) return; let n = 0; dAct.fills.forEach(f => { if (f.date !== d || f.t !== t || f.blocked) return; const s = DL.KINDS[f.kind].side * (dir === 'short' ? -1 : 1); n += f.status === 'exit' ? (s < 0 ? -f.shares : 0) : (s > 0 ? +f.shares : 0); }); if (n > 0) modeBad.push({ date: d, t, why: `選當沖，收盤還有 ${n / 1000} 張沒平掉` }); });
  // 收盤後（13:30 後）算的是下一個交易日；已記下、還沒結束的其他單也要佔用當天額度
  const orderDay = isTd(today) && hm <= '13:30' ? today : nextTdAfter(today), held = (t, dir) => dAct.open.some(o => o.t === t && o.dir === dir), doneOn = (t, d) => dAll.fills.some(f => f.date === d && f.t === t && !f.blocked);
  const reserved = checks.filter(c => c.st !== 'none' && c.date === orderDay && !held(c.t, c.dir) && !doneOn(c.t, c.date)).reduce((a, c) => { const z = TLX.sizing({ dir: c.dir, entry: c.entry, stop: c.stop, limit: 1, lots: c.lots, disc: dOpt.disc, mode: c.mode, etf: c.t === '0053' }); return a + (z && !z.bad ? z.loss : 0); }, 0);
  const todayPnl = dAll.fills.filter(f => f.date === orderDay && !f.blocked).reduce((a, f) => a + (f.realized || 0), 0) + dAll.fills.filter(f => f.date === orderDay && f.status === 'old').reduce((a, f) => a + (f.oldPnl || 0), 0), busy = (() => { try { const b = JSON.parse(cfg.busy || 'null'); return b && b.date === orderDay ? b.st : ''; } catch (e) { return ''; } })(), dayLimit = Math.round(lim.limit * (busy === 'y' ? 0.5 : 1)), left = Math.max(0, dayLimit + Math.min(0, todayPnl) - reserved);
  // v1.7.0 事後檢查：放空成交價離當天漲停 3% 以內 → 違反紀律
  const nearSeen = {}; dAct.fills.forEach(f => { const r = f.t !== '0053' && !f.blocked && f.status !== 'exit' && DL.KINDS[f.kind].side < 0 ? ref(f.t, f.date) : null; if (!r) return; const g = TLA.limUp(r) / f.price - 1, k = f.date + f.t; if (g <= 0.03 && !nearSeen[k]) { nearSeen[k] = 1; modeBad.push({ date: f.date, t: f.t, why: `在離漲停 ${Math.max(0, g * 100).toFixed(1)}% 的地方放空` }); } });
  modeBad.sort((a, b) => a.date < b.date ? -1 : 1);
  const recons = (user.recons || []).filter(r => r.date >= runStart).map(r => { const app = dAct.recon[r.date + '|' + r.t] || 0; if (dAct.recon[r.date + '|' + r.t] == null && dAct.fills.some(f => f.date === r.date && f.t === r.t && f.status === 'old')) { const O = dAct.fills.filter(f => f.date === r.date && f.t === r.t && f.status === 'old'), unk = O.some(f => f.oldPnl == null), est = O.reduce((a, f) => a + (f.oldPnl || 0), 0); return unk ? { ...r, app: null, diff: 0, ok: true, old: true, unk } : { ...r, app: est, diff: r.broker - est, ok: Math.abs(r.broker - est) <= oldTol(r.date, r.t), old: true }; } return { ...r, app, diff: r.broker - app, ok: Math.abs(r.broker - app) <= 1 }; });
  // 目前部位的停損參考
  for (const o of dAct.open) {
    const pl = Object.values(plansBy).filter(p => (p.items || []).some(x => x.t === o.t && x.act === 'open' && x.stop)).pop(), it = pl && pl.items.find(x => x.t === o.t && x.act === 'open');
    // v1.6.0：預設 3%，加碼後只能縮緊；計畫或停損計算機記下更緊的就用更緊的
    const extra = checks.filter(c => c.st !== 'none' && c.t === o.t && c.dir === o.dir && c.date >= o.d0).map(c => c.stop).concat(it && it.stop ? [it.stop] : []);
    o.stop = TLX.posStop(dAct.fills, o.t, o.dir, extra); o.close = px(o.t, last, 'c');
    o.breach = o.close != null && (o.dir === 'long' ? o.close <= o.stop : o.close >= o.stop);
  }
  // ---------- v1.9.0 開盤前訊號 ----------
  const IH = data.intlHist, th = TLP.thresholds(IH), sigDay = isTd(today) && hm <= '13:30' ? today : nextTdAfter(today), preAll = user.pre || [], preRow = d => (preAll.find(x => x.date === d) || {}).v;
  const prevTdOf = d => { let x = addDays(d, -1); for (let k = 0; k < 30 && !isTd(x); k++) x = addDays(x, -1); return x; }, lampPrev = prevTdOf(sigDay);
  const pat = TLP.patterns(px, ref, cal), patDay = last === lampPrev, lamp = TLP.lamps(preRow(sigDay), sigDay, lampPrev, th), soxLv = lamp.L[0].lv;
  const sg = { ready: Array.isArray(user.pre), day: sigDay, at: (preAll.find(x => x.date === sigDay) || {}).at || '', th, lamp, pat, cups: TLP.cups(px, ref, cal), u: TLP.bowlMk(px, ref, cal), soxOf: d => TLP.soxOf(IH && IH['^SOX'], preRow(d), d, prevTdOf(d)), patDay, sox: { dn: TLP.afterSox(IH, px, ref, cal, th.sox, -1), up: TLP.afterSox(IH, px, ref, cal, th.sox, 1) }, soxLv, rec: TLP.record(preAll, cal, th, px, ref), dt: TLP.dayTrade(user.dt, (t, d) => (M.s[t] || { vol: {} }).vol[d], px, ref, cal) };
  const condX = (user.conds || []).filter(c => c.date === sigDay).pop() || null; sg.cond = condX ? { ...condX, j: TLP.judge(condX.conds, lamp, patDay ? pat[condX.t] : null) } : null; sg.condReady = Array.isArray(user.conds);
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
  const planX = plansBy[X] || null, planXAll = plansAll.filter(p => p.fill === X);
  const revealed = !!planX;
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
  const filled = new Set(Object.keys(plansBy));
  const tdays = started ? cal.filter(d => d >= runStart) : [];
  const missed = tdays.filter(d => !filled.has(d));
  let missStreak = 0; for (let k = tdays.length - 1; k >= 0 && !filled.has(tdays[k]); k--) missStreak++;

  // 今日規則判斷
  const diag = diagnose(M, '2Q', last);
  const quotes = {}; for (const t of M.all) { const S = M.s[t], tr = S.trading, n = tr.length; quotes[t] = { close: S.native_c[tr[n - 1]], prev: S.native_c[tr[n - 2]], day: tr[n - 1] }; }

  return { now, today, hm, vn: null, phase, runStart, start, capital, cfg, M, last, X, dataReady, revealed, dForX, bSignal, cSignal, cNeedReview,
    actx, limitLast, holders: TLA.holders(user.holders || []),
    acc, R, decs, reviews, plansAll, plansBy, planX, planXAll, dAct, dPlan, human, hist, stmtReady, loss, missing, weakest, checks, checkReady, modeOf, modeBad, orderDay, reserved, todayPnl, left, busy, dayLimit, lossOnly, refOf: ref, peT: t => (M.pe[t + 'TTM'] || {})[last], sig: sg, kb: user.kb || [], kbReady: Array.isArray(user.kb), recons, dOpt, missed, missStreak, diag, quotes, started, armed, tdays, fillFor, isTd, pdca: started ? pdca() : null };

  // ---------- 檢討（PDCA）統計 ----------
  function pdca() {
    const orig = Object.values(plansBy), after = plansAll.filter(p => p.after);
    const items = orig.flatMap(p => (p.items || []).map(it => ({ ...it, fill: p.fill, reasons: p.reasons, conf: p.conf, late: p.late })));
    // v1.6.0 盤感準不準：下單前勾的，和那筆交易的結果
    const tape = {}; for (const x of dAct.trades) { const c = checks.filter(z => z.st !== 'none' && z.date === x.d0 && z.t === x.t && z.dir === x.dir).pop(); for (const k of (c && c.tape) || []) { const o = tape[k + (x.dir === 'short' ? '→放空' : '→買進')] = tape[k + (x.dir === 'short' ? '→放空' : '→買進')] || { n: 0, win: 0, sum: 0 }; o.n++; if (x.pnl > 0) o.win++; o.sum += x.pnl; } }
    const acts = { open: items.filter(x => x.act === 'open' && x.dir === 'long').length, short: items.filter(x => x.act === 'open' && x.dir === 'short').length,
      close: items.filter(x => x.act === 'close').length, hold: items.filter(x => x.act === 'hold').length, none: orig.filter(p => !(p.items || []).length).length,
      modified: after.length, missed: missed.length, late: orig.filter(p => p.late).length };
    const T = dAct.trades, wins = T.filter(x => x.pnl > 0), dts = T.filter(x => x.dayTrade);
    const tstat = arr => ({ n: arr.length, win: arr.length ? arr.filter(x => x.pnl > 0).length / arr.length : null, avg: arr.length ? arr.reduce((s, x) => s + x.pnl, 0) / arr.length : null, sum: arr.reduce((s, x) => s + x.pnl, 0) });
    // 盤中出場價 vs 當天收盤：多單賣得比收盤高＝止損有效／賣得比收盤低＝砍在低點（空單相反）
    const exits = dAct.fills.filter(f => f.status === 'exit' && !f.blocked).map(f => { const c = px(f.t, f.date, 'c'); if (c == null) return null; const k = DL.KINDS[f.kind]; const better = k.side < 0 ? f.price - c : c - f.price; return { ...f, close: c, edge: better * f.shares }; }).filter(Boolean);
    const unplanned = dAct.viol.length;
    const violBy = {}; for (const f of dAct.viol) violBy[f.status] = (violBy[f.status] || 0) + 1;
    // 行為標籤（你自己標的，主觀）：次數與相關已實現損益（只供參考，不和拆解相加）
    const tagBy = {}; for (const f of dAct.fills) if (f.tag) { const o = tagBy[f.tag] = tagBy[f.tag] || { n: 0, pnl: 0 }; o.n++; o.pnl += f.realized || 0; }
    // 追價：計畫內進場價比當天開盤價高（做多）／低（放空）多少
    const ents = dAct.fills.filter(f => !f.viol && !f.blocked && f.status !== 'exit').map(f => { const o = px(f.t, f.date, 'o'); if (o == null) return null; const side = DL.KINDS[f.kind].side; return { pct: side * (f.price - o) / o, cost: side * (f.price - o) * f.shares }; }).filter(Boolean);
    const chase = { n: ents.length, avg: ents.length ? ents.reduce((a, x) => a + x.pct, 0) / ents.length : 0, cost: ents.reduce((a, x) => a + x.cost, 0), worse: ents.filter(x => x.pct > 0).length };
    const byReason = {};
    for (const x of T) { const p = plansBy[x.d0], rs = p && p.reasons && p.reasons.length ? p.reasons : ['（未選）']; for (const r of rs) { const o = byReason[r] = byReason[r] || { n: 0, s: 0 }; o.n++; o.s += x.pnl; } }
    return { acts, tape, trades: tstat(T), long: tstat(T.filter(x => x.dir === 'long')), short: tstat(T.filter(x => x.dir === 'short')), dayTrade: tstat(dts),
      exits, exitGood: exits.filter(x => x.edge > 0).length, exitBad: exits.filter(x => x.edge < 0).length, exitEdge: exits.reduce((s, x) => s + x.edge, 0),
      gap: dAct.pnl - dPlan.pnl, maxInvested: dAct.maxInvested, unplanned, violBy, tagBy, chase, human, byReason, breaches: dAct.open.filter(o => o.breach).length,
      limitExits: TLA.limitExits(dAct.fills, cal.filter(d => d >= runStart), actx),
      costs: { B: R.B.log.costs, C: R.C.log.costs, D: dAct.costs }, cReview: R.C.cReview };
  }
}

/* v1.8.0 今日流程：每一步的狀態
 * done 做完｜now 現在該做｜later 還沒到｜skip 今天不用｜miss 漏掉了；f：{ mk: 看過市場頁的日期, no: 按「今天沒成交」的日期 } */
function flow(m, f) {
  const D = m.isTd(m.today) ? m.today : m.fillFor(m.today + 'T23:59:00'), pre = m.today < D || m.hm < '09:00', shut = m.today === D && m.hm > '13:30', early = !pre && m.hm < '09:30', p = m.plansBy[D], act = p && (p.items || []).some(x => x.act === 'open' || x.act === 'close');
  const F = m.dAct.fills.filter(x => x.date === D && (!x.blocked || x.status === 'old')), Fn = F.filter(x => x.status !== 'old'), C = m.checks.filter(c => c.date === D && c.st !== 'none'), wait = C.filter(c => !c.st), quiet = !F.length && !C.length && ((p && !act) || f.no === D);
  const ex = [...new Set(F.filter(x => x.status === 'exit').map(x => x.t))], rc = ex.map(t => m.recons.filter(r => r.date === D && r.t === t).pop()), S = [], add = (k, st, note) => S.push({ k, st, note: note || '' });
  add('market', f.mk === D || !pre ? 'done' : 'now');
  add('plan', p ? 'done' : pre ? 'now' : 'miss', p ? (p.late ? '補登' : act ? '已送出' : '今天不交易') : pre ? '' : '忘了填，按這裡補登');
  const nr = D === m.X ? m.cNeedReview : null, nd = nr && nr.done && (nr.done.s2At || !nr.done.envAt); add('ai', D !== m.X ? 'skip' : !m.revealed ? 'later' : nr && !nd ? 'now' : 'skip', nr && nd ? '審查完成' : D === m.X && !m.revealed ? '送出計畫後才知道' : nr ? '' : '今天沒有訊號'); if (nr && nd) S[2].st = 'done';
  add('calc', C.length ? 'done' : quiet ? 'skip' : pre ? 'later' : Fn.length ? 'miss' : shut ? 'skip' : early ? 'later' : 'now', C.length ? `記下 ${C.length} 筆` : Fn.length ? '有成交，但沒有先算' : '');
  add('cond', wait.length ? 'now' : C.length ? 'done' : quiet || shut || F.length ? 'skip' : 'later', wait.length ? `還有 ${wait.length} 筆沒掛` : C.length ? '都掛好了' : '');
  add('fill', F.length ? 'done' : quiet ? 'skip' : shut ? 'now' : 'later', F.length ? `${F.length} 筆` : '');
  add('recon', quiet ? 'skip' : F.length && !ex.length ? 'skip' : ex.length && rc.every(r => r && r.ok) ? 'done' : F.length && shut ? 'now' : 'later', F.length && !ex.length ? '沒有賣出結算，不用對' : rc.some(r => r && !r.ok) ? '金額對不起來，請檢查' : '');
  // 只留一個「現在」：還沒掛的條件單最優先，其他照順序
  const nows = S.filter(x => x.st === 'now'), cur = nows.find(x => x.k === 'cond') || nows[0] || null; nows.forEach(x => { if (x !== cur) x.st = 'todo'; });
  const todo = S.filter(x => x.st !== 'skip' && x.k !== 'market' && x.k !== 'ai'), done = todo.filter(x => x.st === 'done').length;
  return { D, pre, early, shut, quiet, steps: S, cur: cur && cur.k, done, total: todo.length, end: !cur && !S.some(x => x.st === 'miss') && (quiet || shut), upd: m.last >= D };
}
/* v1.9.6 簡化成 3 步：① 寫計畫 ② 掛停損單 ③ 輸入成交。f 另加 { cond: 按「掛好了」的日期, full: 按「都輸入完了」的「日期:筆數」 } */
function flow3(m, f) {
  const w = flow(m, f), { D, pre, shut, quiet } = w, p = m.plansBy[D], op = p && !p.late ? (p.items || []).filter(x => x.act === 'open') : [], F = m.dAct.fills.filter(x => x.date === D && !x.splitOf && (!x.blocked || x.status === 'old')), Fn = F.filter(x => x.status !== 'old'), C = m.checks.filter(c => c.date === D && c.st !== 'none'), wait = C.filter(c => !c.st).length, S = [], add = (k, st, note) => S.push({ k, st, note: note || '' });
  const pl = w.steps.find(x => x.k === 'plan'); add('plan', pl.st === 'todo' ? 'now' : pl.st, pl.note);
  const ok = f.cond === D || (C.length && !wait); add('cond', wait && !pre ? 'now' : ok && !pre ? 'done' : shut ? (Fn.length ? 'miss' : 'skip') : quiet || (p && !op.length && !Fn.length) ? 'skip' : pre ? 'later' : op.length || Fn.length ? 'now' : 'later', pre ? '' : wait ? `還有 ${wait} 筆沒掛` : ok ? '掛好了' : shut && Fn.length ? (f.ack === D ? '漏了，已知道' : '有成交，沒有掛停損單') : ''); const cs = S[S.length - 1]; if (cs.st === 'miss' && f.ack === D) cs.ack = true;
  const nm = [...new Set(F.map(x => NAMES[x.t] || x.t))].join('、'), lack = op.filter(x => !F.some(y => y.t === x.t)).map(x => NAMES[x.t] || x.t), bad = m.recons.some((r, i) => r.date === D && !r.ok && !m.recons.slice(i + 1).some(z => z.date === D && z.t === r.t)), full = f.full === D + ':' + F.length;
  add('fill', quiet ? 'skip' : !shut ? 'later' : bad ? 'now' : F.length && full ? 'done' : 'now', bad ? '金額對不起來，請檢查' : !F.length ? '' : full || !shut ? `${F.length} 筆：${nm}` : `已輸入 ${F.length} 筆：${nm}。${lack.length ? `計畫裡的${lack.join('、')}還沒輸入` : '還有別的嗎？'}`);
  const nows = S.filter(x => x.st === 'now'), cur = nows.find(x => x.k === 'cond') || nows[0] || null; nows.forEach(x => { if (x !== cur) x.st = 'todo'; });
  return { D, pre, early: w.early, shut, quiet, steps: S, cur: cur && cur.k, n: F.length, ask: !!cur && cur.k === 'fill' && F.length > 0 && !bad, ai: w.steps.some(x => x.k === 'ai' && (x.st === 'now' || x.st === 'todo')), end: !cur && (quiet || shut), upd: w.upd };
}
const api = { flow, flow3, build, nowTW, nowVN, reasonNow, REASONS, REASONS_BY, REASON_GROUPS, MIND, EXITR, INVAL, reasonSide, reasonWarn, ACCOUNTS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLM = api;
})(this);
