/* TradeLab D 組計算 v1.3.0（v1.3.0：截圖缺股名／買賣別時用書號補、同單同價合併；v1.2.1 加：截圖讀出的資料整理；v1.2.2：計畫外成交照實入帳＋標違規、人性成本拆解）：開盤前計畫線 vs 真實成交線（前端與 GAS 共用，不碰畫面，node 可測）
 * - 真實成交：每筆照券商成交回報輸入（日期、時間、標的、交易別、價格、股數），費用照 Config（手續費折扣、融資利率）
 * - 計畫線：開盤前計畫的上限張數，全部用開盤價成交；計畫寫「出場」才在那天開盤出場
 * - 平均成本法（同券商「持有成本」）；當沖：同日同檔買賣相抵的股數，賣方證交稅 0.3% → 0.15%
 */
(function (root) {
'use strict';
const STOCKS = ['2327', '2492', '3026', '6173'], TICKERS = ['2327', '2492', '3026', '6173', '0053'];   // v1.9.21 加信昌電（上櫃）
const NAMES = { '2327': '國巨', '2492': '華新科', '3026': '禾伸堂', '6173': '信昌電', '0053': '0053' };
const sym = t => t === '6173' ? t + '.TWO' : t + '.TW';   // Yahoo 代號：上櫃是 .TWO
// v1.9.21 手續費折扣依成交日：sched＝[[起始日, 折扣], ...]，base＝最早的折扣
const discOf = (base, sched) => d => { let x = base; (sched || []).forEach(s => { if (d >= s[0]) x = s[1]; }); return x; };
// 交易別：side +1 買、-1 賣；cr 現股 cash／融資 margin／融券 short
const KINDS = { '現買': { side: 1, cr: 'cash' }, '現賣': { side: -1, cr: 'cash' }, '資買': { side: 1, cr: 'margin' }, '資賣': { side: -1, cr: 'margin' },
  '券賣': { side: -1, cr: 'short' }, '券買': { side: 1, cr: 'short' } };
const FEE_RATE = 0.001425, FEE_MIN = 20, TAX_STK = 0.003, TAX_DT = 0.0015, TAX_ETF = 0.001, SBL_FEE = 0.0008, MARGIN_LOAN = 0.6;
const STATUS_TEXT = { ok: '計畫內', exit: '出場', noplan: '計畫外進場', over: '超過計畫張數', dir: '方向與計畫不同', reverse: '反手（先出清再進場）',
  max2: '超過 2 檔', pick2: '二選一卻兩檔都做', noshort: '0053 不開放放空', notstock: '標的錯誤', late: '補登計畫', old: 'App 開始前的部位，不算進 D 組' };
const VIOL = new Set(['noplan', 'over', 'dir', 'reverse', 'max2', 'pick2', 'noshort']);   // v1.2.2：違規照實入帳、只標記（不再擋下）

const fl = x => Math.floor(x + 1e-9);
function fee(amount, disc) { return amount > 0 ? Math.max(FEE_MIN, fl(amount * FEE_RATE * disc)) : 0; }
function daysBetween(a, b) { return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5); }

// 計畫：同一成交日第一份（非 after）為原始計畫
function originalPlans(plans) {
  const by = {};
  for (const p of (plans || []).slice().sort((a, b) => a.at < b.at ? -1 : 1)) if (!p.after && !by[p.fill]) by[p.fill] = p;
  return by;
}

// v1.9.0：App 開始前就有的部位（融資賣出、融券買進一定是平倉；現股賣出當天沒買回、又有舊持股才算）→ 不進 D 組
function markOld(fills, old) {
  const H = {}; Object.keys(old || {}).forEach(k => { H[k] = { ...old[k] }; }); const pos = {}, day = {}, out = [];
  fills.filter(f => !f.void).slice().sort((a, b) => (a.date + (a.time || '') + (a.id || '')) < (b.date + (b.time || '') + (b.id || '')) ? -1 : 1).forEach(f => { const k = f.date + '|' + f.t; (day[k] = day[k] || []).push(f); });
  const cut = (f, n, k) => { const h = H[f.t + '|' + k], avg = h && h.q > 0 ? h.avg : null; if (h) h.q = Math.max(0, h.q - n); if (n >= +f.shares) { out.push({ ...f, old: true, oldAvg: avg }); return 0; } out.push({ ...f, id: (f.id || '') + '~o', splitOf: f.id, shares: n, old: true, oldAvg: avg }); return +f.shares - n; };
  Object.keys(day).sort().forEach(k => { const L = day[k], t = L[0].t, s = x => L.filter(f => f.kind === x).reduce((a, f) => a + +f.shares, 0), h = H[t + '|cash']; let ex = Math.min(h ? h.q : 0, Math.max(0, s('現賣') - s('現買') - Math.max(0, pos[t] || 0))); const take = {};
    for (let i = L.length - 1; i >= 0 && ex > 0; i--) if (L[i].kind === '現賣') { take[i] = Math.min(ex, +L[i].shares); ex -= take[i]; }
    L.forEach((f, i) => { const K = KINDS[f.kind]; if (!K) { out.push(f); return; } const p = pos[t] || 0; let n = take[i] || 0, a = 'cash'; if (f.kind === '資賣') { n = Math.max(0, +f.shares - Math.max(0, p)); a = 'margin'; } if (f.kind === '券買') { n = Math.max(0, +f.shares - Math.max(0, -p)); a = 'short'; }
      const left = n > 0 ? cut(f, n, a) : +f.shares; if (left > 0) { out.push(left === +f.shares ? f : { ...f, shares: left }); pos[t] = p + K.side * left; } }); });
  return out.concat(fills.filter(f => f.void));
}

/* 帳本：fills 依日期、時間排序後逐筆處理
 * opt: { disc, rate, plans(原始計畫 by fill), check(是否做計畫內檢查), px(t,d,'o'|'c'|'h'|'l'), days(交易日清單), div(t,d)→每股股利, start, last,
 *        clip(出場股數超過持股時只平掉持有的部分，給人性成本拆解用) }
 */
function ledger(fillsIn, opt) {
  const disc = opt.disc == null ? 0.5 : +opt.disc, discAt = opt.discAt || (() => disc), rate = opt.rate == null ? 0.065 : +opt.rate;
  const fills = fillsIn.filter(f => !f.void).map((f, i) => ({ ...f, _i: i })).sort((a, b) => (a.date + (a.time || '') + (a.id || '')) < (b.date + (b.time || '') + (b.id || '')) ? -1 : 1);
  const pos = {}, P = t => pos[t] || (pos[t] = { sh: 0, cost: 0, proceeds: 0, loan: 0, intAcc: 0, trade: null });
  const out = [], trades = [], daily = [], byDay = {};
  for (const f of fills) (byDay[f.date] = byDay[f.date] || []).push(f);
  const days = [...new Set([...(opt.days || []).filter(d => !opt.start || d >= opt.start), ...Object.keys(byDay)])].sort();
  let realizedCum = 0, prevDay = null, maxInvested = 0, costs = 0, intPaid = 0;
  const entryUsed = {};   // date|t → 已進場股數（計畫上限檢查）
  for (const d of days) {
    // 融資利息：以日曆天累計（上一個處理日 → 今天）
    if (prevDay) { const n = daysBetween(prevDay, d); for (const t in pos) if (pos[t].loan > 0) pos[t].intAcc += pos[t].loan * rate * n / 365; }
    let realized = 0;
    // 除息：做多收股利、放空賠股利（除息日入帳）
    for (const t in pos) { const a = opt.div ? opt.div(t, d) : 0; if (a && pos[t].sh) { const amt = pos[t].sh * a; realized += amt; if (pos[t].trade) pos[t].trade.pnl += amt; } }
    const dayBuy = {}, daySell = {}, sellAmt = {};
    const queue = (byDay[d] || []).slice();
    while (queue.length) {
      const f = queue.shift();
      const k = KINDS[f.kind], t = f.t, p = P(t);
      const r = { ...f, fee: 0, tax: 0, sbl: 0, realized: 0, status: 'ok' };
      if (!k || TICKERS.indexOf(t) < 0) { r.status = 'notstock'; r.blocked = true; out.push(r); continue; }
      if (f.old) {   // 只記錄；損益用對帳單的平均成本估（不含融資利息），只給每日上限用
        const amt = +f.price * +f.shares; r.status = 'old'; r.blocked = true; r.fee = fee(amt, discAt(d)); if (k.side < 0) r.tax = fl(amt * (t === '0053' ? TAX_ETF : TAX_STK));
        r.oldPnl = f.oldAvg == null ? null : k.side < 0 ? amt - r.fee - r.tax - f.oldAvg * f.shares : f.oldAvg * f.shares - amt - r.fee; out.push(r); continue;
      }
      let opens = (k.side > 0 && p.sh >= 0) || (k.side < 0 && p.sh <= 0);
      // 出場股數超過持股（反手）：拆成「平掉持有」＋「反向新倉」兩段；clip 模式只留平倉那段
      if (!opens && +f.shares > Math.abs(p.sh)) {
        const rest = +f.shares - Math.abs(p.sh);
        if (!opt.clip) queue.unshift({ ...f, shares: rest, id: (f.id || '') + '~r', splitOf: f.id, _rev: true });
        r.shares = Math.abs(p.sh); r.split = true;
      }
      const sh = +r.shares, price = +r.price, amount = price * sh;
      if (!opens) r.status = 'exit';
      if (opt.check && opens) {
        const dir = k.side > 0 ? 'long' : 'short', plan = opt.plans && opt.plans[d], item = plan && (plan.items || []).find(x => x.t === t && x.act === 'open');
        const held = Object.keys(pos).filter(x => pos[x].sh !== 0 && x !== t).length;
        if (f._rev) r.status = 'reverse';
        else if (dir === 'short' && t === '0053') r.status = 'noshort';
        else if (!item) r.status = 'noplan';
        else if (item.dir !== dir) r.status = 'dir';
        else if ((entryUsed[d + '|' + t] || 0) + sh > item.maxLots * 1000) r.status = 'over';
        else if (p.sh === 0 && held >= 2) r.status = 'max2';
        else if (plan.pick && (plan.items || []).some(x => x.act === 'open' && x.t !== t && entryUsed[d + '|' + x.t])) r.status = 'pick2';   // v1.9.26
        else r.status = plan.late ? 'late' : 'ok';
        entryUsed[d + '|' + t] = (entryUsed[d + '|' + t] || 0) + sh;
        if (VIOL.has(r.status)) r.viol = true;   // 照實入帳，只標記違規
      }
      // 價格是否落在當天高低點之間（收盤資料進來後才知道）
      if (opt.px) { const h = opt.px(t, d, 'h'), l = opt.px(t, d, 'l'), tk = (price >= 1000 ? 5 : price >= 500 ? 1 : price >= 100 ? 0.5 : price >= 50 ? 0.1 : 0.05) + 1e-6; r.range = h == null || l == null ? 'pending' : (price <= h + tk && price >= l - tk ? 'ok' : 'out'); }
      r.fee = fee(amount, discAt(d));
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
          r.realized = amount - r.fee - r.tax - part - intr; r.cost = part; r.interest = Math.round(intr); intPaid += intr;
          p.cost -= part; p.loan -= p.loan * frac; p.intAcc -= intr; p.sh -= q;
        } else {          // 回補空單
          const part = p.proceeds * frac;
          r.realized = part - amount - r.fee; r.cost = amount + r.fee; p.proceeds -= part; p.sh += q;
        }
        realized += r.realized;
      }
      if (p.trade) { p.trade.pnl += r.realized; p.trade.fills++; p.trade.maxCost = Math.max(p.trade.maxCost, p.sh > 0 ? p.cost : p.proceeds); }
      if (opens) maxInvested = Math.max(maxInvested, Object.keys(pos).reduce((a, x) => a + (pos[x].sh > 0 ? pos[x].cost : pos[x].sh < 0 ? pos[x].proceeds : 0), 0));   // v1.9.3：當沖盤中也算投入
      if (p.trade && r.viol) p.trade.viol = true;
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
  const recon = {}; for (const r of out) if (!r.blocked) { const k = r.date + '|' + r.t; recon[k] = (recon[k] || 0) + (r.realized || 0); costs += r.fee + r.tax + r.sbl; }
  let intOpen = 0; for (const t in pos) if (pos[t].sh > 0) intOpen += pos[t].intAcc;
  costs += intPaid + intOpen;   // 費用合計＝手續費＋稅＋融券費＋融資利息（已付＋未付）
  const open = Object.keys(pos).filter(t => pos[t].sh).map(t => { const p = pos[t]; return { t, sh: p.sh, dir: p.sh > 0 ? 'long' : 'short', avg: p.sh > 0 ? p.cost / p.sh : p.proceeds / -p.sh, cost: p.sh > 0 ? p.cost : p.proceeds, loan: p.loan, interest: p.intAcc, d0: p.trade && p.trade.d0 }; });
  trades.forEach(x => { x.ret = x.maxCost ? x.pnl / x.maxCost : 0; x.days = daysBetween(x.d0, x.d1); x.dayTrade = x.d0 === x.d1; });
  const last = daily[daily.length - 1] || { realizedCum: 0, unreal: 0, cum: 0 };
  return { fills: out, trades, daily, open, recon, maxInvested, costs, gross: last.cum + costs, pnl: last.cum, realized: last.realizedCum, unreal: last.unreal, ret: maxInvested ? last.cum / maxInvested : 0,
    viol: out.filter(r => r.viol) };
}

// 計畫線：原始計畫轉成開盤價成交的假想成交
// v1.9.3：寫「當沖」的計畫當天結束——碰到停損用停損價（跳空就用開盤價），沒碰到用收盤價
// v1.9.24：二選一（pick）的計畫只算實際有成交的那一檔；兩檔都沒做就都不算
function planFills(plansBy, openPx, px, traded) {
  const out = [], held = {};
  for (const d of Object.keys(plansBy).sort()) {
    const p = plansBy[d], pk = p.pick && traded && (p.items || []).filter(x => x.act === 'open').length === 2;
    for (const it of p.items || []) {
      if (pk && it.act === 'open' && !traded(it.t, d)) continue;
      const o = openPx(it.t, d); if (o == null) continue;
      if (it.act === 'open' && it.maxLots > 0) {
        const cur = held[it.t] || 0, dir = it.dir === 'short' ? -1 : 1;
        if (cur * dir < 0) continue;   // 計畫線也不反手
        if (it.mode === 'day' && px) {
          const h = px(it.t, d, 'h'), l = px(it.t, d, 'l'), c = px(it.t, d, 'c'), sh = it.maxLots * 1000, s0 = +it.stop, st = s0 && (s0 - o) * dir < 0 ? s0 : o * (1 - dir * 0.03), hit = dir > 0 ? l != null && l <= st : h != null && h >= st;
          out.push({ id: 'P' + d + it.t, date: d, time: '09:00:00', t: it.t, kind: dir > 0 ? '現買' : '現賣', price: o, shares: sh }); if (c == null) held[it.t] = cur + dir * sh; else out.push({ id: 'P' + d + it.t + 'd', date: d, time: '13:30:00', t: it.t, kind: dir > 0 ? '現賣' : '現買', price: hit ? Math.round(st * 100) / 100 : c, shares: sh, why: hit ? '停損' : '收盤' }); continue;
        }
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
// v1.2.2：違規也存（照實入帳），回傳違規種類讓畫面提醒；只有標的或交易別錯誤才拒絕
function checkFill(fills, plans, f, old) {
  const by = originalPlans(plans);
  const L = ledger(markOld(fills.concat([{ ...f, id: f.id || 'NEW' }]), old), { check: true, plans: by });
  const rs = L.fills.filter(x => x.id === (f.id || 'NEW') || x.splitOf === (f.id || 'NEW'));
  const bad = rs.find(x => x.blocked && x.status !== 'old'), v = rs.find(x => x.viol), r = bad || v || rs[0];
  return { ok: !bad, viol: !!v, status: r.status, text: STATUS_TEXT[r.status] || r.status };
}

/* v1.2.2 人性成本拆解：D 真實 − D 計畫 ＝ 成交價差＋張數與出場時機差＋計畫外成交＋費用差（四項相加剛好等於總差距，不重複計算）
 * R  ＝ 全部真實成交
 * R0 ＝ 拿掉違規進場（反手只留平倉那段）
 * R0'＝ R0 但每筆都改用當天開盤價
 * P  ＝ 計畫線（上限張數全部開盤價成交）
 * 成交價差＝毛損益(R0)−毛損益(R0')；張數與出場時機差＝毛損益(R0')−毛損益(P)；計畫外成交＝毛損益(R)−毛損益(R0)；費用差＝費用(P)−費用(R)
 */
function humanCost(fills, opt, planLedger) {
  const R = ledger(fills, { ...opt, check: true });
  // 拿掉違規進場的股數；之後反向的成交先抵掉這些股數（避免平倉單變成新倉）
  const kept = {}, removed = {};
  for (const r of R.fills) {
    if (r.blocked) continue;
    const id = r.splitOf || r.id, side = KINDS[r.kind].side;
    let sh = +r.shares;
    if (r.viol) { removed[r.t] = (removed[r.t] || 0) + side * sh; kept[id] = kept[id] || 0; continue; }
    const rem = removed[r.t] || 0;
    if (rem && Math.sign(rem) === -side) { const take = Math.min(sh, Math.abs(rem)); sh -= take; removed[r.t] = rem + side * take; }
    kept[id] = (kept[id] || 0) + sh;
  }
  const keep = fills.filter(f => !f.void && kept[f.id] > 0).map(f => ({ ...f, shares: kept[f.id] }));
  const R0 = ledger(keep, { ...opt, check: false, clip: true });
  const R0o = ledger(keep.map(f => { const o = opt.px ? opt.px(f.t, f.date, 'o') : null; return o == null ? f : { ...f, price: o }; }), { ...opt, check: false, clip: true });
  const P = planLedger;
  const parts = { price: R0.gross - R0o.gross, size: R0o.gross - P.gross, offplan: R.gross - R0.gross, fees: P.costs - R.costs };
  return { total: R.pnl - P.pnl, parts, check: Math.round(parts.price + parts.size + parts.offplan + parts.fees - (R.pnl - P.pnl)), violCount: R.viol.length };
}
const TAGS = ['開盤追價', '臨時加碼', '過早獲利了結', '捨不得停損', '恐慌賣出', '看錯當沖', '照計畫'];

// ---------- v1.2.1：Gemini 讀截圖後的整理（純函式，前後端與測試共用） ----------
// 輸入：Gemini 回傳的 records；輸出：待確認的成交 fills、對帳 recons、略過 skipped
const OCR_NAMES = [['華新科', '2492'], ['華新', '2492'], ['國巨', '2327'], ['禾伸堂', '3026'], ['信昌電', '6173'], ['信昌', '6173'], ['元大電子', '0053']];
function ocrTicker(r) {
  const code = String(r.code || '').replace(/\D/g, '');
  if (TICKERS.indexOf(code) >= 0) return code;
  const name = String(r.name || '');
  for (const [k, v] of OCR_NAMES) if (name.indexOf(k) >= 0) return v;
  if (/0053/.test(name)) return '0053';
  return '';
}
function ocrKind(side) {
  const x = String(side || '');
  const buy = /買/.test(x), sell = /賣/.test(x);
  if (buy === sell) return '';
  if (/券/.test(x)) return buy ? '券買' : '券賣';
  if (/資/.test(x)) return buy ? '資買' : '資賣';
  return buy ? '現買' : '現賣';
}
function ocrDate(v, today) {
  const s = String(v || '').replace(/[年月]/g, '/').replace(/日/g, '').replace(/-/g, '/').trim();
  let m = s.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/(\d{1,2})\/(\d{1,2})/))) { mo = +m[1]; d = +m[2]; y = +today.slice(0, 4); if (mo > +today.slice(5, 7)) y--; }
  else return '';
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
function ocrTime(v) { const m = String(v || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m ? m[1].padStart(2, '0') + ':' + m[2] + ':' + (m[3] || '00') : ''; }
const num = v => { if (v === null || v === undefined || v === '') return null; const x = +String(v).replace(/[,，\s元股]/g, ''); return isFinite(x) ? x : null; };
function ocrNormalize(records, today) {
  const recons = [], skipped = [], groups = {}, seenPnl = {}, byNo = {}, byDay = {};
  const no = r => String(r.orderNo || '').trim(), blank = r => !String(r.name || '').trim() && !String(r.code || '').replace(/\D/g, '');
  const R = (records || []).map((r, i) => ({ r, i, type: String(r.type || '').toLowerCase(), t: ocrTicker(r), date: ocrDate(r.date, today) }));
  // 損益明細先處理：對帳用，也拿來補委託圖缺的股名、買賣別（用委託書號對）
  for (const x of R) {
    if (x.type !== 'pnl') continue;
    const r = x.r, label = (r.name || r.code || '?') + ' ' + (r.side || ''), pnl = num(r.pnl), sh = num(r.filled != null ? r.filled : r.shares);
    if (!x.t) { skipped.push({ i: x.i, why: '不是這 4 檔：' + label }); continue; }
    // v1.9.2：只取有損益金額的。買進（現沖買、現買、資買）沒有損益，圖上那個大數字是付出的錢
    const kd = ocrKind(r.side), amt = (num(r.price) || 0) * (sh || 0), noPnl = x.date && (kd === '現買' || kd === '資買' || pnl === null || (amt > 0 && Math.abs(pnl) >= amt * 0.9));
    if (noPnl) { if (no(r)) byNo[x.date + '|' + no(r)] = { t: x.t, kind: kd }; const d0 = byDay[x.date] = byDay[x.date] || { t: {}, sell: 0, buy: 0 }; d0.t[x.t] = 1; if (kd === '現買') d0.buy++; skipped.push({ i: x.i, why: '沒有損益金額，不用對帳：' + label }); continue; }
    if (pnl === null || !x.date) { skipped.push({ i: x.i, why: '損益明細缺日期或損益：' + label }); continue; }
    if (no(r)) { const k = [x.date, x.t, no(r), pnl, sh].join('|'); if (seenPnl[k]) { skipped.push({ i: x.i, why: '同一張損益明細重複：書號 ' + no(r) }); continue; } seenPnl[k] = 1; byNo[x.date + '|' + no(r)] = { t: x.t, kind: ocrKind(r.side) }; }
    const d = byDay[x.date] = byDay[x.date] || { t: {}, sell: 0, buy: 0 }; d.t[x.t] = 1; if (ocrKind(r.side) === '現賣') d.sell += sh || 0; else d.buy++;
    recons.push({ date: x.date, t: x.t, broker: pnl, fee: num(r.fee), tax: num(r.tax), kind: ocrKind(r.side), price: num(r.price), shares: sh, orderNo: no(r) });
  }
  for (const x of R) {
    if (x.type === 'pnl') continue;
    const r = x.r, label = (r.name || r.code || (no(r) ? '書號 ' + no(r) : '?')) + ' ' + (r.side || '');
    if (!x.t && !blank(r)) { skipped.push({ i: x.i, why: '不是這 4 檔：' + label }); continue; }
    const filled = num(r.filled != null ? r.filled : r.shares) || 0, bad = /失敗|刪單|取消|已刪|未成交/.test(String(r.status || ''));
    const key = no(r) ? (x.date || '') + '|' + no(r) : 'x' + x.i, g = groups[key] = groups[key] || { order: [], fill: [], zero: [] };
    if (x.type === 'order') { x.filled = filled; if (bad && !filled) g.zero.push([x, '委託失敗或未成交：' + label]); else g.order.push(x); }
    else if (!filled) g.zero.push([x, (bad ? '委託失敗或未成交：' : '成交 0：') + label]);
    else { x.filled = filled; g.fill.push(x); }
  }
  let fills = [];
  for (const key of Object.keys(groups)) {
    const g = groups[key], ord = g.order[0], o = ord && ord.r, base = g.fill.length ? g.fill : g.order.slice(0, 1).filter(x => x.filled > 0);
    g.zero.forEach(z => skipped.push({ i: z[0].i, why: z[1] }));
    if (!base.length) { g.order.forEach(x => skipped.push({ i: x.i, why: '成交 0：' + (x.r.name || (no(x.r) ? '書號 ' + no(x.r) : '?')) })); continue; }
    const known = byNo[key] || {}, merged = [];
    for (const x of base) {
      const r = x.r, t = x.t || (ord && ord.t) || known.t || '', kind = ocrKind(r.side) || (o ? ocrKind(o.side) : '') || known.kind || '';
      const price = num(r.fillPrice) || num(r.price) || (o ? num(o.fillPrice) : null), time = ocrTime(r.time) || (o ? ocrTime(o.time) : '');
      const color = String(r.color || (o && o.color) || '').toLowerCase(), same = no(r) && merged.find(m => m.price === price && m.t === t && m.kind === kind);
      if (same) { same.shares += x.filled; same.parts++; if (time && time < same.time) same.time = time; continue; }   // 同一張委託、同價格分筆成交：合併成一筆，手續費才會和券商一致
      merged.push({ date: x.date || (ord && ord.date) || '', time, t, kind, price, shares: x.filled, parts: 1, color, orderNo: no(r), orderTime: o ? ocrTime(o.time) : '', orderPrice: o ? num(o.price) : null, notes: [] });
    }
    const tot = merged.reduce((s, m) => s + m.shares, 0), qty = o ? num(o.qty) : null;
    for (const m of merged) {
      if (!m.time) m.notes.push('缺成交時間，請補上');
      if (!g.fill.length && !num(base[0].r.fillPrice)) m.notes.push('只有委託圖，價格是委託價，請核對成交價');
      if (qty && tot > qty) m.notes.push('成交合計比委託多，可能重複讀到同一張圖');
      if (m.parts > 1) m.info = m.parts + ' 筆同價成交已合併';
    }
    fills = fills.concat(merged);
  }
  // 書號對不到時的推測（一定標示，請你確認）：當天損益明細只有一檔 → 就是那一檔；買賣別看「已成交」文字顏色，或看當天賣出、買回股數是否相等
  for (const m of fills) {
    const d = byDay[m.date];
    if (!m.t && d && Object.keys(d.t).length === 1) { m.t = Object.keys(d.t)[0]; m.notes.push('股票是推測的，請確認'); }
    if (!m.t) m.notes.push('圖上沒有股票名稱，請選標的');
  }
  for (const m of fills) {
    if (m.kind) continue;
    const d = byDay[m.date], same = fills.filter(x => x.date === m.date && x.t === m.t), left = same.filter(x => !x.kind || x.guess), sum = left.reduce((s, x) => s + x.shares, 0);
    if (d && m.t && !d.buy && d.sell && sum === d.sell && m.color !== 'green') { m.kind = '現買'; m.guess = true; }
    else if (m.color === 'red') { m.kind = '現買'; m.guess = true; } else if (m.color === 'green') { m.kind = '現賣'; m.guess = true; }
    m.notes.push(m.kind ? '買賣別是推測的，請確認' : '看不出買或賣，請選交易別');
  }
  fills = fills.map(m => { const { notes, parts, color, guess, ...f } = m; return { ...f, info: m.info || '', note: notes.join('；') }; });
  fills.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  // 同日同檔的損益明細加總成一筆對帳（券商一張賣單可能分好幾筆沖抵）
  const rb = {};
  for (const r of recons) { const k = r.date + '|' + r.t; if (!rb[k]) rb[k] = { date: r.date, t: r.t, broker: 0, n: 0 }; rb[k].broker += r.broker; rb[k].n++; }
  return { fills, recons: Object.values(rb), reconDetail: recons, skipped };
}
// 與已記錄的成交比對，找可能重複
function ocrDup(f, existing) {
  return (existing || []).some(e => !e.void && e.date === f.date && e.t === f.t && e.kind === f.kind && +e.price === +f.price && +e.shares === +f.shares &&
    (!f.time || !e.time || String(e.time).slice(0, 5) === f.time.slice(0, 5)));
}

const api = { KINDS, STOCKS, TICKERS, NAMES, sym, discOf, STATUS_TEXT, FEE_RATE, TAX_STK, TAX_DT, TAX_ETF, SBL_FEE, fee, markOld, ledger, planFills, originalPlans, checkFill, humanCost, TAGS, VIOL, daysBetween, ocrNormalize, ocrDup, ocrKind, ocrDate };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DL = api;
})(this);
