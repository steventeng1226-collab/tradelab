/* TradeLab 歷史區計算 v1.6.0（前端 hist.js 與後端 hist.gs 內容相同） */
var TLH = (function () {
  const NEED = ['成交日期', '種類', '代號', '商品名稱', '數量', '成交價', '成交價金', '手續費', '交易稅', '損益', '持有成本'];
  const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(x) ? x : null; };
  const nm = s => { s = String(s || '').replace(/\*/g, '').trim(); return s === '元大科技市值' ? '0053' : s; };
  const day = v => { if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); const m = String(v || '').match(/(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; };
  const KIND = /^(普通|融資|融券|現沖)/, isBuy = k => /買/.test(k);
  // 二維陣列（第一列是欄名）→ 交易列；小計列、看不懂的列另外回報，不默默丟掉
  function fromTable(T) {
    const h = T.findIndex(r => r && r.indexOf('成交日期') >= 0); if (h < 0) return { error: '找不到「成交日期」欄，這不是券商的對帳單' };
    const H = T[h].map(x => String(x == null ? '' : x).trim()), miss = NEED.filter(c => H.indexOf(c) < 0); if (miss.length) return { error: '缺欄位：' + miss.join('、') };
    const g = (r, c) => r[H.indexOf(c)], rows = [], bad = [];
    T.slice(h + 1).forEach((r, i) => {
      if (!r || !r.length || r.every(x => x == null || x === '')) return; const a = String(g(r, '成交日期') || '');
      if (/小計|合計|總計/.test(a)) return;
      const d = day(g(r, '成交日期')), k = String(g(r, '種類') || '').trim(), t = String(g(r, '代號') || '').trim().replace(/\.0$/, ''), q = num(g(r, '數量')), p = num(g(r, '成交價'));
      if (!d || !KIND.test(k) || !t || !q || !p) { bad.push(h + i + 2); return; }
      rows.push({ d, k, t: /^\d{1,3}$/.test(t) ? t.padStart(4, '0') : t, n: nm(g(r, '商品名稱')), q, p, a: num(g(r, '成交價金')) || p * q, f: num(g(r, '手續費')) || 0, x: num(g(r, '交易稅')) || 0, g: num(g(r, '損益')), c: num(g(r, '持有成本')) });
    });
    return { rows, bad };
  }
  // 漲停買不回：對帳單把成本記成 0，損益會多算一整筆賣出金額 → 用總表裡的強制買回金額，沒有就列出來請使用者填
  const isForced = r => r.k === '普通賣出' && r.c === 0;
  function fix(rows, past) {
    const P = {}; (past || []).forEach(x => { if (x.forced) P[x.date + '|' + x.t] = +x.pnl; }); const Q = {}, need = {};
    rows.forEach(r => { if (isForced(r)) { const k = r.d + '|' + r.t; Q[k] = (Q[k] || 0) + r.q; } });
    const out = rows.map(r => { if (!isForced(r)) return r; const k = r.d + '|' + r.t; if (P[k] == null) { need[k] = { d: r.d, t: r.t, n: r.n, q: Q[k], p: r.p }; return { ...r, forced: true, g: null }; } return { ...r, forced: true, g: P[k] * r.q / Q[k] }; });
    return { rows: out, need: Object.values(need) };
  }
  const catOf = r => r.forced ? '漲停買不回' : /現沖/.test(r.k) ? '當沖' : /融券/.test(r.k) ? '融券' : /融資/.test(r.k) ? '融資' : '現股';
  const sum = a => a.reduce((x, y) => x + y, 0), med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function stat(P) { const w = P.filter(x => x > 0), l = P.filter(x => x < 0), aw = w.length ? sum(w) / w.length : 0, al = l.length ? -sum(l) / l.length : 0, pay = aw && al ? aw / al : null; return { n: P.length, win: w.length, rate: P.length ? w.length / P.length : null, avgWin: aw, avgLoss: al, pay, even: pay ? 1 / (1 + pay) : null, total: sum(P), worst: P.length ? Math.min(...P) : null }; }
  const by = (A, f) => { const m = {}; A.forEach(x => { const k = f(x); (m[k] = m[k] || []).push(x); }); return m; };

  // ---------- 推算（需要 5 分 K，在後端匯入時算一次） ----------
  const mn = s => (+s.slice(0, 2)) * 60 + (+s.slice(3, 5)) - 540;
  function dist(b, p) {   // 這個價格落在每根 5 分 K 的機率（依成交量；收盤集合競價至少算全天的 5%）
    const tot = sum(b.map(x => +x[5] || 0)) || b.length, w = b.map(x => { let v = +x[5] || (tot === b.length ? 1 : 0); if (mn(x[0]) >= 265) v = Math.max(v, 0.05 * tot); return x[3] - 0.001 <= p && p <= x[2] + 0.001 ? v / Math.max(1, (x[2] - x[3]) / 0.5 + 1) : 0; }), s = sum(w);
    return s ? w.map(x => x / s) : null;
  }
  const cdf = w => { let s = 0; return w.map(x => s += x); };
  function order(E, X) {   // E 全部早於 X 全部的機率；回傳每根 K 進場的權重
    const F = E.map(e => cdf(e.w)), G = X.map(e => cdf(e.w)), n = E[0].w.length, S = k => k < 0 ? 1 : G.reduce((a, g) => a * (1 - g[k]), 1), M = k => k < 0 ? 0 : F.reduce((a, f) => a * f[k], 1);
    let L = 0; for (let k = 0; k < n; k++) L += (M(k) - M(k - 1)) * (S(k) + (S(k - 1) - S(k)) / 2);
    const q = sum(E.map(e => e.q)), W = E[0].w.map((_, k) => sum(E.map(e => e.w[k] * e.q)) / q * (S(k) + (S(k - 1) - S(k)) / 2)), t = sum(W); return { L, W: t ? W.map(x => x / t) : W };
  }
  const medIdx = W => { let s = 0; for (let i = 0; i < W.length; i++) { s += W[i]; if (s >= 0.5) return i; } return W.length - 1; };
  function calc(rows, past, barsOf, pxOf) {
    const known = {}; (past || []).forEach(x => { if (!x.forced) known[x.date + '|' + x.t] = x; }); const dirs = {}, T = [];
    const D = by(rows.filter(r => /現沖/.test(r.k)), r => r.d + '|' + r.t);
    Object.keys(D).forEach(key => {
      const x = D[key], d = x[0].d, t = x[0].t, B = x.filter(r => isBuy(r.k)), S = x.filter(r => !isBuy(r.k)), b = barsOf(t, d), px = pxOf(t, d); let p = null, W = null, v = null;
      if (b && b.length > 5 && B.length && S.length) {
        const mk = R => { const m = by(R, r => r.p); return Object.keys(m).map(k => ({ q: sum(m[k].map(r => r.q)), w: dist(b, +k) })); }, bb = mk(B), ss = mk(S);
        if (bb.concat(ss).every(e => e.w)) { const lo = order(bb, ss), sh = order(ss, bb); if (lo.L + sh.L > 1e-6) { p = sh.L / (lo.L + sh.L); W = p > 0.5 ? sh.W : lo.W; } }
      }
      if (known[key]) v = 'S'; else if (p != null && p >= 0.9) v = 'S'; else if (p != null && p <= 0.1) v = 'L';
      else if (px) {   // 有一邊等於收盤價 → 那一邊是出場；等於開盤價 → 那一邊是進場
        const at = (R, z) => sum(R.filter(r => r.p === z).map(r => r.q)) / sum(R.map(r => r.q)), bc = at(B, px.c), sc = at(S, px.c), bo = at(B, px.o) > 0, so = at(S, px.o) > 0;
        if ((bc >= 0.5 && !sc) || (so && !bo && !sc)) v = 'S'; else if ((sc >= 0.5 && !bc) || (bo && !so && !bc)) v = 'L';
      }
      dirs[key] = v;
      if (b && ((p != null && (p >= 0.9 || p <= 0.1)) || (known[key] && W))) {
        const E = v === 'S' ? S : B, q = sum(E.map(r => r.q)), kt = known[key] && known[key].entries && known[key].entries.length ? known[key].entries[0][0] : null;
        T.push({ g: key, t, dir: v === 'S' ? -1 : 1, d, end: d, e: kt ? Math.floor(mn(kt) / 5) * 5 : mn(b[medIdx(W)][0]), px: sum(E.map(r => r.p * r.q)) / q, q, pnl: sum(x.map(r => r.g || 0)) });
      }
    });
    // 留倉：先進先出配對
    const Q = {};
    rows.forEach(r => {
      if (/現沖/.test(r.k)) return; const acct = r.k.slice(0, 2), dir = acct === '融券' ? -1 : 1, open = r.forced || (dir > 0 ? isBuy(r.k) : !isBuy(r.k)), key = r.t + acct;
      if (r.forced) { const P = (past || []).find(z => z.forced && z.date === r.d && z.t === r.t); if (P && r.g != null) piece(r, r.q, -1, r.d, P.forced[0], r.p, r.g, 'F'); return; }
      if (open) { (Q[key] = Q[key] || []).push({ d: r.d, q: r.q, p: r.p }); return; }
      let n = r.q; while (n > 0 && Q[key] && Q[key].length) { const o = Q[key][0], m = Math.min(n, o.q); piece(r, m, dir, o.d, r.d, o.p, (r.g || 0) * m / r.q, acct); o.q -= m; n -= m; if (!o.q) Q[key].shift(); }
    });
    function piece(r, q, dir, d, end, p, pnl, a) { const b = barsOf(r.t, d); if (!b || b.length < 6) return; const w = dist(b, p); if (!w) return; T.push({ g: d + '|' + r.t + '|' + a, t: r.t, dir, d, end, e: mn(b[medIdx(w)][0]), px: p, q, pnl, over: true }); }
    const days = Object.keys(by(rows, r => r.d)).sort(), all = pxOf.days || days;
    const simD = (r, X) => {
      const lv = r.px * (1 - r.dir * X);
      for (const D2 of all) { if (D2 < r.d || D2 > r.end) continue; const b = barsOf(r.t, D2); if (!b) continue;
        for (const x of b) { if (D2 === r.d && mn(x[0]) <= r.e) continue; if (r.dir > 0 ? x[3] <= lv : x[2] >= lv) { const f = r.dir > 0 ? Math.min(lv, x[1]) : Math.max(lv, x[1]); return { d: D2, p: r.dir * (f - r.px) * r.q - 0.003 * r.px * r.q }; } } }
      return null; }, sim = (r, X) => { const z = simD(r, X); return z ? z.p : r.pnl; };
    const tot = X => Math.round(sum(T.map(r => X ? sim(r, X) : r.pnl)));
    // v1.6.0 守紀律 3%：每一筆如果碰到 3% 就出場，記下哪天、賠多少；手上還沒賣的也算。漲停買不回不算（停損擋不住）
    const own = T.filter(r => !/\|F$/.test(r.g)), OP = [], openQ = {}, lastDay = all.length ? all[all.length - 1] : null;
    Object.keys(Q).forEach(k => Q[k].forEach(o => { const t = k.slice(0, -2), a = k.slice(-2); openQ[t + '|' + a] = (openQ[t + '|' + a] || 0) + o.q; const b = barsOf(t, o.d), w = b && b.length > 5 ? dist(b, o.p) : null; if (w) OP.push({ g: o.d + '|' + t + '|' + a, t, dir: a === '融券' ? -1 : 1, d: o.d, end: lastDay, e: mn(b[medIdx(w)][0]), px: o.p, q: o.q, pnl: null, over: true, open: t + '|' + a }); }));
    const R0 = v => v == null ? null : Math.round(v), hits = own.concat(OP).map(r => { const z = simD(r, 0.03); return z ? { t: r.t, d: r.d, end: r.end, hit: z.d, act: R0(r.pnl), rule: R0(z.p), px: r.px, q: r.q, dir: r.dir, over: !!r.over, open: r.open || null } : null; }).filter(Boolean);
    const disc = { pct: 0.03, n: own.length + OP.length, day: own.filter(r => !r.over).length, over: own.filter(r => r.over).length + OP.length, from: own.concat(OP).reduce((m, r) => !m || r.d < m ? r.d : m, null), openQ, hits };
    return { dirs, disc, stop: { n: Object.keys(by(T, r => r.g)).length, of: Object.keys(D).length + Object.keys(by(rows.filter(r => !/現沖/.test(r.k) && r.g != null), r => r.d + r.t + catOf(r))).length, act: tot(0), s3: tot(0.03), s5: tot(0.05), over: { act: Math.round(sum(T.filter(r => r.over).map(r => r.pnl))), s3: Math.round(sum(T.filter(r => r.over).map(r => sim(r, 0.03)))), s5: Math.round(sum(T.filter(r => r.over).map(r => sim(r, 0.05)))) } } };
  }

  // ---------- 統計（前端） ----------
  function build(raw, past, dirs, cal) {
    const F = fix(raw, past), rows = F.rows, done = rows.filter(r => r.g != null && r.g !== 0); if (!rows.length) return null;
    const D = by(done, r => r.d), days = Object.keys(D).sort(); let c = 0; const daily = days.map(d => { const p = sum(D[d].map(r => r.g)); c += p; return { d, p, cum: c }; });
    // 留倉各筆是哪一天、多少錢進場的（先進先出）
    const lots = {}, LQ = {};
    rows.forEach(r => { if (/現沖/.test(r.k) || r.forced) return; const a = r.k.slice(0, 2), key = r.t + a; if (a === '融券' ? !isBuy(r.k) : isBuy(r.k)) { (LQ[key] = LQ[key] || []).push({ d: r.d, p: r.p, q: r.q }); return; }
      let n = r.q; const k = r.d + '|' + r.t + '|' + catOf(r); while (n > 0 && LQ[key] && LQ[key].length) { const o = LQ[key][0], m = Math.min(n, o.q); (lots[k] = lots[k] || []).push({ d: o.d, p: o.p, q: m }); o.q -= m; n -= m; if (!o.q) LQ[key].shift(); } });
    const G = by(done, r => r.d + '|' + r.t + '|' + catOf(r)), groups = Object.keys(G).map(k => { const r = G[k][0], cat = catOf(r); let dir = cat === '當沖' ? (dirs || {})[r.d + '|' + r.t] || null : cat === '融券' || cat === '漲停買不回' ? 'S' : 'L'; return { d: r.d, t: r.t, n: r.n, cat, dir, p: sum(G[k].map(x => x.g)), lots: lots[k] || null }; });
    const S = (A) => stat(A.map(x => x.p)), tab = f => { const m = by(groups, f); return Object.keys(m).map(k => ({ k, ...S(m[k]) })).sort((a, b) => b.total - a.total); };
    let peak = daily[0], low = null; daily.forEach(x => { if (x.cum > peak.cum) peak = x; }); daily.forEach(x => { if (x.d > peak.d && (!low || x.cum < low.cum)) low = x; });
    const tdays = Object.keys(by(rows, r => r.d)).sort(), entry = r => /現沖賣/.test(r.k) || r.forced || (/融券/.test(r.k) ? !isBuy(r.k) : /(普通|融資)買/.test(r.k)), amt = d => sum(rows.filter(r => r.d === d && entry(r)).map(r => r.a));
    const M = by(rows, r => r.d.slice(0, 7)), monthly = Object.keys(M).sort().map(m => { const x = daily.filter(z => z.d.slice(0, 7) === m), dd = tdays.filter(z => z.slice(0, 7) === m), w = x.reduce((a, b) => !a || b.p < a.p ? b : a, null); return { m, p: sum(x.map(z => z.p)), up: x.filter(z => z.p > 0).length, down: x.filter(z => z.p < 0).length, worst: w, days: dd.length, open: cal ? cal.filter(z => z.slice(0, 7) === m).length : null, cost: sum(M[m].map(r => r.f + r.x)), amt: med(dd.map(amt)) }; });
    const over = groups.filter(g => g.cat !== '當沖'), same = groups.filter(g => g.cat === '當沖');
    const big = daily.filter(x => x.p <= -50000).sort((a, b) => a.p - b.p).map(x => ({ ...x, parts: groups.filter(g => g.d === x.d).sort((a, b) => a.p - b.p) }));
    const pastKey = {}; (past || []).forEach(x => { pastKey[x.date + '|' + x.t] = 1; });
    const oth = groups.filter(g => g.dir === 'S' && g.cat === '當沖' && !pastKey[g.d + '|' + g.t]);
    // 前一個交易日同一檔賺／賠，隔天又做同一檔
    const TG = by(groups, g => g.d + '|' + g.t), tp = k => TG[k] ? sum(TG[k].map(g => g.p)) : null, trd = by(rows, r => r.d + '|' + r.t), C = cal && cal.length ? cal : tdays, nx = {}; C.forEach((d, i) => { nx[d] = C[i + 1]; });
    const aw = [], al = []; Object.keys(TG).forEach(k => { const [d, t] = k.split('|'), k2 = nx[d] + '|' + t, a = tp(k), b = tp(k2); if (!trd[k2] || !b) return; if (a > 0) aw.push(b); else if (a < 0) al.push(b); });
    return { rows, need: F.need, from: tdays[0], to: tdays[tdays.length - 1], total: c, daily, peak, low, monthly, groups, cost: sum(rows.map(r => r.f + r.x)), tdays: tdays.length, all: S(groups), byCat: tab(g => g.cat), byStock: tab(g => g.n), byDir: tab(g => g.dir || '?'), same: S(same), over: S(over), big, bigSum: sum(big.map(x => x.p)), oth: S(oth), afterWin: stat(aw), afterLoss: stat(al), dayT: tp, lastAmt: amt };
  }
  /* v1.6.0 守紀律 vs 實際：b＝build 結果（含 pos、un），disc＝calc().disc，closeOf(t)＝最新收盤，last＝最新日 */
  // v1.9.5 對帳單＋之後的 App 成交合起來看（畫面用）；原本的統計不動
  function extend(h, L) {
    const groups = h.groups.concat(L), D = {}; h.daily.forEach(x => { D[x.d] = x.p; }); L.forEach(g => { D[g.d] = (D[g.d] || 0) + g.p; });
    let c = 0; const daily = Object.keys(D).sort().map(d => { c += D[d]; return { d, p: D[d], cum: c }; }); let peak = daily[0] || null, low = null; daily.forEach(x => { if (x.cum > peak.cum) peak = x; }); daily.forEach(x => { if (x.d > peak.d && (!low || x.cum < low.cum)) low = x; });
    const ms = [...new Set(daily.map(x => x.d.slice(0, 7)))], monthly = ms.map(m => { const x = daily.filter(z => z.d.slice(0, 7) === m), o = h.monthly.find(z => z.m === m); return { m, p: sum(x.map(z => z.p)), up: x.filter(z => z.p > 0).length, down: x.filter(z => z.p < 0).length, worst: x.reduce((a, b) => b.p < a.p ? b : a), n: groups.filter(g => g.d.slice(0, 7) === m).length, amt: o ? o.amt : null }; });
    const tab = (A, f) => { const M = by(A, f); return Object.keys(M).map(k => ({ k, ...stat(M[k].map(x => x.p)) })).sort((a, b) => b.total - a.total); };
    h.view = { groups, daily, monthly, peak, low, total: c, byStock: tab(groups, g => g.n), byCat: tab(groups, g => g.cat), split: (f, v, g) => tab(groups.filter(x => f(x) === v), g) }; return h;
  }
  function compare(b, disc, closeOf, fee, last, after) {
    if (!disc || !disc.hits || b.un == null) return null;
    const act = {}, rule = {}, add = (o, d, v) => { o[d] = (o[d] || 0) + v; }; b.daily.forEach(x => { add(act, x.d, x.p); add(rule, x.d, x.p); }); add(act, last, b.un); add(rule, last, b.un);
    const H = disc.hits.map(h => {
      let a = h.act, k = 1; if (h.open) { const P = b.pos.find(x => x.k === h.open), c = closeOf(h.t), [t0, a0] = h.open.split('|'), Z = (after || []).filter(g => g.t === t0 && g.cat === (a0 === '普通' ? '現股' : a0) && g.dir === (h.dir < 0 ? 'S' : 'L')); if (c == null || (!P && !Z.length)) return null;
        if (Z.length) { const w = h.q / disc.openQ[h.open], sold = sum(Z.map(g => g.p)) * w, left = P ? unreal(P, c, fee) * w : 0, a1 = sold + left; Z.forEach(g => add(rule, g.d, -g.p * w)); if (left) add(rule, last, -left); add(rule, h.hit, h.rule); return { ...h, act: a1, rule: h.rule, diff: h.rule - a1 }; }   // v1.9.5 對帳單之後已賣掉的，用實際賣出的金額比
        k = Math.min(1, P.q / disc.openQ[h.open]); a = unreal({ dir: h.dir < 0 ? 'short' : 'long', q: h.q, cost: h.dir < 0 ? h.px * h.q : h.px * h.q * (1 + 0.001425 * fee) }, c, fee) * k; }
      const r = h.rule * k; add(rule, h.open ? last : h.end, -a); add(rule, h.hit, r); return { ...h, act: a, rule: r, diff: r - a };
    }).filter(Boolean);
    const ds = Object.keys({ ...act, ...rule }).sort(); let ca = 0, cr = 0; const series = ds.map(d => { ca += act[d] || 0; cr += rule[d] || 0; return { d, a: ca, r: cr }; });
    const dd = k => { let pk = 0, m = 0; series.forEach(x => { pk = Math.max(pk, x[k]); m = Math.min(m, x[k] - pk); }); return m; }, wd = o => Math.min(0, ...Object.keys(o).map(d => o[d])), S = f => sum(H.filter(f).map(x => x.diff));
    const G = by(H, h => h.t + '|' + h.d + '|' + (h.over ? 'o' : 'd')), top = Object.keys(G).map(k => ({ t: G[k][0].t, d: G[k][0].d, over: G[k][0].over, open: !!G[k][0].open, q: sum(G[k].map(x => x.q)), act: sum(G[k].map(x => x.act)), rule: sum(G[k].map(x => x.rule)), diff: sum(G[k].map(x => x.diff)) })).sort((x, y) => y.diff - x.diff);
    return { act: ca, rule: cr, gain: cr - ca, dd: { a: dd('a'), r: dd('r') }, worst: { a: wd(act), r: wd(rule) }, overGain: S(h => h.over), dayGain: S(h => !h.over), series, top, better: top.filter(x => x.diff > 0).length, worse: top.filter(x => x.diff < 0).length, n: disc.n, from: disc.from };
  }
  // 手上部位：對帳單留下的＋對帳單之後在 App 記錄的成交
  function positions(rows, fills, to) {
    const P = {}, put = (t, a, n, open, q, p, fee) => { const k = t + a, o = P[k] = P[k] || { t, a, n, dir: a === '融券' ? 'short' : 'long', q: 0, cost: 0 }; if (open) { o.q += q; o.cost += p * q + fee; } else { const m = Math.min(q, o.q); if (o.q) o.cost -= o.cost * m / o.q; o.q -= m; } };
    rows.forEach(r => { if (/現沖/.test(r.k) || r.forced) return; const a = r.k.slice(0, 2); put(r.t, a, r.n, a === '融券' ? !isBuy(r.k) : isBuy(r.k), r.q, r.p, a === '融券' ? 0 : r.f); });
    const later = (fills || []).filter(f => !f.void && f.date > to), Z = by(later, f => f.date + '|' + f.t);
    Object.keys(Z).sort().forEach(k => { const x = Z[k], cb = sum(x.filter(f => f.kind === '現買').map(f => +f.shares)), cs = sum(x.filter(f => f.kind === '現賣').map(f => +f.shares)); let dt = Math.min(cb, cs), db = dt, ds = dt;   // 同一天現股買賣先互抵（當沖）
      x.forEach(f => { let q = +f.shares; if (f.kind === '現買') { const m = Math.min(q, db); db -= m; q -= m; } if (f.kind === '現賣') { const m = Math.min(q, ds); ds -= m; q -= m; } if (!q) return; const a = f.kind[0] === '資' ? '融資' : f.kind[0] === '券' ? '融券' : '普通'; put(f.t, a, null, a === '融券' ? /賣/.test(f.kind) : /買/.test(f.kind), q, +f.price, 0); }); });
    return { list: Object.values(P).filter(o => o.q > 0).map(o => ({ ...o, avg: o.cost / o.q })), later: later.length };
  }
  // v1.9.0：某天之前還留著的部位（給 D 組分辨「App 開始前買的」）
  function holdAt(rows, before) { const M = { 普通: 'cash', 融資: 'margin', 融券: 'short' }, o = {}; positions(rows.filter(r => r.d < before), [], '9999').list.forEach(x => { if (M[x.a]) o[x.t + '|' + M[x.a]] = { q: x.q, avg: x.avg }; }); return o; }
  const unreal = (o, close, disc) => close == null ? null : o.dir === 'short' ? o.cost - close * o.q * (1 + 0.001425 * disc) - o.cost * (0.003 + 0.001425 * disc) : close * o.q * (1 - 0.001425 * disc - 0.003) - o.cost;

  // ---------- 讀 Excel（.xlsx，不用外部套件） ----------
  async function readXlsx(buf) {
    const u = new Uint8Array(buf), v = new DataView(buf.buffer && buf.byteOffset != null ? buf.buffer : buf, buf.byteOffset || 0, u.length); let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('這不是 .xlsx 檔');
    const Z = {}; let p = v.getUint32(e + 16, true); const td = new TextDecoder();
    for (let i = 0, n = v.getUint16(e + 10, true); i < n; i++) { const nl = v.getUint16(p + 28, true); Z[td.decode(u.subarray(p + 46, p + 46 + nl))] = { m: v.getUint16(p + 10, true), s: v.getUint32(p + 20, true), o: v.getUint32(p + 42, true) }; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
    const get = async f => { const z = Z[f]; if (!z) return null; const o = z.o + 30 + v.getUint16(z.o + 26, true) + v.getUint16(z.o + 28, true), raw = u.slice(o, o + z.s); if (!z.m) return td.decode(raw); return await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
    const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&'), txt = s => (s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map(x => un(x.replace(/<[^>]+>/g, ''))).join('');
    const ss = await get('xl/sharedStrings.xml'), SS = ss ? (ss.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map(txt) : [];
    const sheets = Object.keys(Z).filter(f => /^xl\/worksheets\/[^\/]+\.xml$/.test(f)).sort(); let first = [];
    for (const f of sheets) {
      const x = await get(f), T = (x.match(/<row[\s>][\s\S]*?<\/row>/g) || []).map(r => { const out = []; (r.match(/<c\s[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach(c => { const ref = (c.match(/\sr="([A-Z]+)\d+"/) || [])[1], ty = (c.match(/^<c[^>]*\st="(\w+)"/) || [])[1], val = (c.match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1]; let i = out.length; if (ref) { i = 0; for (const ch of ref) i = i * 26 + ch.charCodeAt(0) - 64; i--; } while (out.length < i) out.push(null); out[i] = ty === 'inlineStr' ? txt(c) : val == null ? null : ty === 's' ? SS[+val] : ty === 'str' ? un(val) : isFinite(+val) ? +val : un(val); }); return out; });
      if (T.some(r => r.indexOf('成交日期') >= 0)) return T; if (!first.length) first = T;
    }
    return first;
  }
  const z4 = v => /^\d{1,3}$/.test(String(v)) ? String(v).padStart(4, '0') : v;   // 試算表會把 0053 變成 53
  const row = r => ({ d: r[0], k: r[1], t: z4(r[2]), n: z4(r[3]), q: r[4], p: r[5], a: r[6], f: r[7], x: r[8], g: r[9], c: r[10] }), arr = r => [r.d, r.k, r.t, r.n, r.q, r.p, r.a, r.f, r.x, r.g, r.c];
  return { row, arr, fromTable, fix, calc, build, extend, compare, positions, holdAt, unreal, readXlsx, stat, catOf, isBuy };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TLH;
