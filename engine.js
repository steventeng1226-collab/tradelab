/* TradeLab 引擎 v1.0.2 — 移植自回測引擎 v1.0.1（Python），瀏覽器與 node 共用
   資料：px[ticker] = {ts,o,c,v,splits}（Yahoo 原樣）、ref（靜態歷史 EPS／股利／減資）、user（Sheets 紀錄） */
(function (root) {
'use strict';
const ENGINE_VERSION = '1.0.2';
const TICKERS = ['2327', '2492', '3026', '0053'], STOCKS = ['2327', '2492', '3026'];
const NAMES = { '2327': '國巨', '2492': '華新科', '3026': '禾伸堂', '0053': '0053', '6173': '信昌電' };
const EXTRA = ['6173'];   // v1.9.21 只給 D 組看（股價、圖、統計），A～C 不交易、不算進交易日曆
const FEE = 0.001425, FEE_MIN = 20, TAX_STK = 0.003, TAX_ETF = 0.001, SLIP = 0.001, LOT = 1000;

// ---------- 小工具 ----------
const pyRound = x => { const f = Math.floor(x), d = x - f; if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1; return Math.round(x); };
const fee = x => x > 0 ? Math.max(FEE_MIN, pyRound(x * FEE)) : 0;
const dnum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
const ddiff = (a, b) => dnum(a) - dnum(b);
const tsDay = ts => new Date((ts + 8 * 3600) * 1000).toISOString().slice(0, 10);
const bisectL = (a, x) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };
const bisectR = (a, x) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; };
const pstdev = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / a.length); };
// 台灣時間 'YYYY-MM-DDTHH:MM' → [日期, 時分]
const twParts = iso => [iso.slice(0, 10), iso.slice(11, 16)];

// ---------- 價格序列 ----------
function Series(t, raw) {
  const rows = {};
  raw.ts.forEach((ts, i) => { if (raw.c[i] == null || raw.o[i] == null) return; rows[tsDay(ts)] = { o: raw.o[i], c: raw.c[i], v: raw.v[i] || 0 }; });
  this.t = t; this.days = Object.keys(rows).sort();
  this.adj_c = {}; this.adj_o = {}; this.vol = {};
  for (const k of this.days) { this.adj_c[k] = rows[k].c; this.adj_o[k] = rows[k].o; this.vol[k] = rows[k].v; }
  const ev = Object.entries(raw.splits || {}).map(([k, x]) => [tsDay(+k), x[0] / x[1]]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  this.trading = this.days.filter(k => this.vol[k] > 0);
  this.events = [];
  for (const [day, r] of ev) {
    const bi = bisectL(this.trading, day) - 1, ai = bisectL(this.trading, day);
    if (bi < 0 || ai >= this.trading.length) { this.events.push({ date: day, r, yahoo_adjusted: true }); continue; }
    const lr = Math.log(this.adj_c[this.trading[ai]] / this.adj_c[this.trading[bi]]);
    const adjusted = !(Math.abs(Math.log(r)) > 0.3 && Math.abs(lr + Math.log(r)) < Math.abs(lr));
    this.events.push({ date: day, r, yahoo_adjusted: adjusted });
  }
  this.native_c = {}; this.native_o = {}; this.full_c = {};
  for (const k of this.days) {
    let f = 1, g = 1;
    for (const e of this.events) if (e.date > k) { if (e.yahoo_adjusted) f *= e.r; g *= e.r; }
    this.native_c[k] = this.adj_c[k] * f; this.native_o[k] = this.adj_o[k] * f;
    this.full_c[k] = this.native_c[k] / g;              // 全部事件回溯調整，算均線、波動用
  }
}
Series.prototype.factorBetween = function (a, b) { let f = 1; for (const e of this.events) if (a < e.date && e.date <= b) f *= e.r; return f; };

// ---------- 市場 ----------
function Market(px, ref, user) {
  user = user || {};
  this.s = {}; for (const t of TICKERS) this.s[t] = new Series(t, px[t]);
  const set = new Set(); for (const t of TICKERS) this.s[t].trading.forEach(d => set.add(d));
  this.cal = [...set].sort();
  const cal = this.cal;
  const ALL = TICKERS.concat(EXTRA.filter(t => px[t] && px[t].ts && px[t].ts.length)); for (const t of ALL) if (!this.s[t]) this.s[t] = new Series(t, px[t]); this.all = ALL;
  this.nextTd = d => { const i = bisectR(cal, d); return i < cal.length ? cal[i] : null; };
  this.tdOnAfter = d => { const i = bisectL(cal, d); return i < cal.length ? cal[i] : null; };
  const kfOf = (ann, time) => (time && time.slice(0, 5) < '13:30') ? this.tdOnAfter(ann) : this.nextTd(ann);
  const deadline = (y, q) => q === 1 ? (y >= 2013 ? `${y}-05-15` : `${y}-04-30`) : q === 2 ? (y >= 2013 ? `${y}-08-14` : `${y}-08-31`)
    : q === 3 ? (y >= 2013 ? `${y}-11-14` : `${y}-10-31`) : `${y + 1}-03-31`;
  // 華新科、禾伸堂：累計 EPS（靜態＋使用者季報輸入）
  this.epsTab = {};
  for (const t of ['2492', '3026']) {
    const m = {};
    for (const r of ref.eps.filter(x => x.t === t)) m[r.y + 'Q' + r.q] = { y: r.y, q: r.q, ytd: r.ytd, kf: r.ann ? kfOf(r.ann, r.time) : this.nextTd(deadline(r.y, r.q)), basis: r.ann ? '實際公告' : '法定期限' };
    for (const r of (user.eps || []).filter(x => x.t === t)) m[r.y + 'Q' + r.q] = { y: r.y, q: r.q, ytd: r.eps, kf: kfOf(r.ann, r.time), basis: '使用者輸入' };
    this.epsTab[t] = m;
  }
  // 國巨：官方累計分子
  this.yg = ref.yg.map(x => ({ ...x }));
  for (const r of (user.eps || []).filter(x => x.t === '2327')) {
    const p = r.q === 4 ? r.y + 'FY' : r.y + 'Q' + r.q;
    this.yg = this.yg.filter(x => x.p !== p);
    this.yg.push({ y: r.y, q: r.q, p, v: r.ni, kf: kfOf(r.ann, r.time) });
  }
  this.ygShares = ref.yg_shares.concat((user.shares || []).map(x => [x.date, x.shares])).sort((a, b) => a[0] < b[0] ? -1 : 1);
  // 股利、減資
  const divs = ref.div.concat(user.div || []);
  this.div = {}; for (const t of ALL) this.div[t] = {};
  for (const x of divs) if (this.div[x.t]) this.div[x.t][x.ex] = [x.amt, x.pay || addDays(x.ex, 30)];
  this.ev = {}; this.refund = {}; this.crWin = {};
  for (const t of ALL) {
    this.ev[t] = {}; this.refund[t] = {};
    for (const e of this.s[t].events) this.ev[t][e.date] = e.r;
    for (const a of ref.act.concat(user.act || []).filter(x => x.t === t))
      for (const e of this.s[t].events)
        if (Math.abs(e.r - a.r) < 1e-3 && Math.abs(ddiff(e.date, a.date)) < 40) {
          const pay = a.pay || e.date; this.refund[t][e.date] = [a.refund, pay > e.date ? pay : e.date];
        }
    this.crWin[t] = this.s[t].events.filter(e => e.r < 1).map(e => e.date);
  }
  // 本益比
  this.pe = {}; this.eps = {}; this.flag = {};
  for (const t of STOCKS) for (const b of ['TTM', '2Q']) {
    const pe = {}, ep = {}, fl = {}, S = this.s[t];
    for (const day of cal) {
      if (!(day in S.native_c)) continue;
      const [e, f] = t === '2327' ? this.ygEps(day, b) : this.tabEps(t, day, b);
      ep[day] = e; fl[day] = f; pe[day] = (e != null && e > 0) ? S.native_c[day] / e : null;
    }
    this.pe[t + b] = pe; this.eps[t + b] = ep; this.flag[t + b] = fl;
  }
  // 均線、波動
  this.ma5 = {}; this.vol60 = {};
  for (const t of STOCKS) {
    const S = this.s[t], tr = S.trading, m = {}, v = {};
    for (let i = 0; i < tr.length; i++) {
      if (i >= 4) { let s = 0; for (let j = i - 4; j <= i; j++) s += S.full_c[tr[j]]; m[tr[i]] = s / 5; }
      if (i >= 60) { const r = []; for (let j = i - 59; j <= i; j++) r.push(Math.log(S.full_c[tr[j]] / S.full_c[tr[j - 1]])); v[tr[i]] = pstdev(r) * Math.sqrt(250); }
    }
    this.ma5[t] = m; this.vol60[t] = v;
  }
  this.qcache = {};
}
function addDays(s, n) { return new Date((dnum(s) + n) * 864e5).toISOString().slice(0, 10); }

Market.prototype.ygShares_ = function (day) { let s = this.ygShares[0][1]; for (const [a, v] of this.ygShares) if (a <= day) s = v; return s; };
Market.prototype.ygCell = function (y, q, day) {
  const vs = this.yg.filter(x => x.y === y && x.q === q && x.kf && x.kf <= day).sort((a, b) => a.kf < b.kf ? -1 : a.kf > b.kf ? 1 : 0);
  return [vs.length ? vs[vs.length - 1].v : null, vs.length];
};
Market.prototype.ygLatest = function (day) {
  let best = null;
  for (const x of this.yg) {
    const self = x.p === (x.q === 4 ? x.y + 'FY' : x.y + 'Q' + x.q);
    if (self && x.kf && x.kf <= day && (!best || x.y * 10 + x.q > best[0] * 10 + best[1])) best = [x.y, x.q];
  }
  return best;
};
Market.prototype.ygEps = function (day, basis) {
  const lt = this.ygLatest(day); if (!lt) return [null, 'none'];
  const [Y, Q] = lt, c = (y, q) => this.ygCell(y, q, day)[0];
  let num, flag = 'ok';
  if (basis === 'TTM') {
    if (Q === 4) num = c(Y, 4);
    else {
      const fy = c(Y - 1, 4), cur = c(Y, Q), pre = c(Y - 1, Q);
      if (fy == null || cur == null || pre == null) return [null, 'incomplete'];
      num = fy + cur - pre;
      const fv = this.ygCell(Y - 1, 4, day)[1], pv = this.ygCell(Y - 1, Q, day)[1];
      if ((pv > 1) !== (fv > 1) && (Y - 1 === 2016 || Y - 1 === 2017)) flag = 'mixed';
    }
  } else {
    if (Q === 1) { const a = c(Y, 1), b = c(Y - 1, 4), e = c(Y - 1, 3); if (a == null || b == null || e == null) return [null, 'incomplete']; num = (a + b - e) * 2; }
    else if (Q === 2) num = c(Y, 2) * 2;
    else if (Q === 3) num = (c(Y, 3) - c(Y, 1)) * 2;
    else num = (c(Y, 4) - c(Y, 2)) * 2;
    if (Y === 2016 || Y === 2017 || (Y === 2018 && Q === 1)) flag = 'mixed';
  }
  return [num / this.ygShares_(day), flag];
};
Market.prototype.tabEps = function (t, day, basis) {
  const tab = this.epsTab[t], S = this.s[t];
  const v = (y, q) => { const r = tab[y + 'Q' + q]; if (!r || !r.kf || r.kf > day) return null; return r.ytd / S.factorBetween(r.kf, day); };
  let lt = null; for (const k in tab) { const r = tab[k]; if (r.kf && r.kf <= day && (!lt || r.y * 10 + r.q > lt[0] * 10 + lt[1])) lt = [r.y, r.q]; }
  if (!lt) return [null, 'none'];
  const [Y, Q] = lt, need = [];
  let num;
  if (basis === 'TTM') { if (Q === 4) need.push([Y, 4]); else need.push([Y - 1, 4], [Y, Q], [Y - 1, Q]); }
  else need.push(...(Q === 1 ? [[Y, 1], [Y - 1, 4], [Y - 1, 3]] : Q === 2 ? [[Y, 2]] : Q === 3 ? [[Y, 3], [Y, 1]] : [[Y, 4], [Y, 2]]));
  const vals = need.map(([y, q]) => v(y, q)); if (vals.some(x => x == null)) return [null, 'incomplete'];
  if (basis === 'TTM') num = Q === 4 ? vals[0] : vals[0] + vals[1] - vals[2];
  else num = Q === 1 ? (vals[0] + vals[1] - vals[2]) * 2 : Q === 2 ? vals[0] * 2 : (vals[0] - vals[1]) * 2;
  return [num, 'ok'];
};
Market.prototype.clean = function (t, b, day) {
  if (!(this.s[t].vol[day] > 0)) return false;
  if (this.flag[t + b][day] !== 'ok' || this.pe[t + b][day] == null) return false;
  for (const e of this.crWin[t]) if (Math.abs(ddiff(day, e)) <= 15) return false;
  return true;
};
Market.prototype.quantiles = function (b, W, qmin) {
  W = W || 750; qmin = qmin || 250; const key = b + W;
  if (this.qcache[key]) return this.qcache[key];
  const res = {};
  for (const t of STOCKS) {
    const win = [], sv = [], out = {};
    this.cal.forEach((day, i) => {
      if (sv.length >= qmin) {
        const n = sv.length, P = p => { const x = p * (n - 1), lo = Math.floor(x); return sv[lo] + (sv[Math.min(lo + 1, n - 1)] - sv[lo]) * (x - lo); };
        const pe = this.pe[t + b][day];
        out[day] = { p25: P(.25), p50: P(.5), p75: P(.75), n, pct: pe ? bisectL(sv, pe) / n * 100 : null };
      }
      if (this.clean(t, b, day)) { const v = this.pe[t + b][day]; win.push([i, v]); sv.splice(bisectL(sv, v), 0, v); }
      while (win.length && win[0][0] <= i + 1 - W) { const v = win.shift()[1]; sv.splice(bisectL(sv, v), 1); }
    });
    res[t] = out;
  }
  this.qcache[key] = res; return res;
};

// ---------- 帳戶模擬 ----------
// mode: A / Ap / B（固定規則）/ C（規則＋AI 審查）/ D（自主決策）/ S（即時追價影子線）
function simulate(M, o) {
  o = Object.assign({ basis: '2Q', cool: 20, reset: false, exit_q: 'p75', W: 750, capital: 1500000, start: '2018-01-02', end: null,
    mode: 'B', etf_pct: 0.5, pos_cap: 0.25, risk_cap: 0.025, stop: 0.10, cash_min: 0.10, decisions: [], reviews: [], preStart: false, bSignals: null }, o);
  const { basis, cool, reset, exit_q, capital, stop, pos_cap, risk_cap, cash_min, mode } = o;
  const Q = M.quantiles(basis, o.W), s = M.s;
  const cal = M.cal.filter(x => x >= o.start && (!o.end || x <= o.end));
  const last = {}; let cash = capital, etf = 0, pos = null, pending = null;
  const recv = [], cd = {}, nav = [], trades = [], fills = [], log = { signals: 0, blocked: 0, multi: 0, unfilled: 0, risk_cut: 0, costs: 0 };
  const cReview = [];   // C 組：每個訊號的審查結果
  const sigs = [];      // 本帳戶產生的買進訊號（給 C 組比對）
  const delayed = new Set();   // C 組：AI 延後、仍待重新審查的標的
  const etfTarget = mode === 'A' ? 0.995 : o.etf_pct;
  const px = (t, d, k) => (k === 'o' ? s[t].native_o : s[t].native_c)[d];
  const recvSum = () => recv.reduce((a, x) => a + x[1], 0);
  const prevClose = (t, day) => { const tr = s[t].trading, i = bisectL(tr, day) - 1; return i >= 0 ? px(t, tr[i]) : null; };
  // D、S：依成交日整理原始決策
  const dq = {};
  if (mode === 'D' || mode === 'S') for (const d of o.decisions) {
    if (!d.original) continue;
    const key = (mode === 'S' && d.impIntraday && d.impPrice) ? d.impDay : d.fill;   // 影子線：盤中衝動當天以當下報價成交
    if (key && key >= o.start) (dq[key] = dq[key] || []).push(d);
  }
  const navNow = (day) => { const ev = etf * (last['0053'] ? px('0053', last['0053']) : 0), sv = pos ? pos.sh * px(pos.t, last[pos.t]) : 0; return cash + recvSum() + ev + sv; };
  const closePiece = (day, i, sh, gross, f, tx, reason, p1) => {   // 賣出一部分
    const frac = sh / pos.sh, cost = pos.cost * frac, inc = pos.inc * frac, pnl = gross - f - tx + inc - cost;
    trades.push({ t: pos.t, d0: pos.d0, d1: day, days: i - pos.i0, lots: sh / LOT, lotsBuy: pos.lots0, pnl, ret: pnl / cost, reason, p0: pos.p0, p1,
      pe0: pos.pe0, eps0: pos.eps0, nav0: pos.nav0, posPct: pos.posPct });
    pos.cost -= cost; pos.inc -= inc; pos.sh -= sh; pos.lots -= sh / LOT;
    if (pos.sh < 1) pos = null;
  };
  const buyLots = (t, lots, p, day, i, extra) => {   // 買進（含加碼）
    const c_ = lots * LOT * p, f = fee(c_);
    const nv = navNow(day);          // 先算淨值再扣現金（v1.0.1 修正：避免部位占比高估）
    cash -= c_ + f;
    let add = null;
    if (pos) { add = { avgCost: pos.cost / pos.sh, atLoss: (pos.sh * p + pos.inc) < pos.cost }; pos.sh += lots * LOT; pos.lots += lots; pos.cost += c_ + f; pos.adds = (pos.adds || 0) + 1; }
    else pos = Object.assign({ t, sh: lots * LOT, lots, lots0: lots, cost: c_ + f, d0: day, i0: i, inc: 0, nav0: nv, p0: p / (1 + SLIP), posPct: c_ / nv }, extra || {});
    fills.push({ day, t, side: 'buy', lots, price: p, cost: c_ + f, add, posPct: pos.sh * p / nv });
  };

  // 收盤後產生買進訊號（B 組規則；C 組只審查 B 組當天的訊號或自己延後的標的）
  function genSignal(day, i, nv, cashOverride) {
    const cashNow = cashOverride ?? cash;
    const cands = [];
    for (const t of STOCKS) {
      if (!(s[t].vol[day] > 0)) continue;
      const qq = Q[t][day], pe = M.pe[t + basis][day];
      const zone = qq && pe && M.flag[t + basis][day] === 'ok' && pe <= qq.p25;          // 估值仍在 P25 以下
      if (!zone) { delayed.delete(t); continue; }                                       // 延後的標的離開估值區才取消
      if (!((day in M.ma5[t]) && s[t].full_c[day] > M.ma5[t][day])) continue;           // 未站上 5 日線：今天不產生訊號
      if (mode === 'C' && !((o.bSignals && o.bSignals[day] === t) || delayed.has(t))) continue;
      const c = cd[t]; if (c && (i - c.i < cool || c.need)) continue;
      log.signals++;
      const c_ = px(t, day); let lots = 0;
      for (let L = 1; L < 50; L++) {
        const v_ = L * LOT * c_ * (1 + SLIP), f = fee(v_), est = v_ * stop + f + fee(v_ * (1 - stop)) + v_ * (1 - stop) * TAX_STK;
        if (v_ <= pos_cap * nv && est <= risk_cap * nv && cashNow - v_ - f >= cash_min * nv) lots = L; else break;
      }
      if (!lots) { log.blocked++; continue; }
      cands.push({ t, pct: qq.pct, vol: M.vol60[t][day] ?? 9, lots, pe, eps: M.eps[t + basis][day], c: c_ });
    }
    if (!cands.length) return;
    if (cands.length >= 2) log.multi++;
    const mn = Math.min(...cands.map(c => c.pct));
    const pk = cands.filter(c => c.pct <= mn + 10).reduce((a, b) => b.vol < a.vol ? b : a);
    pending = { t: pk.t, side: 'buy', lots: pk.lots, prev_close: pk.c, pe: pk.pe, eps: pk.eps, sigDay: day };
    sigs.push({ day, t: pk.t, lots: pk.lots });
  }
  // 起跑前一個交易日收盤就產生訊號，起跑日開盤與 D 組同時成交（v1.0.1）
  if (o.preStart && (mode === 'B' || mode === 'C')) {
    const ci = bisectL(M.cal, o.start), prev = ci > 0 ? M.cal[ci - 1] : null;
    if (prev) {
      const c0 = px('0053', prev) || px('0053', s['0053'].trading[bisectL(s['0053'].trading, prev) - 1]);
      const lots0 = Math.floor(capital * etfTarget / (c0 * (1 + SLIP) * LOT * (1 + FEE))), cost0 = lots0 * LOT * c0 * (1 + SLIP);
      genSignal(prev, -1e9, capital, capital - cost0 - fee(cost0));
    }
  }

  cal.forEach((day, i) => {
    for (const t of TICKERS) if (s[t].vol[day] > 0) last[t] = day;
    for (let k = recv.length - 1; k >= 0; k--) if (recv[k][0] <= day) { cash += recv[k][1]; recv.splice(k, 1); }
    if (etf && M.div['0053'][day]) { const [a, pay] = M.div['0053'][day]; recv.push([pay, etf * a]); }
    if (pos && M.div[pos.t][day]) { const [a, pay] = M.div[pos.t][day]; const amt = pos.sh * a; recv.push([pay, amt]); pos.inc += amt; }
    if (etf && M.ev['0053'][day]) etf *= M.ev['0053'][day];
    if (pos && M.ev[pos.t][day]) { const t = pos.t; if (M.refund[t][day]) { const [a, pay] = M.refund[t][day]; const amt = pos.sh * a; recv.push([pay, amt]); pos.inc += amt; } pos.sh *= M.ev[t][day]; }
    // 開盤
    if (i === 0) {
      const op = px('0053', day, 'o') * (1 + SLIP), lots = Math.floor(capital * etfTarget / (op * LOT * (1 + FEE)));
      const cost = lots * LOT * op, f = fee(cost); cash -= cost + f; etf = lots * LOT; log.costs += f + lots * LOT * px('0053', day, 'o') * SLIP;
      fills.push({ day, t: '0053', side: 'buy', lots, price: op, cost: cost + f });
    }
    if ((mode === 'B' || mode === 'C') && pending && s[pending.t].vol[day] > 0) {
      const t = pending.t, op = px(t, day, 'o'), prev = pending.prev_close;
      if (pending.side === 'buy') {
        let ok = true;
        if (mode === 'C') {
          const rv = o.reviews.filter(r => r.signal === pending.sigDay && r.t === t && r.at <= day + 'T08:30:00').pop();
          const status = !rv ? '未審查' : rv.verdict;
          cReview.push({ sigDay: pending.sigDay, fill: day, t, status, reason: rv ? rv.reason : '' });
          if (status === '延後') delayed.add(t); else delayed.delete(t);
          if (status !== '採用') ok = false;
        }
        if (!ok) pending = null;
        else if (op >= prev * 1.095) { log.unfilled++; pending = null; }
        else {
          const p = op * (1 + SLIP), navO = cash + recvSum() + etf * px('0053', last['0053'], last['0053'] === day ? 'o' : 'c');
          let lots = pending.lots;
          while (lots > 0) {
            const c_ = lots * LOT * p, f = fee(c_), est = c_ * stop + f + fee(c_ * (1 - stop)) + c_ * (1 - stop) * TAX_STK;
            if (c_ <= pos_cap * navO && est <= risk_cap * navO && cash - c_ - f >= cash_min * navO) break; lots--;
          }
          if (lots < pending.lots) log.risk_cut++;
          if (lots > 0) {
            const c_ = lots * LOT * p, f = fee(c_); cash -= c_ + f; log.costs += f + lots * LOT * op * SLIP;
            pos = { t, sh: lots * LOT, cost: c_ + f, d0: day, i0: i, inc: 0, nav0: navO, pe0: pending.pe, eps0: pending.eps, p0: op, lots, lots0: lots, posPct: c_ / navO };
            fills.push({ day, t, side: 'buy', lots, price: p, cost: c_ + f });
          }
          pending = null;
        }
      } else {
        if (op <= prev * 0.905) { log.unfilled++; pending.prev_close = px(t, day); }
        else {
          const p = op * (1 - SLIP), g = pos.sh * p, f = fee(g), tx = pyRound(g * TAX_STK);
          cash += g - f - tx; log.costs += f + tx + pos.sh * op * SLIP;
          fills.push({ day, t, side: 'sell', lots: pos.lots, price: p, reason: pending.reason });
          const reason = pending.reason; closePiece(day, i, pos.sh, g, f, tx, reason, op);
          if (reason === 'stop') cd[t] = { i, need: reset };
          pending = null;
        }
      }
    }
    // D／S：自主決策
    if (mode === 'D' || mode === 'S') {
      const list = (dq[day] || []).concat(pending ? [pending] : []); pending = null;
      for (const d of list) {
        if (!d.act || d.act === 'none' || d.act === 'hold') continue;
        const t = d.t; if (!(s[t].vol[day] > 0)) { pending = d; continue; }
        const op = px(t, day, 'o'), prev = prevClose(t, day);
        const useImp = mode === 'S' && d.impPrice && d.impIntraday;
        const base = useImp ? d.impPrice : op;
        if (d.act === 'buy') {
          if (pos && pos.t !== t) { log.rejected = (log.rejected || 0) + 1; continue; }
          if (!useImp && op >= prev * 1.095) { log.unfilled++; continue; }
          const p = base * (1 + SLIP); let lots = d.lots;
          while (lots > 0 && cash - lots * LOT * p - fee(lots * LOT * p) < 0) lots--;
          if (lots < d.lots) log.risk_cut++;
          if (lots > 0) { buyLots(t, lots, p, day, i, { reasons: d.reasons, conf: d.conf }); log.costs += fee(lots * LOT * p) + lots * LOT * base * SLIP; }
        } else if (d.act === 'sell' || d.act === 'sellall') {
          if (!pos || pos.t !== t) continue;
          if (!useImp && op <= prev * 0.905) { log.unfilled++; pending = d; continue; }
          const p = base * (1 - SLIP), sh = d.act === 'sellall' ? pos.sh : Math.min(pos.sh, d.lots * LOT);
          const g = sh * p, f = fee(g), tx = pyRound(g * TAX_STK);
          cash += g - f - tx; log.costs += f + tx + sh * base * SLIP;
          fills.push({ day, t, side: 'sell', lots: sh / LOT, price: p, reason: 'decision' });
          closePiece(day, i, sh, g, f, tx, 'decision', base);
        }
      }
    }
    // 收盤淨值
    const etfV = etf * px('0053', last['0053']), stkV = pos ? pos.sh * px(pos.t, last[pos.t]) : 0;
    const nv = cash + recvSum() + etfV + stkV;
    nav.push([day, nv, stkV / nv, etfV / nv, pos ? (stkV + pos.inc) / pos.cost - 1 : null, pos ? pos.t : null]);
    if (!(mode === 'B' || mode === 'C') || pending) return;
    if (o.end && day === cal[cal.length - 1] && o.stopLast) return;
    for (const t in cd) { const c = cd[t], qq = Q[t][day], pe = M.pe[t + basis][day]; if (c.need && qq && pe && pe > qq.p25) c.need = false; }
    if (pos) {
      const t = pos.t; if (!(s[t].vol[day] > 0)) return;
      const c_ = px(t, day), qq = Q[t][day], pe = M.pe[t + basis][day], value = pos.sh * c_ + pos.inc;
      let reason = null;
      if (value <= pos.cost * (1 - stop)) reason = 'stop';
      else if (qq && pe && M.flag[t + basis][day] === 'ok' && pe >= qq[exit_q]) reason = 'exit';
      if (reason) pending = { t, side: 'sell', reason, prev_close: c_, pe, sigDay: day };
      return;
    }
    genSignal(day, i, nv);
  });
  return { nav, trades, fills, log, pos, pending, cash, etf, recv: recvSum(), cReview, cd, sigs, delayed: [...delayed] };
}

// ---------- 今日規則判斷（給畫面③） ----------
function diagnose(M, basis, day) {
  const Q = M.quantiles(basis, 750), out = [];
  for (const t of STOCKS) {
    const S = M.s[t], qq = Q[t][day] || {}, pe = M.pe[t + basis][day], eps = M.eps[t + basis][day];
    const tr = S.trading, k = bisectL(tr, day) + (S.vol[day] > 0 ? 1 : 0), win = n => tr.slice(Math.max(0, k - n), k);
    const avg = (arr, f) => arr.length ? arr.reduce((a, d) => a + f(d), 0) / arr.length : null;
    const w20 = win(20), w60 = win(60), w5 = win(6);
    const tech = { ma20: avg(w20, d => S.full_c[d]), ma60: avg(w60, d => S.full_c[d]), vol: S.vol[tr[k - 1]], vol20: avg(w20, d => S.vol[d]),
      chg5: w5.length === 6 ? S.full_c[w5[5]] / S.full_c[w5[0]] - 1 : null, hi20: Math.max(...w20.map(d => S.full_c[d])), lo20: Math.min(...w20.map(d => S.full_c[d])),
      chg1: k >= 2 ? S.full_c[tr[k - 1]] / S.full_c[tr[k - 2]] - 1 : null };
    out.push({ t, name: NAMES[t], close: S.native_c[day], traded: S.vol[day] > 0, eps, pe, p25: qq.p25, p50: qq.p50, p75: qq.p75, pct: qq.pct, tech,
      ma5: M.ma5[t][day], above: S.full_c[day] > M.ma5[t][day], epsOk: eps > 0, peOk: pe != null && qq.p25 != null && pe <= qq.p25, flag: M.flag[t + basis][day] });
  }
  return out;
}

// ---------- 統計 ----------
function segStats(nav, a, b) {
  const pts = nav.filter(x => x[0] >= a && x[0] <= b); if (pts.length < 2) return null;
  const v0 = pts[0][1], v1 = pts[pts.length - 1][1], yrs = ddiff(pts[pts.length - 1][0], pts[0][0]) / 365.25;
  let peak = v0, mdd = 0; for (const p of pts) { peak = Math.max(peak, p[1]); mdd = Math.min(mdd, p[1] / peak - 1); }
  return { ret: v1 / v0 - 1, cagr: Math.pow(v1 / v0, 1 / yrs) - 1, mdd, dd: v1 / peak - 1, v1 };
}

const api = { ENGINE_VERSION, TICKERS, STOCKS, EXTRA, NAMES, FEE, TAX_STK, SLIP, LOT, Market, simulate, diagnose, segStats, ddiff, addDays, bisectL, pyRound };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TL = api;
})(this);
