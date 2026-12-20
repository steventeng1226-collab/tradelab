/* TradeLab 國際連動統計 v1.0.3（瀏覽器與 node 共用）
   方法與 corr3.py 相同：台股用「含股利＋股本事件」還原報酬；海外用前一個已收盤交易日的漲跌。
   每月重算：只用到上個月底為止的資料，同一個月內數字固定。 */
(function (root) {
'use strict';
const TL = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.TL;
const { bisectL } = TL;

// 國際行情分層（v1.0.3）：第一層＝有獨立參考價值；第二層＝日韓同業（看盤中、待驗證）；第三層＝與費半高度重複
const INTL_TIERS = [
  { sym: '^SOX', name: '費城半導體', tier: 1, note: '主要市場因子' },
  { sym: 'VSH', name: 'Vishay 威世', tier: 1, note: '扣除費半後仍有獨立連動（三雄）' },
  { sym: 'TSM', name: '台積電 ADR', tier: 1, note: '0053 的獨立連動' },
  { sym: '6981.T', name: '村田製作所', tier: 2, note: '看當天盤中，待驗證' },
  { sym: '6976.T', name: '太陽誘電', tier: 2, note: '看當天盤中，待驗證' },
  { sym: '6762.T', name: 'TDK', tier: 2, note: '看當天盤中，待驗證' },
  { sym: '009150.KS', name: '三星電機', tier: 2, note: '看當天盤中，待驗證' },
  { sym: 'NVDA', name: 'NVIDIA', tier: 3, note: '與費半重複' },
  { sym: 'MU', name: '美光', tier: 3, note: '與費半重複' },
  { sym: '^IXIC', name: 'NASDAQ', tier: 3, note: '與費半重複' },
  { sym: '^GSPC', name: 'S&P 500', tier: 3, note: '與費半重複' },
  { sym: '^N225', name: '日經 225', tier: 3, note: '前一日收盤幾乎無連動' }];
const TIER_NAME = { 1: '第一層', 2: '第二層', 3: '第三層' };
const WINDOWS = [['近60日', 60], ['近250日', 250], ['近3年', 750], ['近5年', 1250]];

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const median = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function corr(x, y) {
  const p = []; for (let i = 0; i < x.length; i++) if (x[i] != null && y[i] != null && isFinite(x[i]) && isFinite(y[i])) p.push([x[i], y[i]]);
  if (p.length < 20) return { r: null, n: p.length, beta: null };
  const mx = mean(p.map(v => v[0])), my = mean(p.map(v => v[1]));
  let sxy = 0, sxx = 0, syy = 0; for (const [a, b] of p) { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; }
  return { r: sxy / Math.sqrt(sxx * syy), n: p.length, beta: sxy / sxx };
}
function resid(y, z) {   // y 對 z 迴歸後的殘差
  const idx = []; for (let i = 0; i < y.length; i++) if (y[i] != null && z[i] != null) idx.push(i);
  const my = mean(idx.map(i => y[i])), mz = mean(idx.map(i => z[i]));
  let szy = 0, szz = 0; for (const i of idx) { szy += (z[i] - mz) * (y[i] - my); szz += (z[i] - mz) ** 2; }
  const b = szy / szz, out = y.map(() => null); for (const i of idx) out[i] = y[i] - my - b * (z[i] - mz); return out;
}
function pcorr(y, x, z) {
  const ok = y.map((_, i) => y[i] != null && x[i] != null && z[i] != null);
  const f = a => a.map((v, i) => ok[i] ? v : null);
  return corr(resid(f(x), f(z)), resid(f(y), f(z))).r;
}

// 海外歷史：{ name: { d:[日期], c:[收盤] } }
function prevClose(h, T) { const i = bisectL(h.d, T) - 1; return i >= 0 ? h.c[i] : null; }

// 台股還原報酬（持有 1 股，事件日股數×r、除息日與減資退款加現金）
function totalReturn(M, t) {
  const S = M.s[t], D = S.trading, TR = [1], AO = [null];
  for (let j = 1; j < D.length; j++) {
    const d = D[j], p = D[j - 1]; let r = 1, cash = 0;
    for (const e of S.events) if (p < e.date && e.date <= d) r *= e.r;
    for (const ex in M.div[t]) if (p < ex && ex <= d) cash += M.div[t][ex][0];
    for (const ex in M.refund[t]) if (p < ex && ex <= d) cash += M.refund[t][ex][0];
    const pc = S.native_c[p];
    TR.push(TR[j - 1] * (S.native_c[d] * r + cash) / pc);
    AO.push(TR[j - 1] * (S.native_o[d] * r + cash) / pc);
  }
  return { D, TR, AO };
}

function eligibleDays(M, t) {   // B 組估值＋均線條件成立的收盤日（不含冷靜期、風控）
  const Q = M.quantiles('2Q', 750), set = new Set();
  for (const d of M.cal) {
    const qq = Q[t][d], pe = M.pe[t + '2Q'][d];
    if (qq && pe && M.flag[t + '2Q'][d] === 'ok' && pe <= qq.p25 && (d in M.ma5[t]) && M.s[t].full_c[d] > M.ma5[t][d]) set.add(d);
  }
  return set;
}

function rowsFor(M, ov, t, from, cutoff) {
  const { D, TR, AO } = totalReturn(M, t), elig = t === '0053' ? new Set() : eligibleDays(M, t), sox = ov['^SOX'], rows = [];
  const ce = bisectL(D, cutoff + '~') - 1;   // cutoff 當天（含）以前的最後一個交易日
  for (let j = 1; j <= ce; j++) {
    const T = D[j], P = D[j - 1]; if (T < from) continue;
    const o = AO[j], x = {};
    for (const it of INTL_TIERS) { const h = ov[it.sym]; if (!h) { x[it.sym] = null; continue; } const a = prevClose(h, T), b = prevClose(h, P); x[it.sym] = a && b ? a / b - 1 : null; }
    const r = { T, gap: o / TR[j - 1] - 1, oc: TR[j] / o - 1, x, sox: x['^SOX'], elig: elig.has(P), runStart: elig.has(P) && !(j >= 2 && elig.has(D[j - 2])) };
    for (const h of [5, 20, 60]) {
      if (j + h <= ce) { const seg = TR.slice(j, j + h + 1); r['r' + h] = seg[h] / o - 1; r['dd' + h] = Math.min(Math.min(...seg) / o - 1, 0); }
      else { r['r' + h] = null; r['dd' + h] = null; }
    }
    if (sox) { const i = bisectL(sox.d, T) - 1; r.regimeUp = i >= 199 ? sox.c[i] > mean(sox.c.slice(i - 199, i + 1)) : null; }
    rows.push(r);
  }
  return rows;
}

function group(sub) {
  const v = k => sub.map(r => r[k]).filter(x => x != null);
  const oc = v('oc'), d60 = v('dd60');
  return { n: sub.length, up: oc.filter(x => x > 1e-9).length, flat: oc.filter(x => Math.abs(x) <= 1e-9).length, down: oc.filter(x => x < -1e-9).length,
    ocMean: mean(oc), ocMed: median(oc),
    r5: { mean: mean(v('r5')), med: median(v('r5')), n: v('r5').length }, r20: { mean: mean(v('r20')), med: median(v('r20')), n: v('r20').length },
    r60: { mean: mean(v('r60')), med: median(v('r60')), n: v('r60').length },
    stop: { hit: d60.filter(x => x <= -0.10).length, n: d60.length } };
}

// 主函式：回傳四檔的統計（cutoff 預設為上個月底）
function compute(M, ov, opt) {
  opt = opt || {};
  const last = M.cal[M.cal.length - 1];
  const cutoff = opt.cutoff || (() => { const d = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, 1) - 864e5); return d.toISOString().slice(0, 10); })();
  const from5 = opt.from || '2018-02-01', out = { cutoff, built: last, stocks: {} };
  for (const t of ['2327', '2492', '3026', '0053']) {
    const all = rowsFor(M, ov, t, from5, cutoff), R5 = all.slice(-1250);
    const st = { n: R5.length, windows: {}, partial: {}, groups: {} };
    for (const [w, n] of WINDOWS) {
      const R = all.slice(-n), g = R.map(r => r.gap), res = {};
      for (const it of INTL_TIERS) res[it.sym] = corr(R.map(r => r.x[it.sym]), g);
      st.windows[w] = res;
    }
    const g5 = R5.map(r => r.gap), s5 = R5.map(r => r.sox);
    for (const it of INTL_TIERS) if (it.sym !== '^SOX') st.partial[it.sym] = pcorr(g5, R5.map(r => r.x[it.sym]), s5);
    const G = st.groups, base = R5.filter(r => r.sox != null);
    G['對照：費半<+2%'] = group(base.filter(r => r.sox < 0.02));
    G['費半≥+2%'] = group(base.filter(r => r.sox >= 0.02));
    for (const k of [1, 2, 3]) G[`費半≥+2%＋開高≥${k}%`] = group(base.filter(r => r.sox >= 0.02 && r.gap >= k / 100));
    if (t !== '0053') {
      const E = R5.filter(r => r.elig), Es = R5.filter(r => r.runStart);
      G['可進場觀察日'] = group(E); G['可進場（每段第一天）'] = group(Es);
      G['可進場＋費半在200日線上'] = group(E.filter(r => r.regimeUp === true));
      G['可進場＋費半在200日線下'] = group(E.filter(r => r.regimeUp === false));
      st.byYear = {}; for (const r of E) { const y = r.T.slice(0, 4); (st.byYear[y] = st.byYear[y] || []).push(r); }
      for (const y in st.byYear) st.byYear[y] = group(st.byYear[y]).stop;
    }
    out.stocks[t] = st;
  }
  const sox = ov['^SOX'];
  if (sox) { const i = sox.d.length - 1; out.regime = { date: sox.d[i], close: sox.c[i], ma200: i >= 199 ? mean(sox.c.slice(i - 199, i + 1)) : null }; out.regime.up = out.regime.ma200 ? out.regime.close > out.regime.ma200 : null; }
  return out;
}

// 給審查單／畫面的文字
function text(S, t, NAME) {
  const s = S.stocks[t]; if (!s) return '';
  const p = v => v == null ? '—' : (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%', f2 = v => v == null ? '—' : v.toFixed(2);
  const w = s.windows, sox = k => w[k]['^SOX'], G = s.groups, L = [];
  L.push(`統計基準：資料至 ${S.cutoff}（每月重算），近 5 年有效 ${s.n} 個交易日；方法：含股利與股本還原，海外取前一個已收盤交易日`);
  L.push(`與費半的隔日開盤相關：近60日 ${f2(sox('近60日').r)}／近250日 ${f2(sox('近250日').r)}／近5年 ${f2(sox('近5年').r)}；Beta（費半漲 1%，開盤平均變動）近250日 ${f2(sox('近250日').beta)}、近5年 ${f2(sox('近5年').beta)}；近5年 R² ${sox('近5年').r == null ? '—' : Math.round(sox('近5年').r ** 2 * 100) + '%'}`);
  L.push(`扣除費半後的獨立相關（近5年）：Vishay ${f2(s.partial['VSH'])}、台積電 ADR ${f2(s.partial['TSM'])}、NASDAQ ${f2(s.partial['^IXIC'])}、NVIDIA ${f2(s.partial['NVDA'])}（接近 0 代表與費半重複）`);
  const gl = (k, g) => `${k}：${g.n} 天，開盤→收盤 漲/平/跌 ${g.up}/${g.flat}/${g.down}，平均 ${p(g.ocMean)}、中位 ${p(g.ocMed)}`;
  L.push('開盤追價（近5年，含股利還原，未扣成本）：');
  for (const k of ['對照：費半<+2%', '費半≥+2%', '費半≥+2%＋開高≥1%', '費半≥+2%＋開高≥2%', '費半≥+2%＋開高≥3%']) L.push('  ' + gl(k, G[k]));
  if (G['可進場觀察日']) {
    const fl = (k, g) => `  ${k}：樣本 ${g.n}；5日 ${p(g.r5.mean)}（中位 ${p(g.r5.med)}，${g.r5.n}）｜20日 ${p(g.r20.mean)}（中位 ${p(g.r20.med)}，${g.r20.n}）｜60日 ${p(g.r60.mean)}（中位 ${p(g.r60.med)}，${g.r60.n}）｜60日內跌破 −10%：${g.stop.hit}/${g.stop.n}`;
    L.push('B 組條件成立日之後的表現（近5年，非實際成交，連續訊號會重複）：');
    for (const k of ['可進場觀察日', '可進場（每段第一天）', '可進場＋費半在200日線上', '可進場＋費半在200日線下']) L.push(fl(k, G[k]));
    L.push('  跌破 −10% 依年度：' + Object.entries(s.byYear).map(([y, v]) => `${y} ${v.hit}/${v.n}`).join('、'));
  }
  if (S.regime) L.push(`目前市場環境：費半 ${S.regime.date} 收 ${f2(S.regime.close)}，200 日線 ${f2(S.regime.ma200)}，${S.regime.up ? '在線上' : '在線下'}（市場環境分類屬初步觀察、未驗證）`);
  L.push('提醒：相關係數不是上漲機率；平均數易受極端值影響，請同時看中位數與樣本數。');
  return L.join('\n');
}

const api = { INTL_TIERS, TIER_NAME, compute, text, corr, pcorr, totalReturn };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLS = api;
})(this);
