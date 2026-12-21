/* TradeLab D 組計算 v1.1.0：開盤前計畫線 vs 真實成交線（前端與 GAS 共用，不碰畫面，node 可測）
 * - 真實成交：每筆照券商成交回報輸入（日期、時間、標的、交易別、價格、股數），費用照 Config（手續費折扣、融資利率）
 * - 計畫線：開盤前計畫的上限張數，全部用開盤價成交；計畫寫「出場」才在那天開盤出場
 * - 平均成本法（同券商「持有成本」）；當沖：同日同檔買賣相抵的股數，賣方證交稅 0.3% → 0.15%
 */
(function (root) {
'use strict';
const STOCKS = ['2327', '2492', '3026'], TICKERS = ['2327', '2492', '3026', '0053'];
const NAMES = { '2327': '國巨', '2492': '華新科', '3026': '禾伸堂', '0053': '0053' };
// 交易別：side +1 買、-1 賣；cr 現股 cash／融資 margin／融券 short
const KINDS = { '現買': { side: 1, cr: 'cash' }, '現賣': { side: -1, cr: 'cash' }, '資買': { side: 1, cr: 'margin' }, '資賣': { side: -1, cr: 'margin' },
  '券賣': { side: -1, cr: 'short' }, '券買': { side: 1, cr: 'short' } };
const FEE_RATE = 0.001425, FEE_MIN = 20, TAX_STK = 0.003, TAX_DT = 0.0015, TAX_ETF = 0.001, SBL_FEE = 0.0008, MARGIN_LOAN = 0.6;
const STATUS_TEXT = { ok: '計畫內', exit: '出場', noplan: '計畫外進場', over: '超過計畫張數', dir: '方向與計畫不同', reverse: '反手（先出清再進場）',
  max2: '超過 2 檔', noshort: '0053 不開放放空', notstock: '標的錯誤', late: '補登計畫' };
const BLOCK = new Set(['noplan', 'over', 'dir', 'reverse', 'max2', 'noshort', 'notstock']);

const fl = x => Math.floor(x + 1e-9);
function fee(amount, disc) { return amount > 0 ? Math.max(FEE_MIN, fl(amount * FEE_RATE * disc)) : 0; }
function daysBetween(a, b) { return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5); }

// 計畫：同一成交日第一份（非 after）為原始計畫
function originalPlans(plans) {
  const by = {};
  for (const p of (plans || []).slice().sort((a, b) => a.at < b.at ? -1 : 1)) if (!p.after && !by[p.fill]) by[p.fill] = p;
  return by;
}

/* 帳本：fills 依日期、時間排序後逐筆處理
 * opt: { disc, rate, plans(原始計畫 by fill), check(是否做計畫內檢查), px(t,d,'o'|'c'|'h'|'l'), days(交易日清單), div(t,d)→每股股利, start, last }
 */
function ledger(fillsIn, opt) {
  const disc = opt.disc == null ? 0.5 : +opt.disc, rate = opt.rate == null ? 0.065 : +opt.rate;
  const fills = fillsIn.filter(f => !f.void).map((f, i) => ({ ...f, _i: i })).sort((a, b) => (a.date + (a.time || '') + (a.id || '')) < (b.date + (b.time || '') + (b.id || '')) ? -1 : 1);
  const pos = {}, P = t => pos[t] || (pos[t] = { sh: 0, cost: 0, proceeds: 0, loan: 0, intAcc: 0, trade: null });
  const out = [], trades = [], daily = [], byDay = {};
  for (const f of fills) (byDay[f.date] = byDay[f.date] || []).push(f);
  const days = [...new Set([...(opt.days || []).filter(d => !opt.start || d >= opt.start), ...Object.keys(byDay)])].sort();
  let realizedCum = 0, prevDay = null, maxInvested = 0;
  const entryUsed = {};   // date|t → 已進場股數（計畫上限檢查）
  for (const d of days) {
    // 融資利息：以日曆天累計（上一個處理日 → 今天）
    if (prevDay) { const n = daysBetween(prevDay, d); for (const t in pos) if (pos[t].loan > 0) pos[t].intAcc += pos[t].loan * rate * n / 365; }
    let realized = 0;
    // 除息：做多收股利、放空賠股利（除息日入帳）
    for (const t in pos) { const a = opt.div ? opt.div(t, d) : 0; if (a && pos[t].sh) { const amt = pos[t].sh * a; realized += amt; if (pos[t].trade) pos[t].trade.pnl += amt; } }
    const dayBuy = {}, daySell = {}, sellAmt = {};
    for (const f of byDay[d] || []) {
      const k = KINDS[f.kind], t = f.t, p = P(t), sh = +f.shares, price = +f.price, amount = price * sh;
      const r = { ...f, fee: 0, tax: 0, sbl: 0, realized: 0, status: 'ok' };
      if (!k || TICKERS.indexOf(t) < 0) { r.status = 'notstock'; out.push(r); continue; }
      const opens = (k.side > 0 && p.sh >= 0) || (k.side < 0 && p.sh <= 0);
      if (!opens) r.status = 'exit';
      if (opt.check) {
        if (!opens && sh > Math.abs(p.sh)) r.status = 'reverse';
        else if (opens) {
          const dir = k.side > 0 ? 'long' : 'short', plan = opt.plans && opt.plans[d], item = plan && (plan.items || []).find(x => x.t === t && x.act === 'open');
          const held = Object.keys(pos).filter(x => pos[x].sh !== 0 && x !== t).length;
          if (dir === 'short' && t === '0053') r.status = 'noshort';
          else if (!item) r.status = 'noplan';
          else if (item.dir !== dir) r.status = 'dir';
          else if ((entryUsed[d + '|' + t] || 0) + sh > item.maxLots * 1000) r.status = 'over';
          else if (p.sh === 0 && held >= 2) r.status = 'max2';
          else r.status = plan.late ? 'late' : 'ok';
        }
        if (BLOCK.has(r.status)) { r.blocked = true; out.push(r); continue; }
        if (opens) entryUsed[d + '|' + t] = (entryUsed[d + '|' + t] || 0) + sh;
      }
      // 價格是否落在當天高低點之間（收盤資料進來後才知道）
      if (opt.px) { const h = opt.px(t, d, 'h'), l = opt.px(t, d, 'l'); r.range = h == null || l == null ? 'pending' : (price <= h + 1e-6 && price >= l - 1e-6 ? 'ok' : 'out'); }
      r.fee = fee(amount, disc);
      if (k.side < 0) { r.tax = fl(amount * (t === '0053' ? TAX_ETF : TAX_STK)); sellAmt[t] = (sellAmt[t] || 0) + amount; daySell[t] = (daySell[t] || 0) + sh; } else dayBuy[t] = (dayBuy[t] || 0) + sh;
      if (k.cr === 'short' && k.side < 0) r.sbl = fl(amount * SBL_FEE);
      if (!p.trade && p.sh === 0) p.trade = { t, dir: k.side > 0 ? 'long' : 'short', d0: d, pnl: 0, maxCost: 0, fills: 0 };
      if (opens) {
        if (k.side > 0) { p.cost += amount + r.fee; if (k.cr === 'margin') p.loan += amount * MARGIN_LOAN; p.sh += sh; }
        else { p.proceeds += amount - r.fee - r.tax - r.sbl; p.sh -= sh; }
      } else {
        const q = sh, frac = q / Math.abs(p.sh);
        if (p.sh > 0) {   // 賣出多單
          const part = p.cost * frac, intr = p.intAcc * frac;
          r.realized = amount - r.fee - r.tax - part - intr; r.cost = part; r.interest = Math.round(intr);
          p.cost -= part; p.loan -= p.loan * frac; p.intAcc -= intr; p.sh -= q;
        } else {          // 回補空單
          const part = p.proceeds * frac;
          r.realized = part - amount - r.fee; r.cost = amount + r.fee; p.proceeds -= part; p.sh += q;
        }
        realized += r.realized;
      }
      if (p.trade) { p.trade.pnl += r.realized; p.trade.fills++; p.trade.maxCost = Math.max(p.trade.maxCost, p.sh > 0 ? p.cost : p.proceeds); }
      if (p.sh === 0 && p.trade) { p.trade.d1 = d; trades.push(p.trade); p.trade = null; p.cost = p.proceeds = p.loan = p.intAcc = 0; }
      out.push(r);
    }
    // 當沖：同日同檔買賣相抵的股數 → 該部分賣方證交稅 0.3% 改 0.15%（個股；按各筆賣出股數比例分攤）
    for (const t in daySell) {
      const dt = Math.min(dayBuy[t] || 0, daySell[t]); if (!dt) continue;
      let refund = 0;
      for (const r of out) {
        if (r.date !== d || r.t !== t || r.blocked || !KINDS[r.kind]) continue;
        r.dayTrade = true; if (KINDS[r.kind].side > 0 || t === '0053') continue;
        const amt = r.price * r.shares, dtAmt = amt * dt / daySell[t], newTax = fl(dtAmt * TAX_DT) + fl((amt - dtAmt) * TAX_STK), adj = r.tax - newTax;
        r.tax = newTax; refund += adj;
      }
      // 退稅記在當天這一檔最後一筆「出場」上（先買後賣＝賣單；先賣後買＝回補的買單）
      const lastExit = out.filter(r => r.date === d && r.t === t && !r.blocked && r.status === 'exit').pop() || out.filter(r => r.date === d && r.t === t && !r.blocked).pop();
      lastExit.realized += refund; realized += refund;
      const tr = trades.filter(x => x.t === t && x.d1 === d).pop() || (pos[t] && pos[t].trade); if (tr) tr.pnl += refund;
    }
    realizedCum += realized;
    let unreal = 0, invested = 0, priced = true;
    for (const t in pos) {
      const p = pos[t]; if (!p.sh) continue;
      const c = opt.px ? opt.px(t, d, 'c') : null; if (c == null) { priced = false; continue; }
      if (p.sh > 0) { unreal += c * p.sh - p.cost - p.intAcc; invested += p.cost; } else { unreal += p.proceeds - c * -p.sh; invested += p.proceeds; }
    }
    maxInvested = Math.max(maxInvested, invested);
    daily.push({ d, realized, realizedCum, unreal, cum: realizedCum + unreal, invested, priced });
    prevDay = d;
  }
  // 已實現加總（依日期、標的，給對帳）
  const recon = {}; for (const r of out) if (!r.blocked) { const k = r.date + '|' + r.t; recon[k] = (recon[k] || 0) + (r.realized || 0); }
  const open = Object.keys(pos).filter(t => pos[t].sh).map(t => { const p = pos[t]; return { t, sh: p.sh, dir: p.sh > 0 ? 'long' : 'short', avg: p.sh > 0 ? p.cost / p.sh : p.proceeds / -p.sh, cost: p.sh > 0 ? p.cost : p.proceeds, loan: p.loan, interest: p.intAcc, d0: p.trade && p.trade.d0 }; });
  trades.forEach(x => { x.ret = x.maxCost ? x.pnl / x.maxCost : 0; x.days = daysBetween(x.d0, x.d1); x.dayTrade = x.d0 === x.d1; });
  const last = daily[daily.length - 1] || { realizedCum: 0, unreal: 0, cum: 0 };
  return { fills: out, trades, daily, open, recon, maxInvested, pnl: last.cum, realized: last.realizedCum, unreal: last.unreal, ret: maxInvested ? last.cum / maxInvested : 0 };
}

// 計畫線：原始計畫轉成開盤價成交的假想成交
function planFills(plansBy, openPx) {
  const out = [], held = {};
  for (const d of Object.keys(plansBy).sort()) {
    const p = plansBy[d];
    for (const it of p.items || []) {
      const o = openPx(it.t, d); if (o == null) continue;
      if (it.act === 'open' && it.maxLots > 0) {
        const cur = held[it.t] || 0, dir = it.dir === 'short' ? -1 : 1;
        if (cur * dir < 0) continue;   // 計畫線也不反手
        out.push({ id: 'P' + d + it.t, date: d, time: '09:00:00', t: it.t, kind: dir > 0 ? '現買' : '券賣', price: o, shares: it.maxLots * 1000 });
        held[it.t] = cur + dir * it.maxLots * 1000;
      } else if (it.act === 'close' && held[it.t]) {
        const cur = held[it.t], q = Math.min(Math.abs(cur), it.maxLots > 0 ? it.maxLots * 1000 : Math.abs(cur));
        out.push({ id: 'P' + d + it.t + 'x', date: d, time: '09:00:00', t: it.t, kind: cur > 0 ? '現賣' : '券買', price: o, shares: q });
        held[it.t] = cur > 0 ? cur - q : cur + q;
      }
    }
  }
  return out;
}

// 伺服器端：檢查一筆新成交能不能存（只看計畫與部位，不需要股價）
function checkFill(fills, plans, f) {
  const by = originalPlans(plans);
  const L = ledger(fills.concat([{ ...f, id: f.id || 'NEW' }]), { check: true, plans: by });
  const r = L.fills.find(x => x.id === (f.id || 'NEW'));
  return { ok: !r.blocked, status: r.status, text: STATUS_TEXT[r.status] || r.status };
}

const api = { KINDS, STOCKS, TICKERS, NAMES, STATUS_TEXT, FEE_RATE, TAX_STK, TAX_DT, TAX_ETF, SBL_FEE, fee, ledger, planFills, originalPlans, checkFill, daysBetween };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DL = api;
})(this);
