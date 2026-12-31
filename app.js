/* TradeLab 前端 v1.9.27 */
'use strict';
const APP_VERSION = '1.9.27';
const $ = s => document.querySelector(s);
const N = Object.assign({}, TL.NAMES, DL.NAMES);
const st = { page: 'home', data: null, m: null, form: null, quotes: {}, perfAcc: 'D', loading: false, err: null };
const LS = { url: 'tl_gas_url', key: 'tl_key', cache: 'tl_cache' };

// ---------- 格式 ----------
const money = v => v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
const pct = (v, d = 1) => v == null || isNaN(v) ? '—' : (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
const cls = v => v == null || Math.abs(v) < 0.00005 ? '' : v > 0 ? 'pos' : 'neg';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tw2vn = hm => { const [h, m] = hm.split(':').map(Number); return String((h + 23) % 24).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };
// ---------- D 組 v1.1.0 小工具 ----------
const MODEN = { day: '當沖', over: '留倉' };
const DIRN = { long: '做多', short: '放空' };
const itemText = it => it.act === 'open' ? `${N[it.t]} ${DIRN[it.dir]} 上限 ${it.maxLots} 張${it.mode ? '｜' + MODEN[it.mode] : ''}${it.stop ? '｜停損 ' + it.stop : ''}` : it.act === 'close' ? `${N[it.t]} 出場${it.maxLots ? ' ' + it.maxLots + ' 張' : '（全部）'}` : `${N[it.t]} 持有不動`;
const planText = p => !p ? '未填' : (p.items || []).length ? p.items.map(itemText).join('；') : '今天不交易';
const lotsTxt = sh => +(Math.abs(sh) / 1000).toFixed(3);
// v1.9.7 違規判斷、警示榜（畫面共用；每次重畫重算一次）
const prevTd = d => { let x = d; for (let i = 0; i < 20; i++) { x = new Date(Date.parse(x + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10); if (st.m.isTd(x)) return x; } return x; };
const dayPnl = (d, t) => { const m = st.m; return m.hist ? m.hist.view.groups.filter(g => g.d === d && g.t === t).reduce((a, g) => a + g.p, 0) : m.loss.all.fills.filter(f => f.date === d && f.t === t && !f.blocked).reduce((a, f) => a + (f.realized || 0), 0); };
const allTd = () => [...new Set(st.m.M.cal.concat(st.m.dAct.fills.map(f => f.date)))].sort();   // 當天收盤資料還沒進來也要算
// v1.9.27 第 11 條：每天全部損益（對帳單＋之後；沒有就用 App 成交），連續 3 個交易日都虧損 → 這天不交易
const dayTot = d => { const m = st.m; return m.hist ? m.hist.view.groups.filter(g => g.d === d).reduce((a, g) => a + g.p, 0) : m.loss.all.fills.filter(f => f.date === d && !f.blocked).reduce((a, f) => a + (f.realized || 0), 0); };
const restOn = d => TLD.restDay(d, allTd(), dayTot);
const judged = () => { const m = st.m, k = m.dAct.fills.length + '|' + Object.keys(st.bars || {}).length; if (m._j && m._jk === k) return m._j; m._jk = k; const E = TLD.tag(TLX.judge(m.dAct.fills, { plans: m.plansBy, prevTd, dayPnl, limitOf: d => TLX.limitNow(m.cfg, d).limit, disc: m.dOpt.disc, barsOf, days: allTd() }), { ref: refD, barsOf, prevTd, mix: mixD }), O = Object.keys(TLX.VT); E.forEach(e => { if (e.tu === true) e.V.push('touch'); if (e.d0 >= TLD.FLAT0 && e.mx === true && TLD.isDay(e)) e.V.push('flat'); if (e.d0 >= TLD.NEW0) { if (e.gp) e.V.push('gap'); if (e.bk) e.V.push('back'); if (restOn(e.d0)) e.V.push('rest'); } e.V.sort((a, b) => O.indexOf(a) - O.indexOf(b)); }); return m._j = E; };
const boardOf = () => { const m = st.m; return m._b || (m._b = m.hist ? TLX.board(m.hist.view.groups, allTd()) : null); };
const w1 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 1e4).toFixed(1) + '萬';
function boardCard() {
  const b = boardOf(); if (!b || !b.list.length) return ''; const o = st.fOpen && st.fOpen.board, all = x => x.bad === x.n ? `${x.n} 次全賠` : `${x.n} 次賠 ${x.bad}`;
  return `<details class="alertb" data-fold="board" ${o ? 'open' : ''}><summary><div class="ch"><b>⚠ 我的交易警示榜</b><i></i></div><div class="abq">犯過的錯，不需要再花錢學一次</div>${b.list.filter((x, i) => i < 3 || x.k === 'afterwin').map(x => `<div class="abl"><span>${esc(x.name)}</span><b>${all(x)}</b></div>`).join('')}</summary>
    ${b.list.map((x, i) => `<div class="abr"><div class="hl"><b>${i + 1}. ${esc(x.name)}</b><b class="dn">${w1(x.p)}</b></div><div>失敗率 <b>${P0(x.rate)}</b>（${all(x)}）${x.n < 10 ? '<span class="few">次數少</span>' : ''}</div>${x.last ? `<div class="muted">最近一次 ${sd(x.last.d)} ${esc(x.last.n)} ${minus(Math.round(x.last.p))}</div>` : ''}</div>`).join('')}
    <div class="muted">全部 ${b.n} 筆，平均失敗率 ${P0(b.base)}。同一筆可能算在兩條裡，金額不能相加</div></details>`;
}
// 寫計畫時選到警示榜的做法，只跳最嚴重的一條（漲停、賺錢隔天另外有提醒）
function boardNote(it) {
  const b = boardOf(); if (!b || it.act !== 'open' || !it.t || !it.dir || !it.mode) return ''; const x = b.list.find(z => !['limit', 'afterwin'].includes(z.k) && z.dir === it.dir && z.mode === it.mode && (!z.t || z.t === it.t)); if (!x) return '';
  return `<div class="szn bad"><b>⚠ 警示榜：${esc(x.name)}</b><br>${x.n} 次賠 ${x.bad} 次，合計 ${w1(x.p)}${x.n < 10 ? '（次數少）' : ''}</div>`;
}
// 一買一賣一張卡：違規的直接看到，正常的收合
const violTxt = (e, k) => k === 'amount' ? `可能賠 ${w1(e.riskAll).slice(1)}，超過每日上限` : k === 'stop' && e.touch ? `碰停損 ${e.touch.stop} 沒出場` : TLX.VT[k];
const oldKeys = () => { const G = {}; st.m.dAct.fills.filter(f => f.status === 'old' || (f.blocked && f.status !== 'old')).forEach(f => { const k = f.date + '|' + f.t + '|' + f.kind[0] + (f.status === 'old' ? '' : 'x'); (G[k] = G[k] || []).push(f); }); return Object.entries(G).map(([k, F]) => ({ k, F, old: F[0].status === 'old', bad: F[0].status !== 'old', t: F[0].t, d0: F[0].date, V: [] })); };
function tradeCard(e, i) {
  const f1 = v => (+v.toFixed(1)).toString(), id = 'tc' + (e.k || e.t + e.d0 + e.F[0].time), F = e.F, out = F.some(f => f.range === 'out'), old = !!e.k, q = old ? F.reduce((a, f) => a + +f.shares, 0) : e.q, unk = old && F.some(f => f.oldPnl == null), pn = old ? F.reduce((a, f) => a + (f.oldPnl || 0), 0) : e.pnl, side = old ? F[0].kind : e.d1 ? (e.dir === 'short' ? '先賣後買' : '先買後賣') : e.dir === 'short' ? '放空中' : '持有中', v = e.V.length > 0;
  return `<div class="tc ${v ? 'viol' : ''}"><details data-fold="${esc(id)}" ${st.fOpen && st.fOpen[id] ? 'open' : ''}><summary><div class="hl"><b>${sd(e.d0)} ${N[e.t] || esc(e.t)}　${side} ${lotsTxt(q)} 張</b><b class="${ng(pn)}">${e.bad ? '沒算進去' : unk ? '看對帳單' : !old && !e.d1 ? '還沒結束' : (old ? '約 ' : '') + sgn(Math.round(pn))}</b></div>
    <div class="muted">${old ? f1(F.reduce((a, f) => a + f.price * f.shares, 0) / q) + (e.bad ? '｜' + DL.STATUS_TEXT[F[0].status] : '｜App 開始前買的') : f1(e.pin) + (e.pout == null ? '' : ' → ' + f1(e.pout)) + (e.d1 && e.d1 !== e.d0 ? `｜${sd(e.d1)} 出場` : '')}</div>${v ? `<div class="vts">${e.V.map(k => `<span>${violTxt(e, k)}</span>`).join('')}</div>${e.d1 && e.pnl > 0 ? '<div class="luck">違規，這次是運氣</div>' : ''}` : ''}${out ? '<div class="ng">⚠ 價格不在當天高低點內，請檢查</div>' : ''}</summary>
    ${F.map(f => `<div class="tf"><div class="hl"><span>${sd(f.date)} ${esc(String(f.time).slice(0, 5))} <b>${f.kind}</b> ${f.price} × ${lotsTxt(f.shares)} 張</span><small>費稅 ${money(f.fee + f.tax + f.sbl)}</small></div>${f.splitOf ? '' : `<button class="btn small" data-tag="${f.id}">行為：${f.tag ? esc(f.tag) : '＋'}</button><button class="btn small" data-void="${f.id}">作廢</button>`}</div>`).join('')}${!old && !v && e.obey == null && e.d1 ? '<div class="muted">沒有當天走勢，沒檢查停損</div>' : ''}</details>${whyLine(e.d0, e.t)}</div>`;
}
function tradeList() {
  const A = judged().concat(oldKeys()).sort((a, b) => a.d0 + (a.F[0].time || '') < b.d0 + (b.F[0].time || '') ? 1 : -1); if (!A.length) return '<div class="muted">還沒有成交紀錄</div>'; const see = e => e.V.length || e.bad || e.F.some(f => f.range === 'out'), V = A.filter(see), K = A.filter(e => !see(e)), n = st.vAll ? 60 : 5, ds = [...new Set(K.map(e => e.d0))];
  return `<div class="ch vh"><b>${V.length ? `⚠ 違規　${V.filter(e => e.V.length).length} 筆` : '✔ 沒有違規'}</b><span class="muted">點一下看明細</span></div>${V.slice(0, n).map(tradeCard).join('')}${V.length > 5 ? `<button class="btn full" id="vMore">${st.vAll ? '只看最近 5 筆' : '看更多'}</button>` : ''}${fbox('fok', K.length ? `正常的成交　${ds.slice(0, 2).map(d => `${sd(d)}：${K.filter(e => e.d0 === d).length} 筆`).join('、')}` : '', K.slice(0, 40).map(tradeCard).join(''))}`;
}
const actName = { buy: '買進', sell: '賣出部分', sellall: '全部賣出', hold: '繼續持有', none: '主動不交易' };

// ---------- 資料 ----------
async function api(params, timeoutMs) {
  const url = localStorage.getItem(LS.url), key = localStorage.getItem(LS.key);
  if (!url) throw new Error('尚未設定後端網址');
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeoutMs || 60000);
  try {
    const r = params.method === 'POST'
      ? await fetch(url, { method: 'POST', body: JSON.stringify({ ...params.body, key }), signal: ctl.signal })
      : await fetch(url + '?' + new URLSearchParams({ ...params, key }).toString(), { signal: ctl.signal });
    const txt = await r.text();
    try { return JSON.parse(txt); } catch (e) { throw new Error('後端回傳的不是資料（可能是部署權限或網址錯誤）'); }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('後端超過 ' + Math.round((timeoutMs || 60000) / 1000) + ' 秒沒有回應');
    throw e;
  } finally { clearTimeout(tm); }
}
// 資料快取：用 Cache Storage（容量比 localStorage 大），打開 App 先顯示上次資料
const DATA_CACHE = 'tradelab-data';
async function cacheSave(d) { try { const c = await caches.open(DATA_CACHE); await c.put('/tradelab-data.json', new Response(JSON.stringify({ ...d, cachedAt: new Date().toISOString() }))); } catch (e) {} }
async function cacheLoad() { try { const c = await caches.open(DATA_CACHE), r = await c.match('/tradelab-data.json'); return r ? await r.json() : null; } catch (e) { return null; } }
async function load(full) {
  st.loading = true; st.err = null; renderStatus();
  try {
    if (!st.ref) st.ref = await (await fetch('ref.json?v=' + APP_VERSION)).json();
    // 1) 先顯示上次的資料（不用等後端）
    if (!st.data) { const c = await cacheLoad(); if (c && c.prices) { st.data = { ...c, ref: st.ref, offline: true }; rebuild(); } }
    // 2) 背景向後端取最新資料
    let d;
    if (full || !st.data || st.data.offline) d = await api({ action: 'all' }, 90000);
    else { const u = await api({ action: 'user' }); d = { ...st.data, ...u }; delete d.ref; }
    if (!d.ok) throw new Error(d.error || '讀取失敗');
    st.data = { ...d, ref: st.ref, offline: false };
    if (d.prices) cacheSave(d);
    rebuild();
  } catch (e) {
    st.err = e.message || String(e);
    if (st.data) toast('更新失敗：' + st.err + '（顯示上次資料）');
  }
  st.loading = false; renderStatus();
  if (!st.m) showError(st.err || '沒有資料');
}
function rebuild() {
  try {
    dropEarly();
    st.m = TLM.build(st.data);
    { const m = st.m; if (st.vowDay !== m.today && st.page === 'home' && m.isTd(m.today) && m.hm >= '05:30' && m.hm < '09:30' && !vowRead(m.today)) { st.page = 'rules'; st.vowDay = m.today; } }   // v1.9.10 開盤前先看守則；v1.9.11 每天一次，App 沒關也會出現
    try { st.stats = st.data.intlHist && st.data.intlHist['^SOX'] ? TLS.compute(st.m.M, st.data.intlHist) : null; } catch (e) { st.stats = null; console.error(e); }
    render();
  } catch (e) { console.error(e); st.m = null; st.err = '資料計算錯誤：' + (e.message || e); showError(st.err); }
}
function showError(msg) {
  $('#main').innerHTML = `<div class="card warn"><div class="big">無法載入</div><p>${esc(msg)}</p>
    <button class="btn primary" id="errRetry">重試</button><button class="btn" id="errSet">設定網址與密碼</button></div>
    <div class="muted">App ${APP_VERSION}</div>`;
  $('#errRetry').onclick = () => load(true); $('#errSet').onclick = () => showSettings(msg);
}
function renderStatus() {
  const el = $('#btnReload'); if (el) { el.textContent = st.loading ? '…' : '↻'; el.disabled = st.loading; }
  const v = $('#ver'); if (v) v.textContent = 'v' + APP_VERSION + (st.data && st.data.offline ? '・上次資料' : '');
}

// ---------- 外框 ----------
function render() {
  const m = st.m; if (!m) return;
  const ph = $('#phase'); ph.textContent = m.phase === '試跑' ? '試跑中（不計入）' : '正式實驗';
  $('#dataPill').textContent = '資料 ' + m.last.slice(5).replace('-', '/'); ph.className = 'tag' + (m.phase === '試跑' ? ' trial' : '');
  $('#clock').textContent = `台 ${m.hm}｜越 ${tw2vn(m.hm)}`;
  renderStatus();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.p === st.page));
  $('#main').dataset.p = st.page;
  $('#main').innerHTML = ({ home, decide, market, rules, perf, pdca, loss, hist, calc, kb })[st.page]() + (st.page === 'rules' ? '<div class="muted foot">B、C 組策略未通過驗證，只做模擬交易，不連接券商</div>' : '');
  bindPage();
  setTimeout(loadBars, 0); setTimeout(lampAuto, 0); setTimeout(gateAuto, 0); setTimeout(amLoad, 0); histSync();
}
// v1.9.11 時間過了重要的點、或換了一天，就重新計算（App 一直開著也會更新）
const SEGS = ['05:30', '06:00', '07:00', '08:46', '09:00', '09:30', '10:00', '13:31', '14:40', '18:10'], segOf = h => SEGS.filter(x => x <= h).length;
function freshen(auto) {
  const m = st.m; if (!m) return false; const n = TLM.nowTW(), d = n.slice(0, 10), nd = d !== m.today; if (!nd && segOf(n.slice(11, 16)) === segOf(m.hm)) return false;
  const a = document.activeElement; if (auto && (!['home', 'rules'].includes(st.page) || !$('#modal').hidden || st.loading || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName)))) return false;
  rebuild(); if (nd && !st.loading) load(true); return true;
}
const tick = () => { if (!st.m) return; const t = TLM.nowTW().slice(11, 16); $('#clock').textContent = `台 ${t}｜越 ${tw2vn(t)}`; if (!document.hidden && !freshen(true)) { gateAuto(); amLoad(); } };
function go(p) { st.page = p; st.sent = null; if (!freshen()) render(); window.scrollTo(0, 0); if (p === 'market') { if (st.m) flag('mk', flowNow().D); loadMarket(false); } }   // v1.2.1：只有換頁才捲回頂端

// ---------- v1.3.0 先賣後買總表 ----------
const barsOf = (t, d) => (st.bars && st.bars[t + '|' + d]) || null;
// 只抓需要的日子：總表各筆＋最近一個有成交的日子（含留倉的股票）
async function loadBars() {
  const L = st.m && st.m.loss; if (!L || !L.ready || st.barsLoading || st.data.offline) return;
  const want = L.base.filter(r => DL.TICKERS.includes(r.t)).map(r => r.id);
  if (L.lastDay) for (const t of DL.TICKERS) if (L.all.fills.some(f => f.t === t)) want.push(t + '|' + L.lastDay);
  want.push(...obeyKeys()); [...new Set(st.m.dAct.fills.filter(f => !f.blocked).map(f => f.date))].slice(-40).forEach(d => want.push('0053|' + d, '^TWII|' + d, '^TWII|' + prevTd(d)));   // v1.9.10 看大盤方向
  const keys = [...new Set(want.map(k => /^\d{4}-/.test(k) ? k.slice(11) + '|' + k.slice(0, 10) : k))];
  st.barsAsked = st.barsAsked || {}; const need = keys.filter(k => !(st.bars && st.bars[k]) && !st.barsAsked[k]); if (!need.length) return;
  st.barsLoading = true;
  try { for (let i = 0; i < need.length; i += 60) { const r = await api({ action: 'bars', keys: need.slice(i, i + 60).join(',') }, 60000); if (r.ok && r.rows) { st.bars = st.bars || {}; for (const x of r.rows) st.bars[x.t + '|' + x.date] = x; } } need.forEach(k => { st.barsAsked[k] = 1; }); }
  catch (e) { need.forEach(k => { st.barsAsked[k] = 1; }); console.error(e); }
  st.barsLoading = false; if (['home', 'loss', 'hist', 'rules', 'pdca'].includes(st.page)) render(); else if (st.page === 'decide' && !st.form) render();
}
const wan = v => v == null ? '—' : (v < 0 ? '−' : '') + (Math.abs(v) / 10000).toFixed(1) + ' 萬';
const minus = v => money(v).replace('-', '−');
// v1.9.2 你賠掉的錢：只列虧損，不列獲利（淨額看「真實成績」）
const LDIR = { S: '先賣後買', L: '先買後賣', '?': '分不出方向' };
function lossWhy(a) {   // 這筆為什麼賠：不利幅度
  if (!a.h) return a.cat; const R = rowsOf(a), up = v => Math.round(Math.abs(v) * 100) + '%'; if (a.cat === '漲停買不回') { const x = (st.data.user.past || []).find(z => z.forced && z.t === a.t && (z.date === a.d || z.forced[0] === a.d)); const e = x && x.entries, q = e && e.reduce((s, z) => s + z[2], 0); return '漲停買不回' + (q ? `，不利 ${up(x.forced[1] / (e.reduce((s, z) => s + z[1] * z[2], 0) / q) - 1)}` : ''); }
  const by = wavg(R.filter(r => TLH.isBuy(r.k))), se = wavg(R.filter(r => !TLH.isBuy(r.k))), g = st.m.hist.groups.find(z => z.d === a.d && z.t === a.t && z.cat === a.cat); let v = null; if (g && g.lots) { const o = wavg(g.lots); v = (a.dir === 'S' ? by : se) / o - 1; } else if (by && se) v = se / by - 1;
  return v == null || !isFinite(v) ? a.cat : g && g.lots ? `${a.cat}抱到${v < 0 ? '跌' : '漲'} ${up(v)}` : `當沖，不利 ${up(v)}`;
}
function lossHero(full) {
  const m = st.m, X = m.lossOnly, L = m.loss; if (!L.ready) return `<div class="card warn"><b>你賠掉的錢</b><div>後端更新並執行一次 setup 後出現</div></div>`; if (!X) return '';
  const F = TLX.summary(L.rows(barsOf)).forced, ln = (k, o) => o.n ? `<div class="lsp"><span>${LDIR[k]}　${o.n} 次</span><b>${minus(Math.round(o.p))}</b></div>` : '';
  return `<div class="card loss-hero"><div class="lh1">你賠掉的錢　${X.n} 次</div><div class="lh2">${minus(Math.round(X.p))}<small> 元</small></div>${ln('S', X.S)}${ln('L', X.L)}${ln('?', X.Q)}
    <div class="lw"><b>最慘的三次</b>${X.worst.map(a => `<button class="lwr" ${a.h ? `data-lday="${a.d}"` : 'data-go="loss"'}><span>${sd(a.d)}</span><span><b>${esc(a.n)}</b><small>${esc(lossWhy(a))}</small></span><b>${wan(a.p)}</b></button>`).join('')}${X.day ? `<div class="lsp"><span>最慘的一天　${sd(X.day.d)}</span><b>${wan(X.day.p)}</b></div>` : ''}</div>
    ${F.n ? `<div class="lh4">漲停買不回 ${F.n} 次，賠 ${minus(F.total)}${full ? '' : `<br>距離上次 ${dayGap(F.last.date)} 天`}</div>` : ''}
    <div class="muted">只加賠錢的，已扣手續費和稅；賺賠相抵看「真實成績」${X.to ? `。對帳單到 ${sd(X.to)}，之後用 App 的成交` : ''}</div>${full ? '' : '<button class="btn full" data-go="loss">看每一筆賠錢的 ›</button>'}</div>`;
}
const dayGap = d => Math.max(0, Math.round((Date.parse(TLM.nowTW().slice(0, 10)) - Date.parse(d)) / 864e5));
// v1.4.0 昨天最弱的那檔要放空（不管有沒有勾理由）→ 顯示歷史結果；勾了理由但其實不是最弱 → 也講清楚
function weakNote(it) {
  const m = st.m, w = m.weakest, f = st.form, tick = f && f.reasons.includes('前一天最弱勢'), S = TLA.WEAK_STATS[it.t]; if (!w || !it.t || it.dir !== 'short' || !S || (!tick && w.t !== it.t)) return '';
  const head = w.t === it.t ? `${N[it.t]}是 ${m.last.slice(5).replace('-', '/')} 四檔最弱（${pct(w.chg)}）` : `${m.last.slice(5).replace('-', '/')} 最弱的是${N[w.t]}（${pct(w.chg)}），不是${N[it.t]}`;
  return `<div class="szn bad"><b>${head}</b><br>${N[it.t]}前一天最弱、大盤又開低時，開盤放空、收盤回補：${S[0]} 次，勝率 <b>${(S[1] * 100).toFixed(1)}%</b>，平均 <b>${(S[2] * 100).toFixed(2).replace('-', '−')}%</b><br>${S[1] < 0.45 ? '輸多贏少，這個理由不能單獨用' : '和丟銅板差不多，這個理由沒有優勢'}<br><small>2018 起，已扣手續費和稅，沒算滑價和漲停買不回</small></div>`;
}
function invalBox(it, i) {
  if (!it.t) return ''; const L = TLM.INVAL[it.dir] || [];
  return `<label id="nv${i}">什麼情況代表我看錯了？（${st.form && st.form.late ? '選填' : '必填'}）</label><div class="chips">${L.map(x => `<button class="chip ${it.inval === x ? 'sel' : ''}" data-inv="${i}|${x}">${x}</button>`).join('')}</div>
    <input data-in="${i}|inval" maxlength="80" value="${esc(it.inval)}" placeholder="選一個，或自己寫">`;
}
// 收盤後：理由幾點失效、之後多久才出場
function invalLine() {
  const L = st.m.loss; if (!L.ready || !L.lastDay) return ''; const p = st.m.plansBy[L.lastDay]; if (!p) return '';
  const h = (p.items || []).filter(x => x.act === 'open' && x.inval).map(x => {
    const F = L.all.fills.filter(f => f.date === L.lastDay && f.t === x.t && !f.blocked), en = F.find(f => f.status !== 'exit'); if (!en) return '';
    const b = barsOf(x.t, L.lastDay), ref = L.ref(x.t, L.lastDay), ib = barsOf('^TWII', L.lastDay), ip = barsOf('^TWII', prevTd(L.lastDay)), r = TLX.invalCheck({ dir: x.dir, inval: x.inval, stop: x.stop || TLX.stopPrice(x.dir, en.price), bars: b && b.bars, ref, entry: en.time, exits: F.filter(f => f.status === 'exit').map(f => f.time), ix: ib && ip && ip.bars.length ? { bars: ib.bars, ref: ip.bars[ip.bars.length - 1][4] } : null });
    const body = !r ? '請自己核對' : !r.at ? '沒有發生' : `<b class="ng">${r.at} 已發生</b>，${r.end ? (r.late > 0 ? `${r.late} 分鐘後（${r.end}）才全部出場` : `${r.end} 已出場`) : '當天沒有出場'}`;
    return `<div>${N[x.t]} ${DIRN[x.dir]}｜${esc(x.inval)}：${body}</div>`; }).join('');
  return h ? `<div class="card tight"><div class="ch"><b>理由失效檢查</b><span class="muted">${L.lastDay.slice(5).replace('-', '/')}</span></div>${h}</div>` : '';
}
// 選「放空」時跳出過去買不回來的紀錄，按了才能送出計畫
function shortGate(it, i) {
  const m = st.m, q = m.quotes[it.t]; if (it.act !== 'open' || it.dir !== 'short' || !it.t || !q || it.t === '0053') return '';
  const S = m.loss.ready ? TLX.summary(m.loss.rows(barsOf)).forced : { n: 0, rows: [] };
  return `<div class="gate">${S.n ? `<details data-fold="gate" ${st.fOpen && st.fOpen.gate ? 'open' : ''}><summary><b>放空遇漲停，買不回來：${S.n} 次賠 ${minus(S.total).replace('−', '')}</b></summary>` : '<b>放空遇漲停，就買不回來</b>'}${S.rows.map(r => `<div class="gr"><span>${r.date.slice(5).replace('-', '/')} ${esc(r.name)} ${lotsTxt(r.sold)} 張</span><b>${minus(r.pnl)}</b></div>`).join('')}${S.n ? '</details>' : ''}${touchTxt() ? `<div>${touchTxt()}</div>` : ''}
    <button id="nk${i}" class="btn full ${it.ack ? 'sel' : ''}" data-ack="${i}">${it.ack ? '✔ ' : ''}我知道可能買不回來</button></div>`;
}
// ---------- v1.5.0 歷史區 ----------
const P0 = x => x == null ? '—' : Math.round(x * 100) + '%', sgn = v => (v > 0 ? '+' : '') + minus(v), sd = d => d.slice(5).replace('-', '/'), ng = v => v < 0 ? 'ng' : '';
// v1.9.5 對帳單之後的成交已經算進來，說清楚哪些是估算
const afterTxt = h => { const A = h.after.list, D = [...new Set(A.map(g => g.d))].sort(); return A.length ? `<div class="muted">對帳單之後（${D.length > 1 ? sd(D[0]) + '～' : ''}${sd(D[D.length - 1])}）已加 <b>${sgn(Math.round(h.after.p))}</b>，${h.after.est ? 'App 估算，匯入新對帳單會換成券商金額' : '和券商金額對過'}</div>` : h.later ? `<div class="muted">對帳單之後 App 記了 ${h.later} 筆，還沒有結算</div>` : ''; };
// 同期只抱 0053（已調整分割，未計配息）；只當對照
function vs53(h) { const S = st.m.M.s['0053'].full_c, D = Object.keys(S).filter(d => S[d] > 0).sort(), a = D.filter(d => d < h.from).pop(), b = D[D.length - 1]; if (!a || b <= a) return ''; const r = S[b] / S[a] - 1; return `<div class="v53">同期只抱 0053：<b class="${ng(r)}">${pct(r, 1)}</b>（每 100 萬${r >= 0 ? '賺' : '賠'} ${(Math.abs(r) * 100).toFixed(1)} 萬）</div>`; }
function scoreCard() {
  const m = st.m, h = m.hist; if (!m.stmtReady) return `<div class="card warn"><b>歷史區</b><div>後端更新到 v1.5.0 並執行一次 setup 後出現</div></div>`;
  if (!h) return `<div class="card"><b>歷史區還沒有資料</b><div>匯入券商對帳單後，會看到真實成績和圖表</div><button class="btn primary full" data-go="hist">去匯入 ›</button></div>`;
  return `<div class="card"><div class="muted">真實成績（已實現＋帳面）</div><div class="score ${ng(h.net == null ? h.view.total : h.net)}">${sgn(Math.round(h.net == null ? h.view.total : h.net))}<small> 元</small></div>
    <div>已實現 ${sgn(Math.round(h.view.total))}｜帳面 ${h.un == null ? '缺股價' : sgn(Math.round(h.un))}</div><div class="muted">最高曾到 ${wan(h.view.peak.cum)}（${sd(h.view.peak.d)}）｜對帳單 ${sd(h.from)}～${sd(h.to)}</div>${afterTxt(h)}${vs53(h)}
    ${st.page === 'home' && h.cmp ? `<div class="cmpl ${h.cmp.gain >= 0 ? 'big3' : ''}">${h.cmp.gain >= 0 ? '<div>沒守 3% 停損，少賺</div>' : '<div>每筆都守 3% 停損，反而少賺</div>'}<b class="g3">${wan(Math.abs(h.cmp.gain))}</b><div>每筆都守 <b>${sgn(h.cmp.rule)}</b>｜實際 <b>${sgn(h.cmp.act)}</b></div><small>推算的，不保證以後</small></div>` : ''}</div>`;
}
const ACCT = { '普通': '現股', '融資': '融資', '融券': '融券' };
function posCard() {
  const h = st.m.hist; if (!h) return ''; if (!h.pos.length) return '<div class="card tight"><b>手上持股</b><div class="muted">沒有持股</div></div>';
  return `<div class="card tight"><div class="ch"><b>手上持股</b><span class="muted">收盤 ${sd(st.m.last)}</span></div>${h.pos.map(o => { const gap = o.stop && o.close ? Math.abs(o.close / o.stop - 1) : null;
    return `<div class="posr ${o.hit ? 'hit' : ''}"><div class="hl"><b>${esc(N[o.t] || o.n || o.t)} ${ACCT[o.a]} ${o.dir === 'short' ? '放空 ' : ''}${lotsTxt(o.q)} 張</b><b class="${ng(o.un)}">${o.un == null ? '缺股價' : sgn(Math.round(o.un))}</b></div>
      <div class="hl"><span class="muted">均價 ${o.avg.toFixed(1)}｜收盤 ${o.close == null ? '—' : o.close}</span><button class="btn small" data-stop="${o.k}">${o.stop ? '停損 ' + o.stop : '設停損'}</button></div>
      ${o.hit ? `<div class="ng"><b>已到停損線 ${o.stop}：照你自己訂的，出場，不等反彈</b></div>` : o.stop ? `<div class="${gap < 0.03 ? 'ng' : 'muted'}">離停損線還有 ${(gap * 100).toFixed(1)}%</div>` : noStop(o)}</div>`; }).join('')}
    <div class="muted">只提醒，不會自動下單；要在券商另外設條件單</div></div>`;
}
// ---------- v1.6.0 停損計算機、條件單確認、守紀律 ----------
const P3 = o => TLX.stopPrice(o.dir, o.avg), past3 = o => o.close != null && (o.dir === 'long' ? o.close <= P3(o) : o.close >= P3(o));
function noStop(o) { return past3(o) ? `<div class="ng"><b>還沒有停損線</b>：3% 是 ${P3(o)}，已經超過了，請現在訂一個底線</div>` : `<div class="ng"><b>還沒有停損線</b>：3% 是 ${P3(o)}</div>`; }
const newCalc = () => { const p = st.m.planX && !st.m.planX.late && (st.m.planX.items || []).find(x => x.act === 'open'); return { t: p ? p.t : '', dir: p ? p.dir : '', mode: p && p.mode ? p.mode : '', acct: '現股', entry: '', lots: 1, tape: [], touched: '', why: '' }; };
function calcRes(c) {   // 進場價、方向、方式 → 停損價和張數；同一檔已有部位時合併算
  const m = st.m, e = +c.entry, n = Math.max(1, Math.round(+c.lots) || 1); if (!c.t || !c.dir || !c.mode || !(e > 0)) return null;
  const o = m.dAct.open.find(x => x.t === c.t && x.dir === c.dir), oq = o ? Math.abs(o.sh) / 1000 : 0, avgF = o ? m.dAct.fills.filter(f => f.t === c.t && !f.blocked && f.date >= o.d0 && f.status !== 'exit') : [], oa = o ? avgF.reduce((a, f) => a + f.price * f.shares, 0) / avgF.reduce((a, f) => a + f.shares, 0) : 0;
  const avg = (e * n + oa * oq) / (n + oq), stop = TLX.tighter(c.dir, TLX.stopPrice(c.dir, e), o ? TLX.tighter(c.dir, o.stop, TLX.stopPrice(c.dir, avg)) : null), q = m.quotes[c.t], arg = { dir: c.dir, stop, disc: m.dOpt.disc, mode: c.mode, etf: c.t === '0053' };
  const bad = c.dir === 'short' ? stop <= e : stop >= e; if (bad) return { bad: true, stop, o, oq };
  const z = TLX.sizing({ ...arg, entry: e, limit: m.left, lots: n }), old = o ? TLX.sizing({ ...arg, entry: oa, limit: m.left, lots: oq }) : null, oldL = old && !old.bad ? old.loss : 0, max = Math.max(0, Math.floor((m.left - oldL) / z.perLot)), ext = q && c.t !== '0053' ? (c.dir === 'short' ? TLA.limUp(q.close) : TLA.limDn(q.close)) : null;
  return { stop, per: z.perLot, max, loss: z.loss + oldL, n, over: n > max, o, oq, avg, ext, extL: ext ? TLX.sizing({ ...arg, stop: ext, entry: e, limit: m.left, lots: n }) : null };
}
const BUSY = [['g', '🟢 可以看盤', '照原規則'], ['y', '🟡 有會議', '不放空，每日上限減半'], ['r', '🔴 無法看盤', '不做當沖']];
const gapUp = c => { const q = st.m.quotes[c.t]; return q && +c.entry > 0 && c.t !== '0053' ? TLA.limUp(q.close) / +c.entry - 1 : null; };
function blocks(c) {   // 防呆：符合任一條就不能記下
  const m = st.m, B = [], g = gapUp(c), sh = c.dir === 'short'; if (sh && c.touched === 'y') B.push('碰過漲停，整天不放空，打開了也不行'); if (sh && g != null && g <= 0.03) B.push(g < 0 ? '進場價高過漲停價，請檢查' : `離漲停 ${TLA.limUp(m.quotes[c.t].close)} 只有 ${(g * 100).toFixed(1)}%，3% 以內不放空`);
  if (m.busy === 'y' && sh) B.push('這天有會議，不放空'); if (m.busy === 'r' && c.mode === 'day') B.push('這天無法看盤，不做當沖'); return B;
}
function blockBox(B, sh) {
  const L = sh ? allCards().filter(c => c.id === 'live-forced' || c.id === 'k-luck' || c.id === 'k-lock') : [], f = id => L.find(c => c.id === id), a = f('k-luck'), b = f('k-lock'), d = f('live-forced');
  return `<div class="stopno"><b>✘ 這筆不能做</b>${B.map(x => `<div>${x}</div>`).join('')}${a || b || d ? `<div class="own">${a ? `<div>你說過：<b>「${esc(a.title)}」</b></div>` : ''}${b ? `<div>${esc(b.title)}：<b>${esc(b.prob)}</b></div>` : ''}${d ? `<div>漲停買不回：<b>${esc(d.prob)}</b></div>` : ''}${sh && touchTxt() ? `<div><b>${touchTxt()}</b></div>` : ''}</div>` : ''}</div>`;
}
const calcZone = () => { const c = st.cf, x = { t: c.t, act: 'open', dir: c.dir, mode: c.mode, entry: c.entry, live: true, d: st.m.orderDay }; return c.t && c.dir ? zoneNote(x) + low5Note(x) : ''; };   // v1.9.9 臨時想下單也先看圖
function calcOut() {
  const m = st.m, c = st.cf, B = blocks(c); if (B.length) return blockBox(B, c.dir === 'short' && B.some(x => /漲停/.test(x))); const r = calcRes(c); if (!r) return '<div class="muted">上面都填好，停損價會自動出現</div>';
  if (r.bad) return `<div class="szn bad"><b>手上 ${r.oq} 張的停損是 ${r.stop}，已經碰到了</b><br>這時候不能再加碼，應該先出場</div>`;
  const hp = m.hist && m.hist.pos.find(x => x.t === c.t && x.dir === c.dir && x.un < 0 && (x.dir === 'long' ? +c.entry < x.avg : +c.entry > x.avg));
  return `<div class="stopbox"><span>停損價（3%）</span><b>${r.stop}</b><button class="btn small" id="cCopy">複製</button></div>${tpBox({ t: c.t, dir: c.dir, mode: c.mode, px: +c.entry, lots: r.n }, m.orderDay)}
    <div class="lstat"><span>1 張約賠（含費用）</span><b>${money(r.per)}</b></div><div class="lstat"><span>${sd(m.orderDay)} 還可以賠</span><b>${money(m.left)}</b></div>${m.todayPnl < 0 || m.reserved ? `<div class="muted">上限 ${money(m.dayLimit)}${m.todayPnl < 0 ? `，已賠 ${money(-m.todayPnl)}` : ''}${m.reserved ? `，其他記下的單佔用 ${money(m.reserved)}` : ''}</div>` : ''}
    <div class="lstat"><span>最多可以下</span><b class="${r.over ? 'ng' : ''}">${r.max} 張</b></div><div class="lstat"><span>${r.oq ? `連同手上 ${r.oq} 張，` : ''}碰到停損約賠</span><b class="${r.over ? 'ng' : ''}">${money(r.loss)}</b></div>
    ${r.over ? `<div class="szn bad"><b>${r.max ? `${r.n} 張超過當天的上限，最多 ${r.max} 張` : '當天的額度不夠，1 張都不能下'}</b></div>` : ''}
    ${c.dir === 'short' && c.t !== '0053' ? `<div class="szn bad"><b>放空遇到漲停，買不回來。</b>停損沒有用${r.extL && !r.extL.bad ? `：漲停 ${r.ext} 時，${r.n} 張約賠 ${money(r.extL.loss)}` : ''}</div>` : ''}
    ${kbPop(c)}${r.oq ? `<div class="muted">加碼後平均 ${r.avg.toFixed(1)}；停損只能縮緊，不能放寬</div>` : ''}${hp ? `<div class="szn bad"><b>這是攤平：</b>手上已有${ACCT[hp.a]} ${lotsTxt(hp.q)} 張，均價 ${hp.avg.toFixed(1)}，帳面 ${minus(Math.round(hp.un))}</div>` : ''}${thoughtNote({ t: c.t })}`;
}
// v1.9.17 盤中想下單，先分清楚：在等機會，還是怕錯過
const inMkt = () => { const m = st.m; return m.isTd(m.today) && m.orderDay === m.today && m.hm >= '09:00' && m.hm <= '13:30'; };
const holdDays = () => (st.data.user.daily || []).filter(x => x.hold).map(x => x.date).sort();
const isFomo = c => inMkt() && (c.why === 'fomo' || (!c.why && !!dailyOf(st.m.today).hold));
function whyNow(c) {
  if (!inMkt()) return ''; if (!isFomo(c)) return `<div class="whn"><b>現在為什麼想下單？</b><div>${[['wait', '在等機會'], ['fomo', '怕錯過']].map(([k, l]) => `<button class="btn ${c.why === k ? 'sel' : ''}" data-cs="why|${k}">${l}</button>`).join('')}</div></div>`;
  const ok = dailyOf(st.m.today).hold, n = holdDays().length; return `<div class="card fomo"><div class="big">怕錯過，今天不下單</div><div class="fq">錯過的獲利，不是我的虧損</div>${ok ? `<div class="fend">✔ 今天忍住了${n > 1 ? `，累計 ${n} 天` : ''}</div>` : '<button class="btn primary full" id="holdOk">今天忍住了</button>'}<button class="btn full" data-cs="why|wait">我選錯了，我是在等機會</button></div>`;
}
// v1.9.17 10:00 檢查：和 09:20 的價格比，已經彈回就不放空
async function amLoad() {
  const m = st.m; if (!m || !['home', 'calc'].includes(st.page) || !inMkt() || m.hm < '10:00' || posList(m.today).length || st.data.offline || st.amBusy || Date.now() - (st.amAt || 0) < 3e5) return; st.amAt = Date.now(); st.amBusy = true;
  try { const r = await api({ action: 'am' }, 30000); if (r.ok && r.am) st.am = r; } catch (e) {} st.amBusy = false; if (st.page === 'home' && $('#modal').hidden) render(); else if (st.page === 'calc' && $('#cRule')) $('#cRule').innerHTML = tmpBox();
}
const amOf = t => { const a = st.am, m = st.m, x = a && a.date === m.today && a.rows[t], q = m.quotes[t]; if (!x || !q || x.at < '09:40') return null; const drop = x.p920 / q.close - 1; return { ...x, drop, up: x.now > x.p920, bad: x.now > x.p920 && drop <= -0.02 }; };
const TEN = '過去 26 次：09:20 已跌 2%，10:00 彈回才放空，只賺 31%，平均 −0.53%';
function tenNote() {
  const m = st.m; if (!inMkt() || m.hm < '10:00' || posList(m.today).length) return ''; const L = DL.STOCKS.map(t => [t, amOf(t)]).filter(x => x[1]), r = v => +(+v).toFixed(1); if (!L.length) return '<div class="ten"><b>10:00 檢查</b><div class="muted">和 09:20 的價格比，已經彈回就不放空。價格還沒讀到，請自己看</div></div>';
  return `<div class="ten"><div class="hl"><b>10:00 檢查：彈回了嗎？</b><small>價格 台 ${L[0][1].at}</small></div><table class="cmp"><tr><th></th><th>09:20</th><th>最新</th><th></th></tr>${L.map(([t, x]) => `<tr><td>${N[t]}</td><td>${r(x.p920)}</td><td>${r(x.now)}</td><td>${x.bad ? '<b class="ng">彈回，不放空</b>' : x.up ? '比 09:20 高' : '沒彈回'}</td></tr>`).join('')}</table>${L.some(x => x[1].bad) ? `<div class="muted">${TEN}（未扣費用，期間短）</div>` : ''}</div>`;
}
// v1.9.17 規則 ⑧ 檢討：費半六組，1 月底提醒
const eightCard = () => { const d = st.m.today; return d < '2027-01-25' || d > '2027-02-12' || flag('eight') ? '' : `<div class="card warn"><b>第 8 條試行一個月了，該檢討</b><div>看數字決定：保留、修改，或拿掉</div><button class="btn full" data-eight>看我的數字 ›</button></div>`; };
function soxCard() {
  const m = st.m; if (!m.hist) return ''; const { R, un, off } = TLD.soxBins(m.hist.view.groups, soxD); if (!R.some(x => x.S.n + x.L.n)) return ''; const c = z => z.n ? `${z.n} 次賺 ${z.win}<br><b class="${ng(z.p)}">${w1(z.p) || '0'}</b>` : '—', u = R.filter(x => x.flat).map(x => x.k);
  return fbox('sox6', '第 8 條檢討：昨晚費半和我的當沖', `<div class="card tight"><table class="cmp sx6"><tr><th>昨晚費半</th><th>放空</th><th>買進</th></tr>${R.map(x => `<tr class="${x.flat ? 'now' : ''}"><td>${x.k}</td><td>${c(x.S)}</td><td>${c(x.L)}</td></tr>`).join('')}</table><div class="muted">黃色＝多空不明，第 8 條不做的日子。${un.n ? `${un.n} 次查不到買賣方向${off.n ? `、${off.n} 次前一晚美股休市` : ''}，沒放進來。` : ''}每一格次數都少，只能參考。1 月底一起決定保留還是修改</div></div>`);
}
const TAPE = [['大盤', ['大盤弱', '大盤強']], ['成交量', ['量縮一半', '量放大']], ['上下一檔買賣單', ['賣單多', '買單多']], ['型態', ['倒U', '碗狀']], ['我覺得', ['補跌', '上方套牢']]];
function calc() {
  const m = st.m, c = st.cf || (st.cf = newCalc()), b = (k, v, l, dis) => `<button class="btn ${c[k] === v ? 'sel' : ''}" data-cs="${k}|${v}" ${dis ? 'disabled' : ''}>${l}</button>`;
  if (!m.checkReady) return `<div class="card warn"><b>停損計算機</b><div>後端更新到 v1.6.0 並執行一次 setup 後出現</div></div><button class="btn full" data-go="home">回首頁</button>`;
  if (c.dir === 'short' && c.t && !c.touched && m.orderDay === m.today && tuOf(c.t)) c.touched = tuOf(c.t);
  const lock = c.t && c.dir && m.modeOf[[m.orderDay, c.t, c.dir]];
  if (isFomo(c)) return checkCard() + whyNow(c) + `<button class="btn full" data-go="home">回首頁</button>`;
  return checkCard() + `<div class="card">${whyNow(c)}<div id="cRule">${tmpBox()}</div><div class="big">下單前，先算停損</div><div class="muted">交易日 ${sd(m.orderDay)}</div>
    <label>這天能不能看盤？</label><div class="busy">${BUSY.map(x => `<button class="btn ${m.busy === x[0] ? 'sel' : ''}" data-busy="${x[0]}">${x[1]}</button>`).join('')}</div>${m.busy ? `<div class="muted">${BUSY.find(x => x[0] === m.busy)[2]}</div>` : ''}
    <label>股票</label><div>${DL.TICKERS.map(t => b('t', t, N[t], t === '0053' && c.dir === 'short')).join('')}</div>
    <label>買還是空</label><div>${b('dir', 'long', '買進')}${b('dir', 'short', '放空', c.t === '0053')}</div>
    <label>當沖還是留倉（選了就不能改）</label><div>${b('mode', 'day', '當沖')}${b('mode', 'over', '留倉')}</div>${lock && c.mode && lock !== c.mode ? `<div class="szn bad"><b>你原本選「${MODEN[lock]}」</b><br>現在改成「${MODEN[c.mode]}」會記一次違規</div>` : ''}
    ${c.dir === 'long' && c.mode === 'over' ? `<div>${b('acct', '現股', '現股')}${b('acct', '融資', '融資')}</div>` : ''}
    <label>進場價</label><input id="cEntry" type="number" inputmode="decimal" step="0.5" value="${esc(c.entry)}" placeholder="${c.t ? '昨收 ' + m.quotes[c.t].close : ''}"><div id="cZone">${calcZone()}</div>
    ${c.dir === 'short' && c.t !== '0053' ? `<label>這檔當天碰過漲停嗎？</label><div>${b('touched', 'n', '沒有')}${b('touched', 'y', '有')}</div>` : ''}${c.dir === 'long' && c.t && c.t !== '0053' ? `<label>這檔當天碰過跌停嗎？</label><div>${b('tdn', 'n', '沒有')}${b('tdn', 'y', '有')}</div>` : ''}
    <label>張數</label><div class="stepper"><button data-cn="-1" aria-label="減 1 張">−</button><input id="cLots" type="number" inputmode="numeric" min="1" value="${esc(c.lots)}"><button data-cn="1" aria-label="加 1 張">＋</button></div>
    <div id="cOut">${calcOut()}</div>
    <label>現在盤面（看到什麼就選，可以不選）</label>${TAPE.map(([k, L]) => `<div class="tape"><span style="width:112px">${k}</span>${L.map(x => `<button class="chip ${c.tape.includes(x) ? 'sel' : ''}" data-tape="${x}">${icoTxt(x)}</button>`).join('')}</div>`).join('')}
    <button class="btn primary full" id="cSave" style="margin-top:12px">記下來，再去券商下單</button></div>${obeyCard()}<button class="btn full" data-go="home">回首頁</button>`;
}
// v1.9.13 試算表每週六自動備份（後端做）；失敗或超過 9 天沒成功，首頁會出現
const bkOf = () => st.data.user.backup, bkBad = () => { const b = bkOf(); return b !== undefined && !st.data.offline && !!b && (!b.ok || dayGap(b.okAt || b.at) > 9); };
function bkLine() { const b = bkOf(); if (b === undefined) return ''; if (!b) return '<div class="card tight"><b>試算表備份</b><div class="muted">還沒備份過。每週六台灣中午自動做</div></div>'; return `<div class="card tight"><b>試算表備份</b><div class="${bkBad() ? 'ng' : ''}">${b.ok ? `✔ ${sd(b.at.slice(0, 10))} 完整（${b.n} 個分頁）` : `⚠ ${sd(b.at.slice(0, 10))} 沒有完成${b.err ? '：' + esc(b.err) : ''}`}</div>${b.okAt && !b.ok ? `<div>上次完整：${sd(b.okAt.slice(0, 10))}</div>` : ''}<div class="muted">每週六台灣中午自動做，保留最近 4 份，在你的 Google 雲端硬碟，檔名「TradeLab 備份」</div></div>`; }
const bkHome = () => bkBad() ? `<div class="card warn"><b>⚠ 試算表備份沒有完成</b><div>${bkOf().okAt ? `上次完整：${sd(bkOf().okAt.slice(0, 10))}` : '還沒有完整的備份'}。請截圖給 Claude</div></div>` : '';
// 券商條件單要怎麼填
function condRows(c) {
  const sh = c.dir === 'short'; return [['條件別', '停損利'], ['觸發', `成交價 ${sh ? '≥' : '≤'} ${c.stop}`], ['區間', c.mode === 'day' ? '只要今天' : '拉長，最多 90 天'], ['種類', sh && c.mode === 'over' ? '券' : c.acct === '融資' ? '資' : '現'], ['買賣', sh ? '買進' : '賣出'], ['張數', c.lots], ['價格', '市價']];
}
function checkCard() {
  const m = st.m, A = (m.checks || []).filter(c => !c.st && (c.mode === 'over' || c.date >= m.today)); if (!A.length) return '';
  return A.map(c => `<div class="card cond"><b>⚠ ${N[c.t]} ${DIRN[c.dir]} ${c.lots} 張：條件單掛好了嗎？</b><div class="muted">${sd(c.date)} 記下｜${MODEN[c.mode]}｜進場 ${c.entry}</div>
    ${beforeOpen(c.date) ? '<div class="szn">還沒開盤。成交後回來填成交價</div>' : c.date === flowNow().D ? '<button class="btn primary full" data-flow="cond">填成交價，看停損價 ›</button>' : `<table class="cmp">${condRows(c).map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join('')}</table><button class="btn primary full" data-ck="${c.id}|ok">✔ 已成交，也掛好了</button>`}<button class="btn full" data-ck="${c.id}|none">這筆沒下單</button></div>`).join('');
}
// ---------- v1.7.0 知識庫 ----------
// v1.9.11 知識庫用「對帳單＋之後的成交」，和紀律頁、歷史區同一套數字
function kbH() { const h = st.m.hist; if (!h || !h.after || !h.after.list.length) return h; const v = h.view, to = v.daily[v.daily.length - 1].d, S = z => ({ n: z.n, rate: z.n ? (z.n - z.bad) / z.n : 0, total: z.p }), big = v.daily.filter(x => x.p <= -50000).sort((a, b) => a.p - b.p); return { ...h, to, span: `${h.from}～${to}，對帳單加 App 成交`, span0: `對帳單 ${h.from}～${h.to}`, base: h.groups, groups: v.groups, byCat: v.byCat, byDir: v.split(() => true, true, g => g.dir || '?'), afterWin: S(afterAll(v.groups)), afterLoss: S(afterAll(v.groups, -1)), big, bigSum: big.reduce((a, x) => a + x.p, 0), bigDays: h.tdays + new Set(h.after.list.map(g => g.d)).size }; }
const allCards = () => { const m = st.m; return TLK.live(kbH(), m.loss.ready ? TLX.summary(m.loss.rows(barsOf)).forced : null).concat(m.kb, TLK.sigCards(m.sig.th.sox ? m.sig : { ...m.sig, sox: null }, { dome: TLP.total(m.sig.pat, 'dome'), bowl: TLP.total(m.sig.pat, 'bowl') }, m.last, N)); };
function kbPop(c) {
  const m = st.m, h = m.hist, on = [c.dir, c.mode].concat(c.tape.map(x => 'tape:' + x)); if (c.mode === 'over' && c.dir === 'long' && c.acct === '融資') on.push('margin'); if (c.touched === 'y') on.push('touchup'); if (c.dir === 'long' && c.tdn === 'y') on.push('touchdn'); if (m.limitLast[c.t] === 'up') on.push('limitlast'); if (m.weakest && m.weakest.t === c.t) on.push('weakest'); const sg = m.sig, pt = sg.patDay && sg.pat[c.t]; if (pt && pt.dome >= 2) on.push('dome2'); if (pt && pt.bowl >= 2) on.push('bowl2'); if (sg.soxLv === -3 && c.t !== '0053') on.push('soxdn');
  if (h) { let v = h.dayT(m.last + '|' + c.t); if (v == null) v = m.loss.all.fills.filter(f => f.date === m.last && f.t === c.t && !f.blocked).reduce((a, f) => a + (f.realized || 0), 0); if (v > 0) on.push('afterwin'); }
  return TLK.pick(allCards(), { t: c.t, on }, 2).map(x => `<div class="kpop ${x.cat}"><small>${TLK.CATS[x.cat]}</small><b>${icoTxt(esc(x.title))}${x.prob ? `：${esc(x.prob)}` : ''}</b>${x.todo ? `<div>→ ${esc(x.todo)}</div>` : ''}</div>`).join('');
}
function kbCard(x) {
  const row = (k, v) => v ? `<div class="kr"><span>${k}</span><div>${esc(v)}</div></div>` : '', g = TLK.TRIG.find(z => z[0] === x.trig), edit = !x.live && !x.th;
  return `<details class="kcard ${x.cat}" data-kno="${x.no}" data-kcat="${x.cat}" data-kt="${x.t}" data-ktext="${esc([x.no, x.title, x.prob, x.basis, x.limits, x.todo, x.t && N[x.t]].join(' ').toLowerCase())}"><summary><div><b>${kd(x.at) ? `<small class="kdt">${kd(x.at)}</small> ` : ''}<small class="kno">${x.no}</small> ${icoTxt(esc(x.title))}</b>${x.prob ? `<span class="kprob">${esc(x.prob)}</span>` : ''}</div></summary>
    ${row('依據', x.basis)}${row('限制', x.limits)}${row('怎麼做', x.todo)}${row('股票', x.t ? N[x.t] || (x.t === '6173' ? '信昌電' : x.t) : '')}${row('狀態', x.status === '算過' ? '算過，還沒有第二方核對' : x.status)}${row('跳出', x.trig ? (g ? g[1] : '符合條件時') : '')}
    <div class="muted">${x.live ? (x.auto === 'px' ? '自動計算，每天收盤後更新' : '自動計算，匯入新對帳單就會更新') : x.th ? '歷史區寫的想法，要改請到歷史區' : `${esc(x.src)}｜${esc(x.at.slice(0, 10))}`}</div>${edit ? `<div><button class="btn small" data-kedit="${x.id}">修改</button> <button class="btn small" data-kdel="${x.id}">刪除</button></div>` : ''}</details>`;
}
function kbList() {
  const th = (st.data.user.thoughts || []).map(x => ({ id: 'th' + x.id, th: true, at: x.id.slice(0, 10), cat: 'note', title: x.text, prob: '', basis: `${x.id.slice(0, 10)} ${N[x.id.slice(11)] || x.id.slice(11)} 的交易`, limits: '', todo: '', t: x.id.slice(11), trig: '' }));
  return TLK.number(allCards().concat(th));
}
function kb() {
  const m = st.m, back = '<button class="btn full" data-go="home">回首頁</button>'; if (!m.kbReady) return `<div class="card warn"><b>知識庫</b><div>後端更新到 v1.7.0 並執行一次 setup 後出現</div></div>` + back;
  const A = kbList(), K = st.kbf || (st.kbf = { cat: '', t: '', q: '' }), n = k => A.filter(x => x.cat === k).length;
  return `<div class="card"><div class="big">知識庫</div><div class="muted">共 ${A.length} 張。機率不是保證，要看次數和限制</div>
    <input id="kq" type="search" placeholder="搜尋，例如：漲停" value="${esc(K.q)}"><div class="chips">${[['', '全部']].concat(Object.entries(TLK.CATS)).map(([k, l]) => `<button class="chip ${K.cat === k ? 'sel' : ''}" data-kc="${k}">${l}${k ? ' ' + n(k) : ''}</button>`).join('')}</div>
    <div class="chips">${[['', '不分股票']].concat(DL.STOCKS.map(t => [t, N[t]])).map(([k, l]) => `<button class="chip ${K.t === k ? 'sel' : ''}" data-ks="${k}">${l}</button>`).join('')}</div>
    <button class="btn primary full" id="kAdd">＋ 寫一則心得</button><button class="btn full" id="kPaste">匯入卡片</button><button class="btn full" id="kCopy">複製給 AI（目前篩選的卡片）</button></div>${(() => { const R = TLK.repeats(m.kb); return R.length ? `<div class="card warn"><b>⚠ 有 ${R.reduce((a, x) => a + x.length - 1, 0)} 張重複</b>${R.map(a => `<div>${esc(a[0].title)}</div>`).join('')}<button class="btn full" data-kdup>只留最新的</button></div>` : ''; })()}
    ${Object.keys(TLK.CATS).map(k => { const L = A.filter(x => x.cat === k); return L.length ? `<div class="card tight" data-kgrp><div class="kh ${k}">${TLK.CATS[k]}</div>${L.map(kbCard).join('')}</div>` : ''; }).join('')}<div id="kNone" class="card" hidden>沒有符合的卡片</div>${back}`;
}
function kbForm(x) {
  const c = x || { cat: 'note', title: '', prob: '', basis: '', limits: '', todo: '', t: '', trig: '' }, opt = (A, v) => A.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join(''), T = TLK.TRIG.some(z => z[0] === c.trig) ? TLK.TRIG : TLK.TRIG.concat([[c.trig, '符合條件時']]);
  modal(`<div class="big">${x ? '修改卡片' : '寫一則心得'}</div><label>結論（一句話）</label><input id="kf_title" maxlength="120" value="${esc(c.title)}" placeholder="例如：忙的時候下單，常常忘記出場"><label>怎麼做</label><input id="kf_todo" maxlength="200" value="${esc(c.todo)}">
    <label>什麼時候跳出來</label><select id="kf_trig">${opt(T, c.trig)}</select><label>股票</label><select id="kf_t">${opt([['', '不分股票']].concat(DL.TICKERS.map(t => [t, N[t]])), c.t)}</select>
    <details class="fold" ${x ? 'open' : ''}><summary><b>更多欄位</b></summary><label>類別</label><select id="kf_cat">${opt(Object.entries(TLK.CATS), c.cat)}</select><label>機率或數字</label><input id="kf_prob" maxlength="60" value="${esc(c.prob)}"><label>依據（期間、次數）</label><input id="kf_basis" maxlength="300" value="${esc(c.basis)}"><label>限制</label><input id="kf_limits" maxlength="300" value="${esc(c.limits)}"><label>驗證狀態</label><select id="kf_status">${opt(TLK.STATUS, c.status || '')}</select></details>
    <button class="btn primary full" id="kSave">存</button><button class="btn full" data-close>取消</button>`);
  $('#kSave').onclick = () => { const o = { id: x ? x.id : '', src: x ? x.src : '自己寫的' }; ['title', 'todo', 'trig', 't', 'cat', 'prob', 'basis', 'limits', 'status'].forEach(k => o[k] = $('#kf_' + k).value.trim()); if (!o.title) return toast('請寫結論'); const du = !x && TLK.match([o], st.m.kb)[0]; if (du && du.kind === 'same') return toast('已經有這張卡片（' + kd(du.old.at) + '），請改那一張'); kbSend([o], '已存進知識庫'); };
}
async function kbSend(cards, msg) { const r = await api({ method: 'POST', body: { action: 'kb', cards } }).catch(e => ({ ok: false, error: e.message })); if (!r.ok) return toast('沒有存成功：' + r.error); closeModal(); toast(msg); load(false); }
function bindKb() {
  if (st.page !== 'kb' || !$('#kq')) return; const K = st.kbf, f = () => { const q = K.q.trim().toLowerCase(); let n = 0; document.querySelectorAll('.kcard').forEach(e => { const ok = (!K.cat || e.dataset.kcat === K.cat) && (!K.t || !e.dataset.kt || e.dataset.kt === K.t) && (!q || e.dataset.ktext.includes(q)); e.hidden = !ok; if (ok) n++; }); document.querySelectorAll('[data-kgrp]').forEach(g => { g.hidden = !g.querySelector('.kcard:not([hidden])'); }); $('#kNone').hidden = n > 0; }; f();
  $('#kq').oninput = e => { K.q = e.target.value; f(); }; const chip = (a, k) => document.querySelectorAll(`[data-${a}]`).forEach(b => b.onclick = () => { K[k] = b.dataset[a]; document.querySelectorAll(`[data-${a}]`).forEach(z => z.classList.toggle('sel', z === b)); f(); }); chip('kc', 'cat'); chip('ks', 't');
  $('#kAdd').onclick = () => kbForm(); document.querySelectorAll('[data-kedit]').forEach(b => b.onclick = () => kbForm(st.m.kb.find(x => x.id === b.dataset.kedit)));
  document.querySelectorAll('[data-kdel]').forEach(b => b.onclick = async () => { const x = st.m.kb.find(z => z.id === b.dataset.kdel); if (await confirmBox(`<div class="big">刪除這張卡片？</div><p>${esc(x.title)}</p>`)) kbSend([{ id: x.id, cat: x.cat, del: true }], '已刪除'); });
  $('#kCopy').onclick = () => { const on = new Set([...document.querySelectorAll('.kcard:not([hidden])')].map(e => e.dataset.kno)); copy('以下是我的 TradeLab 交易知識庫，請引用編號；機率不是保證，不要給我買賣建議。\n\n' + TLK.text(kbList().filter(x => on.has(x.no)), { ...N, 6173: '信昌電' })); };
  $('#kPaste').onclick = kbImport; document.querySelectorAll('[data-kdup]').forEach(b => b.onclick = async () => { const R = TLK.repeats(st.m.kb), L = R.flatMap(a => a.slice(1)); if (await confirmBox(`<div class="big">刪除 ${L.length} 張舊的？</div>${R.map(a => `<p>${esc(a[0].title)}<br><span class="muted">留 ${kd(a[0].at)}，刪 ${a.slice(1).map(x => kd(x.at)).join('、')}</span></p>`).join('')}`)) kbSend(L.map(x => ({ id: x.id, cat: x.cat, del: true })), '已刪除重複的卡片'); });
}
function kbImport() {
  modal(`<div class="big">匯入卡片</div><div class="muted">每行一欄，卡片之間空一行</div><button class="btn full" id="kClip">從剪貼簿貼上</button><label class="btn full" style="text-align:center">選 .txt 檔<input id="kFile" type="file" accept=".txt,.md,text/plain" hidden></label><textarea id="kTxt" rows="7" placeholder="類別：市場統計&#10;結論：漲停打開後，多半會再鎖住&#10;機率：73%&#10;依據：248 次&#10;限制：不代表每次&#10;怎麼做：當天不放空&#10;跳出：放空"></textarea><div id="kPrev"></div><button class="btn primary full" id="kImp">匯入</button><button class="btn full" data-close>取消</button>`);
  let M = [], bad = 0; const LB = { update: '更新舊卡', new: '另外新增', skip: '略過' }, WHY = { same: '已經有這張', like: '有一張很像', twice: '這次貼了兩次' };
  const show = () => { const n = M.filter(x => x.act !== 'skip').length; $('#kPrev').innerHTML = M.map((x, i) => `<div class="kpop ${x.c.cat}"><small>${TLK.CATS[x.c.cat]}</small><b>${esc(x.c.title)}${x.c.prob ? '：' + esc(x.c.prob) : ''}</b>${x.kind ? `<div class="ng">⚠ ${WHY[x.kind]}${x.old ? `（${kd(x.old.at)}）${x.kind === 'like' ? '：' + esc(x.old.title) : ''}` : ''}</div><div class="chips">${(x.old ? ['update', 'new', 'skip'] : ['new', 'skip']).map(a => `<button class="chip ${x.act === a ? 'sel' : ''}" data-ka="${i}|${a}">${LB[a]}</button>`).join('')}</div>` : ''}</div>`).join('') + (bad ? `<div class="ng">${bad} 段沒有「結論：」，不會存</div>` : ''); $('#kImp').textContent = n ? `匯入 ${n} 張` : '匯入';
    document.querySelectorAll('[data-ka]').forEach(b => b.onclick = () => { const [i, a] = b.dataset.ka.split('|'); M[+i].act = a; show(); }); };
  const go2 = () => { const r = TLK.parse($('#kTxt').value); M = TLK.match(r.cards, st.m.kb); bad = r.bad.length; show(); }; $('#kTxt').oninput = go2;
  $('#kClip').onclick = async () => { try { const t = await navigator.clipboard.readText(); if (!t.trim()) return toast('剪貼簿是空的'); $('#kTxt').value = t; go2(); } catch (e) { toast('手機不允許讀剪貼簿，請長按下面的框貼上'); } };
  $('#kFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 200000) return toast('檔案太大'); $('#kTxt').value = (await f.text()).replace(/^\uFEFF/, ''); go2(); };
  $('#kImp').onclick = () => { const L = M.filter(x => x.act !== 'skip'); if (!M.length) return toast('沒有看到「結論：」'); if (!L.length) return toast('全部略過，沒有要存的'); if (L.length > 50) return toast('一次最多 50 張'); kbSend(L.map(x => ({ ...(x.act === 'update' ? TLK.merge(x.c, x.old) : x.c), id: x.act === 'update' ? x.old.id : '', src: '匯入' })), `已匯入 ${L.length} 張${M.length > L.length ? `，略過 ${M.length - L.length} 張` : ''}`); };
}
// ---------- v1.9.0 開盤前燈號、型態、當沖比率、條件計畫 ----------
const kd = d => { d = String(d || '').slice(0, 10); return !/^\d{4}-/.test(d) ? '' : (d.slice(0, 4) === st.m.today.slice(0, 4) ? '' : d.slice(2, 4) + '/') + d.slice(5).replace('-', '/'); };
const LVC = { '-3': 'dn2', '-2': 'dn1', '-1': 'dn1', 0: 'fl', 1: 'up1', 2: 'up1', 3: 'up2' };
function lampCard(full) {
  const m = st.m, g = m.sig, l = g.lamp, T = TLP.thresholds(), q = v => +(v * 100).toFixed(1) + '%'; if (!g.ready) return full ? '<div class="card warn"><b>開盤前燈號</b><div>後端還沒更新：Apps Script 貼上 3 個檔 → 執行 setup → 部署「新版本」</div></div>' : '';
  const s = g.soxLv === -3 ? g.sox.dn : g.soxLv === 3 ? g.sox.up : null, dn = g.soxLv < 0;
  const R = g.rec, rows = ['dn', 'up', 'mix'].filter(k => R.by[k]).map(k => `<tr><td>${TLP.DIR[k]}</td><td>${R.by[k].n}</td><td>${R.by[k].od}</td><td>${R.by[k].cd}</td></tr>`).join('');
  return `<div class="card lamp"><div class="ch"><b>開盤前燈號　${sd(g.day)}</b><span class="muted">${g.at ? '更新 越 ' + tw2vn(g.at.slice(11, 16)) : ''}</span></div>
    ${l.any ? '' : '<div class="muted">越南 06:05 後有費半；07:45 台指期開盤後才會齊</div>'}
    ${l.L.map(x => `<div class="lp"><span>${x.n}</span><b class="${cls(x.v)}">${x.v == null ? '—' : pct(x.v, 2)}</b><i class="${x.lv == null ? 'fl' : LVC[x.lv]}">${x.lv == null ? '還沒有' : TLP.WORD[x.lv]}</i></div>`).join('')}
    ${TLP.mixed(l.L[0].v) ? '<div class="lpv mix">費半漲跌不到 1.5%：多空不明，不當沖</div>' : ''}${l.dir ? `<div class="lpv ${l.dir}">${TLP.DIR[l.dir]}${l.dir === 'mix' ? '：不能只看其中一項' : ''}</div>` : l.any ? `<div class="muted">還差：${l.miss.join('、')}</div>` : ''}
    ${s && s.n ? `<div class="limnote ${dn ? 'dn' : 'up'}"><b>過去一年費半${dn ? '大跌' : '大漲'} ${s.n} 次，隔天：</b><table class="cmp"><tr><th></th><th>${dn ? '開低' : '開高'}</th><th>${dn ? '收跌' : '收漲'}</th></tr>${TLP.STK.map(t => `<tr><td>${N[t]}</td><td>${P0(s.by[t].open)}</td><td>${P0(s.by[t].close)}</td></tr>`).join('')}</table></div>` : ''}
    <div class="muted">燈號只是參考；台灣 09:30（越南 08:30）前不下單</div>
    ${full ? `<details><summary>「大跌」怎麼定義？</summary><table class="cmp"><tr><th></th><th>費半、日本三檔</th><th>台指期開盤</th></tr><tr><td><b>大跌</b></td><td>−${q(T.sox.big)} 以下</td><td>−${q(T.txf.big)} 以下</td></tr><tr><td>跌</td><td>−${q(T.sox.mid)}～−${q(T.sox.big)}</td><td>−${q(T.txf.mid)}～−${q(T.txf.big)}</td></tr><tr><td>小跌</td><td>−0.3%～−${q(T.sox.mid)}</td><td>−0.3%～−${q(T.txf.mid)}</td></tr><tr><td>平</td><td>±0.3% 以內</td><td>±0.3% 以內</td></tr></table><div class="muted">漲用一樣的數字。日本三檔是平均。開盤沒跌，不代表當天安全：大盤收盤跌 3% 以上的日子，16% 開盤幾乎沒跌（2018 年起 44 天）。台指期的標準用大盤開盤推算，滿 60 天再檢查</div></details>
    <details><summary>燈號準不準（自動累積，目前 ${R.n} 天）</summary>${rows ? `<table class="cmp"><tr><th>燈號</th><th>天數</th><th>四檔平均開低</th><th>收跌</th></tr>${rows}</table>` : ''}<div class="muted">每一種滿 30 天再下結論</div></details>` : ''}
    <button class="btn full" data-lamp>更新燈號</button></div>`;
}
async function lampPull(quiet) {
  if (st.lampBusy) return; st.lampBusy = true; if (!quiet) toast('更新中，約 10–20 秒');
  try { const r = await api({ action: 'intl' }, 90000); if (!r.ok) throw new Error(r.error); st.data.intl = r.intl; if (r.pre) st.data.user.pre = r.pre; if (!quiet) toast('燈號已更新'); st.lampBusy = false; if (!st.form && ['home', 'market'].includes(st.page)) rebuild(); else st.m = TLM.build(st.data); } catch (e) { if (!quiet) toast('更新失敗：' + e.message); }
  st.lampBusy = false;
}
// 打開 App 時，台指期已開盤但燈號還沒齊 → 自動抓一次（每 5 分鐘最多一次）
function lampAuto() { const m = st.m, g = m && m.sig; if (!g || !g.ready || st.data.offline || g.day !== m.today || m.hm < '08:46' || m.hm > '10:00' || !g.lamp.miss.length || Date.now() - (st.lampAt || 0) < 3e5) return; st.lampAt = Date.now(); lampPull(true); }
// v1.9.4 型態改用小圖示：綠色拱形＝衝高後跌回，紅色碗形＝殺低後拉回；倒碗／正碗多一條橫線
const ico = (k, n, base) => `<span class="pico ${k}" role="img" aria-label="${k === 'dome' ? '衝高後跌回' : '殺低後拉回'}${n > 1 ? ` ${n} 天` : ''}">${`<svg viewBox="0 0 30 ${base ? 25 : 20}" aria-hidden="true"><path d="${k === 'dome' ? 'M3 17C6 1 21 0 27 18' : 'M3 3C6 19 21 20 27 2'}"/>${base ? '<path class="bl" d="M2 23H28"/>' : ''}</svg>`.repeat(Math.min(n || 1, 5))}</span>`;
const icoTxt = h => h.replace(/倒 ?U/g, ico('dome')).replace(/碗狀/g, ico('bowl'));   // 只換已經過 esc 的文字
const patLine = (t, k) => { const z = st.m.sig.pat[t].all[k]; return `過去 ${z.n} 次，第三天${k === 'dome' ? '開盤後往下' : '開高'} ${z.hit} 次（${P0(z.rate)}，平常 ${P0(z.base)}）`; };
// v1.9.15 連兩天 U 搭配大盤：三檔合計。今天的大盤用台指期 08:45 開盤（越南 07:45 就有）
const uLine = u => `收漲機率：大盤開高 ${P0(u.up.cc)}、開低 ${P0(u.dn.cc)}。放空有 ${P0(u.all.stop)} 碰到 3% 停損`;
function uBox() {
  const g = st.m.sig, u = g.u; if (!u || !u.all.n) return ''; const now = g.day === st.m.today && g.lamp.L[1].v != null ? TLP.mkOf(g.lamp.L[1].v) : '', r = (k, l) => `<tr class="${now === k ? 'now' : ''}"><td>${l}</td><td>${u[k].n}</td><td><b>${P0(u[k].cc)}</b></td><td>${P0(u[k].oc)}</td><td>${P0(u[k].stop)}</td></tr>`;
  return `<b>連兩天 ${ico('bowl')} 的第三天，搭配大盤</b><table class="cmp ub"><tr><th>大盤</th><th>次數</th><th>收漲</th><th>開盤後<br>再漲</th><th>放空<br>碰停損</th></tr>${r('all', '全部')}${r('up', '開高')}${r('mid', '開平')}${r('dn', '開低')}</table>${now ? `<div class="szn">今天台指期開盤 ${pct(g.lamp.L[1].v, 2)}，看「${{ up: '開高', mid: '開平', dn: '開低' }[now]}」那一列</div>` : ''}<div class="muted">四檔合計，2015/6 起（信昌電有資料的日子）。收漲＝比前一天收盤高。大盤用 0053 開盤，差 0.3% 以上才算開高、開低。放空＝開盤價放空，當天碰到 3% 停損${u.ctl == null ? '' : `；波動差不多的日子是 ${P0(u.ctl)}`}。次數少，只當參考</div>`;
}
function patAlert() {
  const g = st.m.sig; if (!g.patDay) return ''; const A = TLP.STK.flatMap(t => ['dome', 'bowl'].filter(k => g.pat[t] && g.pat[t][k] >= 2).map(k => [t, k])); if (!A.length) return '';
  return `<div class="card tight"><b>型態提醒　${sd(g.day)}</b>${A.map(([t, k]) => `<div class="limnote ${k === 'dome' ? 'dn' : 'up'}"><b>${N[t]}　連 ${g.pat[t][k]} 天 ${ico(k, g.pat[t][k])}</b><br>${k === 'bowl' && g.u && g.u.all.n ? uLine(g.u) : g.pat[t].all[k].n ? patLine(t, k) : '過去沒有同樣的例子'}${g.pat[t].all[k].n && g.pat[t].all[k].n < 30 ? '，次數少，只當參考' : ''}</div>`).join('')}</div>`;
}
// 比平常多幾個百分點；負的、或次數不到 10 次的用灰色
const more = a => { if (!a.n || a.rate == null || a.base == null) return '—'; const v = Math.round(a.rate * 100) - Math.round(a.base * 100); return `<b class="${v > 0 && a.n >= 10 ? '' : 'gy'}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}</b>`; };
// v1.9.12 每一天的走勢小圖：試算表每天收盤後存的 5 分 K；標出自己的買賣點
const DCT = DL.TICKERS, dcSt = () => st.dc || (st.dc = { t: (st.m.dAct.fills.slice(-1)[0] || { t: '2492' }).t, n: 10 });
const dcDays = () => { const c = dcSt(); return st.m.M.cal.filter(d => d <= st.m.today).slice(-c.n).reverse(); };
const dcTrades = (t, d) => { const S = {}, A = []; st.m.dAct.fills.filter(f => f.t === t && f.date === d && !f.blocked).forEach(f => A.push([String(f.time).slice(0, 5), +f.price, /買/.test(f.kind), +f.shares])); (st.data.user.past || []).filter(x => x.t === t && x.date === d).forEach(x => { (x.entries || []).forEach(e => A.push([e[0], e[1], false, e[2]])); (x.exits || []).forEach(e => A.push([e[0], e[1], true, e[2]])); }); return A.filter(a => a[1] > 0).sort((a, b) => String(a[0]) < String(b[0]) ? -1 : 1).filter(a => { const k = a.slice(0, 3).join(); return S[k] ? false : S[k] = 1; }); };
const dcTraded = (t, d) => !!(st.m.hist && st.m.hist.view.groups.some(g => g.t === t && (g.d === d || (g.lots || []).some(l => l.d === d))));
const dcShape = (t, d) => { const p = k => st.m.actx.px(t, d, k), s = t === '0053' ? null : TLP.shape(p('o'), p('h'), p('l'), p('c')); return s ? s.k : ''; };
// v1.9.23 漲跌停線：當天最高（最低）離漲停（跌停）3% 以內才畫；其他天卡片寫距離
const DCL = 0.03;
function dcLim(t, d, B) { const r = st.m.refOf(t, d); if (!r || !B || !B.length) return null; const lu = TLA.limUp(r), ld = TLA.limDn(r), h = Math.max(...B.map(b => b[2])), l = Math.min(...B.map(b => b[3])), c = B[B.length - 1][4]; return { lu, ld, nu: lu / h - 1 <= DCL, nd: l / ld - 1 <= DCL, gu: lu / c - 1, gd: 1 - ld / c }; }
function dcSvg(t, d, big) {
  const B = barsOf(t, d).bars, W = 340, H = big ? 220 : 150, x0 = big ? 44 : 6, x1 = 334, y0 = 14, y1 = big ? 184 : 138, o = B[0][1], c = B[B.length - 1][4], T = dcTrades(t, d).filter(a => a[0] && TLX.mins(a[0]) != null), r = st.m.refOf(t, d), L = dcLim(t, d, B), LL = L ? [L.nu && [L.lu, '漲停', '#d02525'], L.nd && [L.ld, '跌停', '#0a7f32']].filter(Boolean) : [];
  const V = B.flatMap(b => [b[2], b[3]]).concat(T.map(a => a[1]), big && r ? [r] : [], LL.map(a => a[0])), hi = Math.max(...V), lo = Math.min(...V), X = m => x0 + (x1 - x0) * Math.max(0, Math.min(270, m)) / 270, Y = v => y0 + (hi - v) / (hi - lo || 1) * (y1 - y0), P = [[0, o]].concat(B.map(b => [TLX.mins(b[0]) + 2.5, b[4]])), tx = (x, y, s, a) => `<text x="${x}" y="${y.toFixed(1)}" font-size="13" text-anchor="${a}" fill="#444">${s}</text>`, z = big ? 8 : 13;
  return `<svg viewBox="0 0 ${W} ${H}" class="dcs" role="img" aria-label="${N[t]} ${sd(d)} 走勢，開 ${o}，收 ${c}">${big ? [hi, lo].map(v => `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e1e5ec"/>` + tx(x0 - 4, Y(v) + 4, +v.toFixed(2), 'end')).join('') + [[0, '09:00', 'start'], [60, '10', 'middle'], [120, '11', 'middle'], [180, '12', 'middle'], [270, '13:30', 'end']].map(a => tx(X(a[0]), H - 12, a[1], a[2])).join('') : ''}<line x1="${x0}" x2="${x1}" y1="${Y(o).toFixed(1)}" y2="${Y(o).toFixed(1)}" stroke="#666" stroke-width="${big ? 1.2 : 2}" stroke-dasharray="7 6"/>${LL.map(a => `<line x1="${x0}" x2="${x1}" y1="${Y(a[0]).toFixed(1)}" y2="${Y(a[0]).toFixed(1)}" stroke="${a[2]}" stroke-width="${big ? 1.5 : 2.5}"/><text x="${x1}" y="${(a[1] === '漲停' ? Y(a[0]) + (big ? 16 : 26) : Y(a[0]) - 6).toFixed(1)}" font-size="${big ? 14 : 24}" font-weight="700" text-anchor="end" fill="${a[2]}" stroke="#fff" stroke-width="${big ? 3 : 5}" paint-order="stroke">${a[1]} ${+a[0].toFixed(2)}</text>`).join('')}<polyline points="${P.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${c > o ? '#d02525' : c < o ? '#0a7f32' : '#555'}" stroke-width="${big ? 2 : 4}" stroke-linejoin="round"/>${T.map(a => { const x = X(TLX.mins(a[0])), y = Y(a[1]), s = a[2] ? -1 : 1; return `<path d="M${x.toFixed(1)} ${(y + s * z).toFixed(1)}L${(x - z).toFixed(1)} ${(y - s * z * 0.7).toFixed(1)}H${(x + z).toFixed(1)}Z" fill="${a[2] ? '#1f5fbf' : '#e08a00'}" stroke="#fff" stroke-width="2"/>`; }).join('')}</svg>`;
}
const dcKey = '<div class="mkl"><span><i class="db"></i>你買</span><span><i class="ds"></i>你賣</span><span>虛線＝開盤價</span></div>';
function dcBox() {
  const c = dcSt(), D = dcDays(), has = d => { const b = barsOf(c.t, d); return b && b.bars && b.bars.length > 2; }, wk = d => '日一二三四五六'[wkOf(d)], S = D.map(d => dcShape(c.t, d)), last = D.slice(-10);
  const one = (d, i) => { const k = S[i], two = k && (S[i - 1] === k || S[i + 1] === k), B = has(d) ? barsOf(c.t, d).bars : null, p = st.m.actx.px(c.t, d, 'c'), r = st.m.refOf(c.t, d), g = p && r ? p / r - 1 : null, no = !dcTrades(c.t, d).length && dcTraded(c.t, d), L = B ? dcLim(c.t, d, B) : null, far = L && !L.nu && !L.nd ? `<span class="dcd"><span>距漲停 ${(L.gu * 100).toFixed(1)}%</span><span>跌停 ${(L.gd * 100).toFixed(1)}%</span></span>` : '';
    return `<button class="dcc ${two ? 'two' : ''}" data-dc="${d}" ${B ? '' : 'disabled'}><span class="dch"><b>${sd(d)}（${wk(d)}）</b>${k ? ico(k) : ''}</span>${B ? dcSvg(c.t, d) : `<span class="dcn">${st.dcBusy ? '讀取中…' : st.dcErr ? '沒讀到' : '沒有資料'}</span>`}<span class="dcf">收 ${p == null ? '—' : +p.toFixed(2)}　<b class="${cls(g)}">${pct(g)}</b></span>${far}${no ? '<span class="dct">有交易，沒有時間</span>' : ''}</button>`; };
  return `<div class="dcw"><b>每一天的走勢</b><div>${DCT.map(t => `<button class="btn small ${c.t === t ? 'sel' : ''}" data-dct="${t}">${N[t]}</button>`).join('')}</div>${dcKey}<div class="dcg">${D.map(one).join('')}</div>${st.dcErr ? '<button class="btn full" id="dcRe">再讀一次</button>' : st.dcBusy || last.some(has) ? `<button class="btn full" id="dcMore" ${st.dcBusy ? 'disabled' : ''}>更早 10 天</button>` : '<div class="muted">更早的沒有存</div>'}<div class="muted">線：紅＝收盤比開盤高，綠＝比開盤低。粗框＝連兩天同一種形狀。紅／綠實線＝漲停／跌停價，當天離它 3% 以內才畫；其他天寫收盤離漲停、跌停多遠。點一下放大。看圖是為了檢討，不是下單理由</div></div>`;
}
function dcBig(d) {
  const t = dcSt().t, B = barsOf(t, d).bars, T = dcTrades(t, d), h = B.reduce((a, b) => b[2] > a[2] ? b : a), l = B.reduce((a, b) => b[3] < a[3] ? b : a), f = v => +(+v).toFixed(2), r = st.m.refOf(t, d);
  modal(`<div class="big">${N[t]}　${sd(d)}</div>${dcSvg(t, d, 1)}${dcKey}<div>開 ${f(B[0][1])}｜高 ${f(h[2])}（${h[0]}）｜低 ${f(l[3])}（${l[0]}）｜收 ${f(B[B.length - 1][4])}${r ? `｜昨收 ${f(r)}` : ''}</div>${T.length ? `<table class="cmp"><tr><th>時間</th><th></th><th>價格</th><th>張數</th></tr>${T.map(a => `<tr><td>${esc(a[0] || '—')}</td><td>${a[2] ? '買' : '賣'}</td><td>${f(a[1])}</td><td>${lotsTxt(a[3])}</td></tr>`).join('')}</table>` : `<div class="muted">${dcTraded(t, d) ? '這天有交易，但對帳單沒有成交時間' : '這天你沒有交易'}</div>`}<button class="btn full" data-close>關閉</button>`);
}
async function dcLoad() {
  if (st.page !== 'market' || !(st.fOpen && st.fOpen.mp) || st.dcBusy || st.dcErr || st.data.offline) return; const t = dcSt().t, K = dcDays().map(d => t + '|' + d).filter(k => !(st.bars && st.bars[k]) && !(st.barsAsked && st.barsAsked[k])); if (!K.length) return;
  st.dcBusy = true; const e = $('.dcg'); if (e) e.querySelectorAll('.dcn').forEach(x => { x.textContent = '讀取中…'; }); await ensureBars(K); st.dcBusy = false; st.dcErr = K.some(k => !(st.barsAsked || {})[k]); if (st.page === 'market') render();
}
function bindDc() {
  document.querySelectorAll('[data-dct]').forEach(b => b.onclick = () => { st.dc = { t: b.dataset.dct, n: 10 }; st.dcErr = false; render(); });
  document.querySelectorAll('[data-dc]').forEach(b => b.onclick = () => dcBig(b.dataset.dc));
  const o = $('#dcMore'), r = $('#dcRe'); if (o) o.onclick = () => { dcSt().n += 10; render(); }; if (r) r.onclick = () => { st.dcErr = false; render(); }; dcLoad();
}
function patCard() {
  const g = st.m.sig, one = t => { const x = g.pat[t].last; return !x || !x.s ? '缺資料' : x.s.k ? (g.pat[t][x.s.k] > 1 ? `連 ${g.pat[t][x.s.k]} 天 ` : '') + ico(x.s.k, g.pat[t][x.s.k]) : '都不是'; }, tb = (k, h) => `<table class="cmp"><tr><th>連兩天 ${ico(k)}</th><th>次數</th><th>${h}</th><th>平常<br>每一天</th><th>多幾 %</th><th>今年</th></tr>${TLP.STK.filter(t => g.pat[t]).map(t => { const a = g.pat[t].all[k], y = g.pat[t].year[k]; return `<tr><td>${N[t]}</td><td>${a.n}</td><td><b>${a.n ? P0(a.rate) : '—'}</b></td><td>${P0(a.base)}</td><td>${more(a)}</td><td>${y.n ? y.hit + '／' + y.n : '—'}</td></tr>`; }).join('')}</table>`;
  if (!TLP.STK.some(t => g.pat[t])) return ''; return `<div class="card tight"><div class="ch"><b>一天的走勢形狀</b><span class="muted">收盤 ${sd(st.m.last)}</span></div>${TLP.STK.filter(t => g.pat[t]).map(t => `<div class="lp"><span>${N[t]}</span><b>${one(t)}</b></div>`).join('')}
    ${dcBox()}${uBox()}${tb('dome', '第三天<br>開盤後跌')}<details><summary>連兩天 ${ico('bowl')}，四檔分開看</summary>${tb('bowl', '第三天<br>開高')}</details><div class="muted">「平常每一天」＝不看形狀，全部日子算進去的機率。「多幾 %」夠大才有用；灰色＝沒比較好，或不到 10 次</div><details><summary>怎麼認定？</summary><div class="muted">用日線看。${ico('dome')} 衝高後跌回：上影 2% 以上，收在當天最低 40%。${ico('bowl')} 殺低後拉回：下影 2% 以上，收在當天上半部。2015/6 起，每天收盤後自動更新。次數少，只當參考</div></details>${cupBox()}</div>`;
}
// v1.9.1 倒碗／正碗：持續觀察，自動累計；重點看守停損、扣費用後有沒有賺
function cupBox() {
  const c = st.m.sig.cups, S = [['A', `${ico('dome', 1, 1)} 倒碗`, '跌'], ['B', `${ico('bowl', 1, 1)} 正碗`, '漲']], w = TLP.STK.filter(t => c.now[t] && c.now[t].n >= 2).map(t => `${N[t]}　連 ${c.now[t].n} 天 ${ico(c.now[t].k === 'A' ? 'dome' : 'bowl', c.now[t].n, 1)}`);
  return `<div class="cup"><b>持續觀察：連兩天 ${ico('dome', 1, 1)} ${ico('bowl', 1, 1)}</b>${w.length ? `<div class="ng">現在：${w.join('、')}</div>` : ''}<table class="cmp"><tr><th></th><th>次數</th><th>第三天</th><th>平常<br>每一天</th><th>碰停損</th><th>守紀律平均</th></tr>${S.map(([k, n, d]) => { const z = c[k]; return `<tr><td>${n}</td><td>${z.n}／60</td><td><b>${d} ${P0(z.rate)}</b></td><td>${P0(z.base)}</td><td>${z.stop}</td><td class="${cls(z.net)}">${pct(z.net, 2)}</td></tr>`; }).join('')}</table><div class="muted">守紀律平均＝碰到 3% 就停損，再扣當沖費用。滿 60 次再檢討，之前不當下單理由</div><details><summary>有橫線的怎麼認定？</summary><div class="muted">開在昨收 ±1% 內；${ico('dome', 1, 1)} 倒碗：盤中比開盤高 1% 以上，收在開盤價下。${ico('bowl', 1, 1)} 正碗：盤中比開盤低 1% 以上，收在開盤價上。第三天看開盤到收盤。日 K 近似，2015/6 起</div></details></div>`;
}
function dtCard() {
  const g = st.m.sig, L = TLP.STK.filter(t => g.dt[t]); if (!g.ready) return ''; if (!L.length) return '<div class="card tight"><b>當沖比率</b><div class="muted">後端每天自動抓，第一次更新後出現</div></div>';
  const E = L.filter(t => g.dt[t].n >= 30);
  return `<div class="card tight"><div class="ch"><b>當沖比率</b><span class="muted">當沖股數 ÷ 總成交</span></div><table class="cmp"><tr><th></th><th>最近</th><th>近 20 天平均</th><th>天數</th></tr>${L.map(t => { const x = g.dt[t]; return `<tr><td>${N[t]}</td><td>${P0(x.last.r)} <small>${sd(x.last.d)}</small></td><td><b>${P0(x.avg)}</b></td><td>${x.n}</td></tr>`; }).join('')}</table>
    ${E.length ? `<table class="cmp"><tr><th>隔天開盤同方向</th><th>當沖多的日子</th><th>當沖少的日子</th></tr>${E.map(t => `<tr><td>${N[t]}</td><td>${P0(g.dt[t].hi.same)}</td><td>${P0(g.dt[t].lo.same)}</td></tr>`).join('')}</table>` : '<div class="muted">滿 30 天後，會比較「當沖多的日子，隔天是不是比較不會延續」</div>'}</div>`;
}
function condCard() {
  const m = st.m, g = m.sig, c = g.cond; if (!g.condReady) return ''; const early = m.X === g.day; if (!c) return early && !m.planX ? `<button class="btn full" data-cond="new">寫 ${sd(g.day)} 的條件計畫 ›</button>` : '';
  const S = c.j.st, live = early && !m.planX;
  return `<div class="card tight cdp ${S}"><div class="ch"><b>條件計畫　${sd(c.date)}</b><span class="muted">${sd(c.at.slice(0, 10))} 越 ${tw2vn(c.at.slice(11, 16))} 寫的</span></div><div class="big">${N[c.t]} ${DIRN[c.dir]} ${c.lots} 張（${MODEN[c.mode]}）</div>
    ${c.j.R.map(x => `<div class="cdr"><i class="${x.v == null ? '' : x.v ? 'ok' : 'ng'}">${x.v == null ? '…' : x.v ? '✔' : '✘'}</i>${x.n}</div>`).join('')}${c.note ? `<div class="muted">${esc(c.note)}</div>` : ''}
    <div class="lpv ${S === 'no' ? 'mix' : ''}">${S === 'yes' ? '條件都成立' : S === 'no' ? '條件不成立：照你自己寫的，這筆不做' : '等早上的燈號'}</div>
    ${live ? `${S === 'yes' ? '<button class="btn primary full" data-cond="use">帶入 ① 計畫 ›</button>' : S === 'no' ? '<button class="btn primary full" data-cond="none">① 選「今天不交易」 ›</button>' : ''}<button class="btn full" data-cond="new">重寫條件</button>` : ''}</div>`;
}
function condForm() {
  const m = st.m, c = st.cd || (st.cd = { t: '', dir: '', mode: '', lots: 1, conds: [], note: '' }), b = (k, v, l, dis) => `<button class="btn ${c[k] === v ? 'sel' : ''}" data-q="${k}|${v}" ${dis ? 'disabled' : ''}>${l}</button>`;
  modal(`<div class="big">${sd(m.sig.day)} 的條件計畫</div><div class="muted">今晚先寫好。早上條件全部成立才做，少一項就不做</div>${wonOn(m.sig.day).length ? `<div class="vno">不做：${nmL(wonOn(m.sig.day))}<small>前一個交易日賺錢，不能用昨天的感覺操作今天</small></div>` : ''}<label>股票</label><div>${DL.TICKERS.map(t => b('t', t, N[t], t === '0053' && c.dir === 'short')).join('')}</div><label>買還是空</label><div>${b('dir', 'long', '買進')}${b('dir', 'short', '放空', c.t === '0053')}</div>
    <label>當沖還是留倉</label><div>${b('mode', 'day', '當沖')}${b('mode', 'over', '留倉')}</div><label>張數${c.dir === 'short' ? '（放空最多 1 張）' : ''}</label><input id="qLots" type="number" inputmode="numeric" min="1" value="${esc(c.lots)}" ${c.dir === 'short' ? 'disabled' : ''}>${c.t && c.dir ? zoneNote({ t: c.t, act: 'open', dir: c.dir, mode: c.mode, live: true }) : ''}
    <label>條件（可複選，要全部成立）</label><div class="chips">${TLP.COND.filter(x => c.t !== '0053' || !/2$/.test(x[0])).map(([k, l]) => `<button class="chip ${c.conds.includes(k) ? 'sel' : ''}" data-qc="${k}">${l}</button>`).join('')}</div><label>備註（選填）</label><input id="qNote" maxlength="120" value="${esc(c.note)}"><button class="btn primary full" id="qSave">存</button><button class="btn full" data-close>取消</button>`);
  const keep = () => { c.lots = c.dir === 'short' ? 1 : $('#qLots').value; c.note = $('#qNote').value; };
  document.querySelectorAll('[data-q]').forEach(x => x.onclick = () => { keep(); const [k, v] = x.dataset.q.split('|'); c[k] = v; if (c.dir === 'short') c.lots = 1; if (c.t === '0053') { if (c.dir === 'short') c.dir = ''; c.conds = c.conds.filter(z => !/2$/.test(z)); } condForm(); });
  document.querySelectorAll('[data-qc]').forEach(x => x.onclick = () => { keep(); const k = x.dataset.qc; c.conds = c.conds.includes(k) ? c.conds.filter(z => z !== k) : c.conds.filter(z => z !== TLP.OPP[k]).concat(k); condForm(); });
  $('#qSave').onclick = async () => { keep(); if (!c.t || !c.dir || !c.mode) return toast('請選股票、買或空、當沖或留倉'); if (wonOn(st.m.sig.day).includes(c.t)) return toast(`${N[c.t]}前一個交易日賺錢，這天不做`); if (!c.conds.length) return toast('至少選一個條件'); const e = $('#qSave'); e.disabled = true; const r = await api({ method: 'POST', body: { action: 'cond', t: c.t, dir: c.dir, mode: c.mode, lots: +c.lots, conds: c.conds, note: c.note } }).catch(x => ({ ok: false, error: x.message })); if (!r.ok) { e.disabled = false; return toast(r.error); } st.cd = null; closeModal(); toast(`已存，${sd(r.date)} 早上自動判斷`); load(false); };
}
function bindSig() {
  document.querySelectorAll('[data-lamp]').forEach(b => b.onclick = () => lampPull(false));
  document.querySelectorAll('[data-cond]').forEach(b => b.onclick = () => { const k = b.dataset.cond, c = st.m.sig.cond; if (k === 'new') { st.cd = c ? { t: c.t, dir: c.dir, mode: c.mode, lots: c.lots, conds: c.conds.slice(), note: c.note } : null; return condForm(); }
    st.form = { items: [k === 'use' ? { ...newItem(), t: c.t, act: 'open', dir: c.dir, mode: c.mode, maxLots: c.lots } : newItem()], none: k === 'none', reasons: [], conf: null, note: k === 'use' ? '條件計畫成立' : '條件計畫不成立', late: false, lateDate: st.m.today, modify: false }; go('decide'); setTimeout(() => { const e = $('#planBox'); if (e) window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10)); }, 60); });
}
const sigNow = () => { const m = st.m; return m.today === m.sig.day && m.hm >= '05:30'; };
// ---------- v1.8.0 今日流程 ----------
const FLOW = { plan: ['①', '寫計畫', '越 07:30–08:00', '停損會自動算好；不做就選「今天不交易」'], cond: ['②', '掛停損單', '成交後馬上', '成交後按這裡：填成交價，停損價就出來'], fill: ['③', '輸入成交', '收盤後', '讀截圖或自己填，對帳自動做'] };
// v1.9.6 收合區塊：預設關著，標題就看得出裡面有什麼
const fbox = (k, title, body, open) => !body ? '' : `<details class="fbox" data-fold="${k}" ${(st.fOpen && st.fOpen[k] != null ? st.fOpen[k] : open) ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
const flag = (k, v) => { try { if (v === undefined) return localStorage.getItem('tl_' + k) || ''; localStorage.setItem('tl_' + k, v); } catch (e) {} return (st.flags = st.flags || {}, v === undefined ? st.flags[k] || '' : st.flags[k] = v); };
// v1.9.12「掛好了」要開盤、成交之後才算：記下按的時間；早於第一筆進場的不算守住
const jget = (k, d) => { try { return JSON.parse(flag(k) || '') || d; } catch (e) { return d; } };
const condT = () => jget('condt', {}), condDay = () => Object.keys(condT()).sort().pop() || '';
const beforeOpen = d => { const n = TLM.nowTW(); return n.slice(0, 10) < d || (n.slice(0, 10) === d && n.slice(11, 16) < '09:00'); };
function condMark(d) { const o = condT(); o[d] = TLM.nowTW().slice(11, 16); flag('condt', JSON.stringify(Object.fromEntries(Object.entries(o).sort().slice(-60)))); }
// 12/28 開盤前就按掉的（舊版讓人太早按）→ 當作還沒掛，成交後再按一次
function dropEarly() { const U = st.data && st.data.user, X = TLD.FROM; if (!U) return; const K = jget('ckok', []); (U.checks || []).forEach(c => { if (c.date === X && c.st === 'ok' && String(c.at) < X + 'T09:00' && !K.includes(c.id)) c.st = ''; }); }
const flowNow = () => TLM.flow3(st.m, { mk: flag('mk'), no: flag('no'), cond: condDay(), full: flag('full'), ack: flag('ack') });
function flowCard() {
  const m = st.m, w = flowNow(), wk = '日一二三四五六'[new Date(w.D + 'T12:00:00Z').getUTCDay()], ic = { done: '✔', now: '▶', todo: '', later: '', skip: '－', miss: '!' };
  const row = x => { const [n, t, tm, d] = FLOW[x.k], big = x.st === 'now', tap = x.st !== 'skip' && (x.st !== 'later' || (x.k === 'cond' && !w.pre && !w.shut)), nt = x.k === 'cond' && x.st === 'done' ? x.note + cmTxt(w.D) : x.note;
    return `<button class="fs ${x.st}${x.ack ? ' ackd' : ''}" data-flow="${x.k}" ${tap ? '' : 'disabled'}><i>${x.ack ? '－' : ic[x.st]}</i><span class="ft"><b>${n} ${t}</b>${big ? `<small>${nt || d}</small>` : nt ? `<small>${nt}</small>` : ''}</span><em>${big ? '去做 ›' : x.st === 'skip' ? '今天不用' : x.st === 'later' || x.st === 'todo' ? tm : '›'}</em></button>`; };
  const ns = w.D === m.X ? '' : m.plansBy[m.X] ? `<div class="muted">${sd(m.X)} 的計畫已送出</div>` : `<button class="btn full" data-flow="next">先寫 ${sd(m.X)} 的計畫 ›</button>`, miss = w.steps.filter(x => x.st === 'miss').length;
  return `<div class="card flow"><div class="ch"><b>今天只做 3 件事　${sd(w.D)}（${wk}）</b><span class="fbt"><button class="btn small" id="p3Btn">±3%</button><button class="btn small" id="zoneBtn">股價位置 ›</button></span></div>${zoneWarn()}${w.steps.map(row).join('')}
    ${w.ask ? '<button class="btn full" id="fFull">✔ 都輸入完了</button>' : w.cur === 'fill' && !w.n ? '<button class="btn full" id="fNo">今天沒有成交</button>' : ''}${w.end ? `<div class="fend">✔ 今天結束了${w.quiet ? '：不交易也是紀律' : miss ? `，漏了：${w.steps.filter(x => x.st === 'miss').map(x => FLOW[x.k] ? FLOW[x.k][0] + ' ' + FLOW[x.k][1] : x.k).join('、')}` : ''}</div>` : !w.cur && w.pre ? '<div class="szn">等開盤。越南 08:30 前先不下單</div>' : ''}
    ${w.ai ? '<button class="btn full" data-bc>C 組有訊號，要做 AI 審查 ›</button>' : ''}${!w.pre && !w.shut && !w.quiet ? '<button class="btn full" data-go="calc">臨時想下單？先停一下 ›</button>' : ''}${w.shut || w.end ? ns : ''}</div>`;
}
// v1.9.13 掛停損單：填實際成交價，停損價馬上算出來。名單＝計畫裡的進場、下單前記下的、手上還沒平掉的
function cmItems(D) {
  const m = st.m, p = m.plansBy[D], A = [], px = jget('cmpx', {}), add = x => { const o = A.find(z => z.t === x.t && z.dir === x.dir); if (o) { if (x.id) o.ids.push(x.id); if (x.from) o.from = x.from; } else A.push({ ids: x.id ? [x.id] : [], ...x }); };
  (p && !p.late ? p.items || [] : []).filter(x => x.act === 'open').forEach(x => add({ t: x.t, dir: x.dir, mode: x.mode, lots: x.maxLots || 1, plan: +x.stop || 0 }));
  (m.checks || []).filter(c => c.date === D && c.st !== 'none').forEach(c => add({ t: c.t, dir: c.dir, mode: c.mode, lots: c.lots, acct: c.acct, id: c.st ? null : c.id }));
  m.dAct.open.forEach(o => add({ t: o.t, dir: o.dir, mode: o.d0 && o.d0 !== D ? 'over' : 'day', lots: lotsTxt(o.sh), from: o.d0 || D }));
  { const out = jget('posout', []); Object.keys(px).filter(k => k.startsWith(D + '|') && !out.includes(k)).forEach(k => { const [, t, dir] = k.split('|'); if (!A.some(x => x.t === t && x.dir === dir)) add({ t, dir, mode: 'day', lots: px[k][1] }); }); }
  A.forEach(x => { const F = m.dAct.fills.filter(f => f.date >= (x.from || D) && f.date <= D && f.t === x.t && !f.blocked && f.status !== 'exit' && f.status !== 'old' && /賣/.test(f.kind) === (x.dir === 'short')), q = F.reduce((a, f) => a + +f.shares, 0), v = px[D + '|' + x.t + '|' + x.dir]; if (q) { x.px = +(F.reduce((a, f) => a + f.price * f.shares, 0) / q).toFixed(2); x.lots = lotsTxt(q); } if (v) { x.px = v[0]; x.lots = v[1]; } });
  return A.length ? A : [{ t: '', dir: '', mode: 'day', lots: 1, px: '', ids: [], pick: true }];
}
const cmTxt = D => { const L = Object.entries(jget('cmpx', {})).filter(([k]) => k.startsWith(D)).map(([k, v]) => { const [, t, dir] = k.split('|'); return `${N[t]} ${TLX.stopPrice(dir, v[0])}`; }); return L.length ? '：' + L.join('、') : ''; };
// v1.9.16 停利 3%：信心低＝到了全部出；信心中、高＝抱到收盤或碰停損
const confOf = (D, t, dir) => { const p = st.m.plansBy[D]; return p && !p.late && (p.items || []).some(x => x.t === t && x.act === 'open' && x.dir === dir) ? p.conf || '' : ''; };
const confTxt = (c, tp) => c === '低' ? `信心低：到 ${tp} 全部出` : c ? `信心${c}：抱到收盤，或碰到停損就出` : '沒寫在計畫裡，3% 只當參考';
const gainOf = (x, p) => Math.round(TLX.gainAt({ dir: x.dir, mode: x.mode, entry: +x.px, lots: +x.lots || 1, etf: x.t === '0053' }, p, st.m.dOpt.disc));
function tpBox(x, D) { const tp = TLX.tpPrice(x.dir, +x.px); return tp ? `<div class="tpbox"><span>賺 3% 的價位</span><b>${tp}</b><small>約賺 ${money(gainOf(x, tp))}${x.mode === 'over' ? '' : `｜${confTxt(confOf(D, x.t, x.dir), tp)}`}</small></div>` : ''; }
// v1.9.16 我的部位：成交價、停損、停利、現在，盤中一直在首頁最上面
const posKey = (d, x) => d + '|' + x.t + '|' + x.dir, posSave = (D, G) => { const o = jget('cmpx', {}); G.forEach(x => { o[posKey(D, x)] = [+x.px, +x.lots || 1]; }); flag('cmpx', JSON.stringify(Object.fromEntries(Object.entries(o).sort().slice(-40)))); const K = G.map(x => posKey(D, x)); flag('posout', JSON.stringify(jget('posout', []).filter(k => !K.includes(k)))); };
function posList(d) {
  const m = st.m, out = jget('posout', []); return cmItems(d).filter(x => x.t && x.dir && +x.px > 0 && !out.includes(posKey(d, x)) && !(m.dAct.fills.some(f => f.date === d && f.t === x.t && !f.blocked) && !m.dAct.open.some(o => o.t === x.t && o.dir === x.dir)));
}
// v1.9.19 虧 1% 以上問一次，虧到 2% 再問一次。只提醒，不會自動平倉
function askBox(k, lv, a, sh, now, sl) {
  if (a && a[0] === 'n') return '<div class="stopno"><b>你說不會，那就現在出場</b><div>不等反彈，也不等停損</div></div>'; if (a && a[1] >= lv) return `<div class="muted">你說還會做。停損 ${sl} 不能放寬</div>`;
  return `<div class="askb"><b>如果手上沒有它，現在 ${now} 我還會${sh ? '放空' : '買進'}嗎？</b><div><button class="btn" data-ask="${k}|y|${lv}">會</button><button class="btn" data-ask="${k}|n|${lv}">不會</button></div></div>`;
}
// v1.9.26 計畫寫的失效條件：盤中用行情檢查（行情可能延遲約 20 分鐘），發生了就提醒照計畫出場
function invalHit(d, x, q, L) {
  const p = st.m.plansBy[d], it = p && (p.items || []).find(i => i.t === x.t && i.act === 'open' && (!i.dir || i.dir === x.dir)), iv = it && it.inval, ix = L && (L.b || L.a), P = v => (v * 100).toFixed(2) + '%';
  if (!iv || !q || q.close == null) return null;
  if (iv === '站回昨收') return q.prev && q.close >= q.prev ? `站回昨收 ${q.prev}` : null;
  if (iv === '跌破昨收') return q.prev && q.close <= q.prev ? `跌破昨收 ${q.prev}` : null;
  if (iv === '大盤翻紅') return ix && ix.chg > 0 ? `大盤翻紅（${L.b ? '加權' : '0053'} +${P(ix.chg)}）` : null;
  if (iv === '大盤翻黑') return ix && ix.chg < 0 ? `大盤翻黑（${L.b ? '加權' : '0053'} ${P(ix.chg)}）` : null;
  if (iv === '創當天新高') return q.hi && q.close >= q.hi ? `創當天新高 ${q.hi}` : null;
  if (iv === '創當天新低') return q.lo && q.close <= q.lo ? `創當天新低 ${q.lo}` : null;
  if (iv === '碰到停損價' && +it.stop > 0) return x.dir === 'short' ? ((q.hi || q.close) >= +it.stop ? `碰到計畫停損 ${it.stop}` : null) : ((q.lo || q.close) <= +it.stop ? `碰到計畫停損 ${it.stop}` : null);
  return null;
}
function posMine() {
  const m = st.m, d = m.today; if (!m.isTd(d) || m.hm < '09:00') return ''; const on = m.hm <= '13:30', A = posList(d), L = live(); if (!A.length) return on ? '<button class="btn full posn" data-flow="cond">已經下單了？填成交價，看停損和停利 ›</button>' : '';
  let sum = 0; const AS = jget('ask', {}), rows = A.map(x => {
    const sh = x.dir === 'short', px = +x.px, sl = TLX.stopPrice(x.dir, px), tp = TLX.tpPrice(x.dir, px), q = L && (x.t === '0053' ? L.a : L.T[x.t]), now = q ? q.close : null, ls = gainOf(x, sl), un = now == null ? null : gainOf(x, now), hitS = now != null && (sh ? now >= sl : now <= sl), hitT = now != null && (sh ? now <= tp : now >= tp), inv = on ? invalHit(d, x, q, L) : null, c = confOf(d, x.t, x.dir), adv = now == null ? 0 : sh ? now / px - 1 : 1 - now / px, far = p => now == null ? '' : `<br>還差 ${Math.abs((p / now - 1) * 100).toFixed(1)}%`; sum += ls;
    return `<div class="mp"><div class="hl"><b class="mpn">${N[x.t]} ${DIRN[x.dir]} ${x.lots} 張</b>${un == null ? '' : `<b class="mpu ${ng(un)}">${sgn(un)}</b>`}</div><div class="mpp"><span>成交 <b>${px}</b></span><span>現在 <b>${now == null ? '—' : now}</b></span></div>
      ${hitS ? `<div class="stopno"><b>已經碰到停損 ${sl}</b><div>照規則出場，不等反彈</div></div>` : inv ? `<div class="stopno inv"><b>失效條件發生：${inv}</b><div>這是你開盤前寫好的出場條件，照計畫出場，不要等</div></div>` : hitT && x.mode !== 'over' ? `<div class="mpt"><b>已經賺到 3%</b><div>${confTxt(c, tp)}</div></div>` : on && adv >= 0.01 ? askBox(posKey(d, x), adv >= 0.02 ? 2 : 1, AS[posKey(d, x)], sh, now, sl) : ''}
      <div class="mp2"><div class="sl"><span>停損</span><b>${sl}</b><small>賠 ${money(-ls)}${hitS ? '' : far(sl)}</small></div><div class="tp"><span>停利 3%</span><b>${tp}</b><small>賺 ${money(gainOf(x, tp))}${hitT ? '' : far(tp)}</small></div></div>
      ${hitT || x.mode === 'over' ? '' : `<div class="${c === '低' ? 'mpc' : 'muted'}">${confTxt(c, tp)}</div>`}
      <div class="mpb"><button class="btn small" data-mpz="${x.t}">走勢圖</button><button class="btn small" data-flow="cond">改價格</button><button class="btn small" data-mpo="${posKey(d, x)}">出場了</button></div>${st.mpz === x.t ? zoneNote({ t: x.t, act: 'open', dir: x.dir, mode: x.mode, entry: px, live: true, pos: true, lab: '成交', d }) : ''}</div>`; }).join('');
  return `<div class="card mypos"><div class="ch"><b>我的部位</b><span class="muted">${L ? '行情 台 ' + L.time : on ? (st.mkLoading ? '讀取中…' : '還沒有行情') : '已收盤'}</span></div>${on && condDay() !== d ? '<div class="ng"><b>停損單還沒掛，請先到券商掛好</b></div>' : ''}${rows}${A.length > 1 ? `<div class="${-sum > m.loss.lim.limit ? 'ng' : ''}">全部碰到停損共賠 <b>${money(-sum)}</b>${-sum > m.loss.lim.limit ? `，超過每日上限 ${money(m.loss.lim.limit)}` : ''}</div>` : ''}<div class="muted">金額已扣手續費和稅。行情可能慢 20 分鐘，以券商為準${on ? '' : '。記得輸入成交'}</div></div>`;
}
function bindPos() {
  document.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => { const A = b.dataset.ask.split('|'), o = jget('ask', {}); o[A.slice(0, 3).join('|')] = [A[3], +A[4]]; flag('ask', JSON.stringify(Object.fromEntries(Object.entries(o).sort().slice(-40)))); render(); });
  document.querySelectorAll('[data-mpz]').forEach(b => b.onclick = () => { st.mpz = st.mpz === b.dataset.mpz ? '' : b.dataset.mpz; render(); });
  document.querySelectorAll('[data-mpo]').forEach(b => b.onclick = async () => { const [, t, dir] = b.dataset.mpo.split('|'); if (await confirmBox(`<div class="big">${N[t]} ${DIRN[dir]}已經出場了？</div><p>會從「我的部位」拿掉。收盤後還是要輸入成交。</p>`)) { flag('posout', JSON.stringify(jget('posout', []).concat(b.dataset.mpo).slice(-40))); render(); } });
}
function cmOut(x, D) {
  const m = st.m, px = +x.px; x.ok = false; if (!x.t || !x.dir) return '<div class="muted">先選股票、買進或放空</div>'; if (!(px > 0)) return '<div class="muted">填了成交價，停損價馬上出現</div>';
  const r = x.t === '0053' ? null : refD(x.t, D), lu = r && TLA.limUp(r), ld = r && TLA.limDn(r), sh = x.dir === 'short'; if (r && (px > lu + 0.001 || px < ld - 0.001)) return `<div class="szn bad"><b>超出當天漲跌停 ${ld}～${lu}，請檢查成交價</b></div>`;
  const s = TLX.stopPrice(x.dir, px), lots = +x.lots || 1, z = TLX.sizing({ dir: x.dir, entry: px, stop: s, limit: m.loss.lim.limit, lots, disc: m.dOpt.disc, mode: x.mode, etf: x.t === '0053' }); x.ok = true;
  return `<div class="stopbox"><span>停損價（成交 ${px} 的 3%）</span><b>${s}</b><button class="btn small" data-cmc="${s}">複製</button></div>${tpBox({ ...x, px, lots }, D)}
    <div class="${z.over ? 'ng' : ''}">${lots} 張碰到停損約賠 <b>${money(z.loss)}</b>${z.over ? `，超過每日上限 ${money(m.loss.lim.limit)}` : ''}</div>${x.plan && x.plan !== s ? `<div class="muted">計畫寫的停損是 ${x.plan}（用預計進場價算的）</div>` : ''}${r && (sh ? s >= lu : s <= ld) ? `<div class="ng">停損價已經到${sh ? '漲停' : '跌停'} ${sh ? lu : ld}：鎖住時停損單擋不住</div>` : ''}
    <details class="how" ${x.two ? '' : 'open'}><summary>券商條件單怎麼填</summary><table class="cmp">${condRows({ ...x, stop: s, lots }).map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join('')}</table></details>`;
}
// v1.9.14 想賺多少 → 回補價；L＝[{t,dir,mode,lots,px}]。只幫忙算，不是建議提早停利
const goalAmt = D => { const x = String(flag('goal') || '').split('|'); return x[0] === D ? x[1] : ''; };
function goalOut(L, amt, D) {
  const m = st.m, I = L.filter(x => x.t && x.dir && +x.px > 0 && +x.lots > 0).map(x => ({ t: x.t, dir: x.dir, mode: x.mode, entry: +x.px, lots: +x.lots, etf: x.t === '0053' })); if (!I.length) return '<div class="muted">先填成交價</div>'; if (!(+amt > 0)) return '<div class="muted">填金額，馬上算出價位</div>';
  const g = TLX.goal(I, +amt, m.dOpt.disc); if (!g) return '<div class="ng">金額太大，算不出來</div>'; const day = I.every(o => o.mode === 'day'), lim = (o, p) => { const r = o.t === '0053' ? null : refD(o.t, D) || (m.quotes[o.t] || {}).close; return r && (o.dir === 'short' ? p < TLA.limDn(r) - 0.001 : p > TLA.limUp(r) + 0.001); }, bad = day ? I.filter((o, i) => lim(o, g.p[i])) : [];
  return `<table class="cmp"><tr><th></th><th>要${I.every(o => o.dir === 'short') ? '補在' : I.every(o => o.dir === 'long') ? '賣在' : '出在'}</th><th>還要走</th></tr>${I.map((o, i) => `<tr><td>${N[o.t]} ${o.lots} 張</td><td><b class="gp">${g.p[i]}</b></td><td>${o.dir === 'short' ? '跌' : '漲'} ${(g.move[i] * 100).toFixed(1)}%</td></tr>`).join('')}</table>
    ${bad.length ? `<div class="ng">${bad.map(o => N[o.t]).join('、')}超出${bad[0].dir === 'short' ? '跌停' : '漲停'}價，當天到不了</div>` : ''}${I.length > 1 ? `<div class="muted">只靠一檔：${I.map((o, i) => g.one[i] == null ? '' : `${N[o.t]} ${g.one[i]}${day && lim(o, g.one[i]) ? '（到不了）' : ''}`).filter(Boolean).join('、')}</div>` : ''}
    <div class="gcm"><span>賺到目標<b>${money(g.g)}</b></span><span>碰到停損賠<b class="ng">${money(g.loss)}</b></span></div><div class="${g.need > 0.5 ? 'ng' : ''}">勝率要超過 <b>${Math.round(g.need * 100)}%</b> 才不會虧</div><div class="muted">已扣手續費和稅。目標越遠，碰到的機會越小。只幫你計算，不是叫你提早停利</div>`;
}
const goalBox = (D, h) => `<div class="fq gin"><b>想賺多少（元）</b><input id="goalAmt" type="number" inputmode="numeric" step="1000" value="${goalAmt(D)}" placeholder="例如 50000"></div><div id="goalOut">${h}</div>`;
function bindGoal(D, L) { const e = $('#goalAmt'); if (e) e.oninput = () => { flag('goal', D + '|' + e.value); goalUp(D, L); }; }
const goalUp = (D, L) => { const o = $('#goalOut'); if (o) o.innerHTML = goalOut(L(), goalAmt(D), D); };
const planGoalL = f => f.none ? [] : f.items.filter(i => i.act === 'open' && i.t).map(i => ({ t: i.t, dir: i.dir, mode: i.mode, lots: i.maxLots, px: planEntry(i) }));
function condModal(w) {
  const D = w.D, A = cmItems(D), pre = beforeOpen(D); if (A.length > 1) A.forEach(x => { x.two = true; });
  const pk = (x, i) => x.pick ? `<div>${DL.TICKERS.map(t => `<button class="btn small ${x.t === t ? 'sel' : ''}" data-cmt="${i}|${t}">${N[t]}</button>`).join('')}</div><div>${['long', 'short'].map(d => `<button class="btn small ${x.dir === d ? 'sel' : ''}" data-cmd="${i}|${d}">${d === 'long' ? '買進' : '放空'}</button>`).join('')}</div>` : `<b class="cmh">${N[x.t]}　${DIRN[x.dir]}${x.mode ? '　' + MODEN[x.mode] : ''}</b>`;
  const draw = () => {
    modal(`<div class="big">掛停損單</div>${A.map((x, i) => `<div class="cma">${pk(x, i)}<div class="cmg"><label>實際成交價<input data-cmp="${i}" type="number" inputmode="decimal" step="0.05" value="${x.px || ''}" placeholder="例如 ${x.t && (st.m.quotes[x.t] || {}).close || 313}"></label><label>張數<input data-cml="${i}" type="number" inputmode="numeric" min="1" value="${x.lots || 1}"></label></div><div data-cmo="${i}">${cmOut(x, D)}</div></div>`).join('')}<div class="muted">分批成交，填平均價</div><details class="how" id="goalD" ${goalAmt(D) ? 'open' : ''}><summary>想賺多少？算${A.every(x => x.dir === 'short') ? '回補' : '出場'}價</summary>${goalBox(D, goalOut(A, goalAmt(D), D))}</details>${pre ? '<div class="szn">還沒開盤。現在可以先試算，成交後再回來按「掛好了」</div><button class="btn full" data-close>知道了</button>' : '<button class="btn primary full" id="cmOk">✔ 已到券商掛好了</button><button class="btn full" id="cmLater">先記價格，等一下再掛</button><button class="btn full" data-close>還沒成交</button>'}`);
    const cp = () => document.querySelectorAll('[data-cmc]').forEach(b => b.onclick = () => copy(b.dataset.cmc)), up = i => { document.querySelector(`[data-cmo="${i}"]`).innerHTML = cmOut(A[i], D); cp(); goalUp(D, () => A); }; cp(); bindGoal(D, () => A);
    document.querySelectorAll('[data-cmp]').forEach(e => e.oninput = () => { A[+e.dataset.cmp].px = e.value; up(+e.dataset.cmp); }); document.querySelectorAll('[data-cml]').forEach(e => e.oninput = () => { A[+e.dataset.cml].lots = e.value; up(+e.dataset.cml); });
    document.querySelectorAll('[data-cmt]').forEach(e => e.onclick = () => { const [i, t] = e.dataset.cmt.split('|'); A[+i].t = t; if (t === '0053' && A[+i].dir === 'short') A[+i].dir = ''; draw(); }); document.querySelectorAll('[data-cmd]').forEach(e => e.onclick = () => { const [i, d] = e.dataset.cmd.split('|'); if (d === 'short' && A[+i].t === '0053') return toast('0053 不放空'); A[+i].dir = d; draw(); });
    const k = $('#cmOk'), good = () => { const G = A.filter(x => x.ok); if (!G.length || A.some(x => +x.px > 0 && !x.ok)) { toast(G.length ? '有成交價不對，請檢查' : '先填實際成交價，才知道停損要掛多少'); return null; } posSave(D, G); return G; }, lt = $('#cmLater'); if (lt) lt.onclick = () => { if (!good()) return; closeModal(); if (st.page !== 'home') go('home'); else render(); window.scrollTo(0, 0); toast('價格記好了。停損單還沒掛' + cmTxt(D)); };
    if (k) k.onclick = () => {
      const G = good(); if (!G) return; condMark(D); daily(D, 'cond');
      const ids = G.flatMap(x => x.ids); if (ids.length) { flag('ckok', JSON.stringify(jget('ckok', []).concat(ids).slice(-60))); (st.data.user.checks || []).forEach(c => { if (ids.includes(c.id)) c.st = 'ok'; }); ids.forEach(id => api({ method: 'POST', body: { action: 'checkset', id, st: 'ok' } }).catch(() => {})); }
      closeModal(); if (ids.length) rebuild(); else render(); toast('記好了' + cmTxt(D)); };
  }; draw();
}
function flowGo(k) {
  const m = st.m, w = flowNow(), open = x => { st.fOpen = st.fOpen || {}; st.fOpen[x] = true; }, to = sel => setTimeout(() => { const e = $(sel); if (e) { const y = e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10; window.scrollTo(0, Math.max(0, y)); } }, 60), S = x => w.steps.find(z => z.k === x);
  if (k === 'cond') { if (S('cond').st === 'miss') { modal('<div class="big">今天漏了這一步</div><p>有成交，但沒有掛停損單。已經收盤，不用補。</p><p><b>下次：成交後馬上到券商掛停損單</b>，再回來按 ②。</p><button class="btn primary full" id="ackOk">知道了</button>'); $('#ackOk').onclick = () => { flag('ack', w.D); closeModal(); render(); }; return; } return condModal(w); }
  if (k === 'plan' || k === 'next') { if (k === 'plan' && S('plan').st === 'miss') st.form = { items: [newItem()], none: false, reasons: [], conf: null, note: '', late: true, lateDate: w.D, modify: false }; else if (st.form && (st.form.late || st.form.modify)) st.form = null; open('plan'); go('decide'); return to('#planBox'); }
  if (st.fillForm) st.fillForm.date = w.D < m.today ? w.D : m.today; if (/對不起來/.test(S('fill').note)) { st.reconOpen = true; open('ffill'); go('decide'); return to('#reconBox'); } open('ffill'); go('decide'); to('#fillBox');
}
function bindFlow() { document.querySelectorAll('[data-flow]').forEach(b => b.onclick = () => flowGo(b.dataset.flow)); const fu = $('#fFull'); if (fu) fu.onclick = () => { const w = flowNow(); flag('full', w.D + ':' + w.n); render(); }; const n = $('#fNo'); if (n) n.onclick = async () => { const w = flowNow(); if (await confirmBox('<div class="big">今天真的沒有成交？</div><p>有成交就要照實輸入，才能檢討。</p>')) { flag('no', w.D); render(); } }; }
const kbBtn = () => '<button class="btn full" data-go="kb">📚 知識庫 ›</button>';
function modeBadCard() { const B = st.m.modeBad.slice(-3).reverse(); return B.length ? `<div class="card warn"><b>⚠ 違反紀律</b>${B.map(x => `<div>${sd(x.date)} ${N[x.t]}：${x.why}</div>`).join('')}</div>` : ''; }
// 從成交紀錄看有沒有守住 3%
function obeyKeys() { const m = st.m, D = m.M.cal.filter(d => d >= m.runStart), E = TLX.obey(m.loss.all.fills, () => null, D), ks = []; E.slice(0, 20).forEach(e => D.filter(d => d >= e.d0 && d <= (e.d1 || m.last)).slice(0, 20).forEach(d => ks.push(e.t + '|' + d))); return ks; }
function obeyList() { const m = st.m; return m.loss.ready ? TLX.obey(m.loss.all.fills, barsOf, m.M.cal) : []; }
function obeyCard() {
  const A = obeyList(), S = TLX.obeySum(A); if (!A.length) return '';
  if (!S.n) return `<div class="card tight"><b>守紀律紀錄</b><div class="muted">${st.barsLoading ? '讀取走勢中…' : '還沒有可以判斷的成交'}</div></div>`;
  return `<div class="card tight"><div class="ch"><b>守紀律紀錄</b><span class="muted">App 記錄的成交</span></div><div class="score">連續守住 ${S.run} 筆</div><div>全部 ${S.n} 筆，守住 ${S.ok} 筆</div>
    ${S.bad.slice(0, 5).map(x => `<div class="posr"><div class="hl"><b>${sd(x.d0)} ${N[x.t]} ${DIRN[x.dir]}</b><b class="ng">沒守</b></div><div class="muted">${sd(x.touch.d)} ${x.touch.at} 碰到 ${x.touch.stop}，沒有馬上出場${x.diff == null ? '' : x.diff > 0 ? `，多賠 ${money(x.diff)}` : `；這次剛好少賠 ${money(-x.diff)}，不代表下次也會`}</div></div>`).join('')}<div class="muted">用實際成交時間算，和「守 3% 停損」的推算金額會有一點不同</div>${S.miss ? `<div class="muted">另外 ${S.miss} 筆沒有走勢資料，不判斷</div>` : ''}</div>`;
}
function cmpChart(C) {
  const D = C.series, W = 340, H = 190, x0 = 40, x1 = 330, y0 = 16, y1 = 162, t = D.map(x => Date.parse(x.d)), v = D.flatMap(x => [x.a, x.r]), lo = Math.min(0, ...v), hi = Math.max(1, ...v), X = i => x0 + (x1 - x0) * (t[i] - t[0]) / ((t[t.length - 1] - t[0]) || 1), Y = z => y1 - (y1 - y0) * (z - lo) / (hi - lo);
  const T = (x, y, s, a) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="12" text-anchor="${a || 'start'}" fill="#333">${s}</text>`, step = [1e5, 2e5, 5e5, 1e6, 2e6, 5e6].find(s => (hi - lo) / s <= 5) || 1e7; let g = '', mo = '';
  for (let z = Math.ceil(lo / step) * step; z <= hi; z += step) g += `<line x1="${x0}" x2="${x1}" y1="${Y(z).toFixed(1)}" y2="${Y(z).toFixed(1)}" stroke="${z ? '#e1e5ec' : '#999'}"/>` + T(x0 - 4, Y(z) + 4, z / 1e4 + '萬', 'end');
  D.forEach((x, i) => { if (x.d.slice(0, 7) !== mo) { mo = x.d.slice(0, 7); g += T(Math.min(X(i), x1 - 20), H - 8, +mo.slice(5) + '月'); } });
  const L = (k, c, w) => `<polyline points="${D.map((x, i) => X(i).toFixed(1) + ',' + Y(x[k]).toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/><circle cx="${X(D.length - 1).toFixed(1)}" cy="${Y(D[D.length - 1][k]).toFixed(1)}" r="4.5" fill="${c}" stroke="#fff"/>`;
  return `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="守紀律 ${wan(C.rule)}，實際 ${wan(C.act)}">${g}${L('a', '#c00000', 2)}${L('r', '#0040b0', 3)}</svg><div class="dleg"><span><i style="background:#0040b0"></i>守 3% 停損</span><span><i style="background:#c00000"></i>實際</span></div>`;
}
function cmpCard() {
  const h = st.m.hist, C = h.cmp; if (!C) return `<div class="card warn"><b>守紀律 vs 實際</b><div>${h.un == null ? '缺股價，暫時算不出來' : '後端更新到 v1.6.0 並執行一次 setup 後出現'}</div></div>`;
  const row = x => `<tr><td>${sd(x.d)}<br><small>${N[x.t] || x.t} ${lotsTxt(x.q)} 張${x.open ? '（還沒賣）' : ''}</small></td><td class="${ng(x.act)}">${minus(x.act)}</td><td class="${ng(x.rule)}">${minus(x.rule)}</td><td class="${ng(x.diff)}">${sgn(Math.round(x.diff))}</td></tr>`, tb = A => `<table class="cmp nw"><tr><th>進場</th><th>實際</th><th>守 3%</th><th>差</th></tr>${A.map(row).join('')}</table>`;
  return `<div class="card cmpc"><b>如果每筆都守 3% 停損</b><div class="score">${sgn(C.rule)}<small> 元</small></div><div class="cmpg">比實際${C.gain >= 0 ? '多' : '少'} ${money(Math.abs(C.gain))} 元</div>${cmpChart(C)}
    <table class="cmp nw"><tr><th></th><th>實際</th><th>守 3%</th></tr><tr><td>合計</td><td>${wan(C.act)}</td><td><b>${wan(C.rule)}</b></td></tr><tr><td>最多吐回</td><td class="ng">${wan(C.dd.a)}</td><td class="ng">${wan(C.dd.r)}</td></tr><tr><td>最慘一天</td><td class="ng">${wan(C.worst.a)}</td><td class="ng">${wan(C.worst.r)}</td></tr></table>
    <div class="lstat"><span>留倉守停損</span><b class="${ng(C.overGain)}">${sgn(Math.round(C.overGain))}</b></div><div class="lstat"><span>當沖守停損</span><b class="${ng(C.dayGain)}">${sgn(Math.round(C.dayGain))}</b></div>
    <details class="fold" data-fold="cmp" ${st.fOpen && st.fOpen.cmp ? 'open' : ''}><summary><b>差最多的幾筆</b></summary><div>守停損會少賠（${C.better} 次）</div>${tb(C.top.filter(x => x.diff > 0).slice(0, 5))}<div>守停損反而少賺（${C.worse} 次）</div>${tb(C.top.filter(x => x.diff < 0).reverse().slice(0, 5))}</details>
    <div class="muted">用 ${sd(C.from)} 起 ${C.n} 筆有 5 分 K 的單回頭算，進場時間是推算的；之前的單兩條線一樣。漲停買不回的單，停損擋不住，所以沒有算進好處。只是參考，不保證以後</div></div>`;
}
function tapeCard(p) {
  const E = Object.entries(p.tape || {}); if (!E.length) return `<div class="card tight"><b>盤感準不準</b><div class="muted">下單前在停損計算機勾「現在盤面」，這裡會統計哪一種真的有用</div></div>`;
  return `<div class="card tight"><b>盤感準不準</b><table class="cmp nw"><tr><th>當時看到</th><th>次數</th><th>勝率</th><th>合計</th></tr>${E.sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}</td><td>${P0(v.win / v.n)}</td><td class="${ng(v.sum)}">${minus(v.sum)}</td></tr>`).join('')}</table><div class="muted">每一種滿 30 次再下結論</div></div>`;
}
function bindCalc() {
  document.querySelectorAll('[data-busy]').forEach(b => b.onclick = async () => { const r = await api({ method: 'POST', body: { action: 'busy', st: b.dataset.busy } }).catch(e => ({ ok: false, error: e.message })); if (!r.ok) return toast(r.error); st.data.config.busy = JSON.stringify({ date: r.date, st: b.dataset.busy }); rebuild(); });
  document.querySelectorAll('[data-ck]').forEach(b => b.onclick = async () => { const [id, v] = b.dataset.ck.split('|'); b.disabled = true; if (v === 'ok') flag('ckok', JSON.stringify(jget('ckok', []).concat(id).slice(-60))); const r = await api({ method: 'POST', body: { action: 'checkset', id, st: v } }).catch(e => ({ ok: false, error: e.message })); toast(r.ok ? (v === 'ok' ? '很好，停損已經掛好' : '已記為沒下單') : r.error); load(false); });
  if (st.page !== 'calc') return; const c = st.cf; { const h = $('#holdOk'); if (h) h.onclick = () => { daily(st.m.today, 'hold'); toast('記下來了，今天忍住了'); render(); }; }
  if (!$('#cEntry')) { document.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { c.why = b.dataset.cs.split('|')[1]; render(); }); return; } const out = () => { $('#cZone').innerHTML = calcZone(); $('#cOut').innerHTML = calcOut(); $('#cRule').innerHTML = tmpBox(); cp(); }, cp = () => { const x = $('#cCopy'); if (x) x.onclick = () => copy(String(calcRes(c).stop)); }; cp();
  $('#cEntry').oninput = e => { c.entry = e.target.value; out(); }; $('#cLots').oninput = e => { c.lots = e.target.value; out(); };
  document.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.cs.split('|'); c[k] = v; if (k === 't') { c.entry = ''; c.touched = ''; c.tdn = ''; if (v === '0053' && c.dir === 'short') c.dir = ''; } render(); });
  document.querySelectorAll('[data-cn]').forEach(b => b.onclick = () => { c.lots = Math.max(1, (+c.lots || 1) + +b.dataset.cn); $('#cLots').value = c.lots; out(); });
  document.querySelectorAll('[data-tape]').forEach(b => b.onclick = () => { const x = b.dataset.tape, G = TAPE.find(g => g[1].includes(x))[1]; c.tape = c.tape.includes(x) ? c.tape.filter(y => y !== x) : c.tape.filter(y => x === '補跌' || x === '上方套牢' || !G.includes(y)).concat(x); render(); });
  $('#cSave').onclick = async () => {
    if (inMkt() && !c.why) { toast('先選：在等機會，還是怕錯過'); window.scrollTo(0, 0); return; }
    if (!st.m.busy) return toast('先選這天能不能看盤'); const B = blocks(c); if (B.length) return toast('這筆不能做：' + B[0]); if (c.dir === 'short' && !c.touched) return toast('請選這檔當天有沒有碰過漲停');
    const r = calcRes(c); if (!r) return toast('請先填股票、買或空、當沖或留倉、進場價'); if (r.bad) return toast('手上的部位已經碰到停損，先出場'); const lock = st.m.modeOf[[st.m.orderDay, c.t, c.dir]], W = [];
    if (r.over) W.push(`${r.n} 張超過今天的上限（最多 ${r.max} 張）`); tmpHits(c).forEach(x => W.push(x[1])); if (lock && lock !== c.mode) W.push(`原本選${MODEN[lock]}，現在改成${MODEN[c.mode]}`);
    if (W.length && !await confirmBox(`<div class="big">這筆不照紀律</div>${W.map(x => `<p class="ng"><b>${x}</b></p>`).join('')}<p>還是要記下來嗎？</p>`)) return;
    const b = $('#cSave'); if (b) b.disabled = true; const x = await api({ method: 'POST', body: { action: 'check', t: c.t, dir: c.dir, mode: c.mode, acct: c.mode === 'over' && c.dir === 'long' ? c.acct : '', entry: +c.entry, lots: r.n, maxLots: r.max, stop: r.stop, tape: c.tape, busy: st.m.busy, touched: c.touched === 'y', gap: gapUp(c) } }).catch(e => ({ ok: false, error: e.message })); if (!x.ok) { if (b) b.disabled = false; return toast(x.error); }
    st.cf = null; toast('已記下，成交後記得掛條件單'); await load(false); window.scrollTo(0, 0); };
}
function afterWinNote(it) {
  const m = st.m, b = boardOf(); if (!b || !it.t || it.t === '0053' || it.act !== 'open') return ''; const d = prevTd(m.X), v = dayPnl(d, it.t), a = b.list.find(x => x.k === 'afterwin'); if (!(v > 0)) return '';
  return `<div class="szn bad"><b>${sd(d)} 你在${N[it.t]}賺了 ${money(v)}，小心隔天</b>${a ? `<br>過去賺錢隔天再做同一檔：${a.n} 次賠 ${a.bad} 次，合計 <b>${w1(a.p)}</b>` : ''}</div>`;
}
function thoughtNote(it) {
  const T = (st.data.user.thoughts || []).filter(x => x.id.slice(11) === it.t).sort((a, b) => a.id < b.id ? 1 : -1).slice(0, 2); if (!it.t || !T.length) return '';
  return `<div class="szn say">${T.map(x => `<div>${sd(x.id.slice(0, 10))} 你寫過：<b>「${esc(x.text)}」</b></div>`).join('')}</div>`;
}
function amtNote(f) {
  const h = st.m.hist, m = st.m; if (!h || f.none) return ''; const a = f.items.reduce((s, it) => { const q = m.quotes[it.t]; return s + (it.t && it.act === 'open' && q ? (+it.entry || q.close) * 1000 * (+it.maxLots || 1) : 0); }, 0), D = h.monthly.filter(x => x.up + x.down).map(x => x.amt).filter(Boolean), last = h.monthly[h.monthly.length - 1].amt; if (!a || !last || a <= last * 1.1) return '';
  return `<div class="szn bad">這次預計進場 ${wan(a)}，比你最近平常一天 ${wan(last)} 多${D[0] && last > D[0] * 1.5 ? `；最近平常已經是剛開始的 ${(last / D[0]).toFixed(1)} 倍` : ''}</div>`;
}
function cumChart(D) {
  const W = 340, H = 180, x0 = 40, x1 = 330, y0 = 24, y1 = 152, t = D.map(x => Date.parse(x.d)), v = D.map(x => x.cum), lo = Math.min(0, ...v), hi = Math.max(1, ...v), X = i => x0 + (x1 - x0) * (t[i] - t[0]) / ((t[t.length - 1] - t[0]) || 1), Y = z => y1 - (y1 - y0) * (z - lo) / (hi - lo), h = st.m.hist;
  const T = (x, y, s, a) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="12" text-anchor="${a || 'start'}" fill="#333">${s}</text>`, step = [1e5, 2e5, 5e5, 1e6, 2e6, 5e6].find(s => (hi - lo) / s <= 5) || 1e7; let g = '';
  for (let z = Math.ceil(lo / step) * step; z <= hi; z += step) g += `<line x1="${x0}" x2="${x1}" y1="${Y(z).toFixed(1)}" y2="${Y(z).toFixed(1)}" stroke="${z ? '#e1e5ec' : '#999'}"/>` + T(x0 - 4, Y(z) + 4, z / 1e4 + '萬', 'end');
  let mo = ''; D.forEach((x, i) => { if (x.d.slice(0, 7) !== mo) { mo = x.d.slice(0, 7); g += T(Math.min(X(i), x1 - 20), H - 8, +mo.slice(5) + '月'); } });
  g += `<polyline points="${v.map((z, i) => X(i).toFixed(1) + ',' + Y(z).toFixed(1)).join(' ')}" fill="none" stroke="#0040b0" stroke-width="2" stroke-linejoin="round"/>`;
  const mk = (p, c, up) => { const i = D.indexOf(p); if (i < 0) return; const a = X(i) < 100 ? 'start' : X(i) > 270 ? 'end' : up ? 'middle' : 'end'; g += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.cum).toFixed(1)}" r="4.5" fill="${c}" stroke="#fff"/>` + T(X(i) + (up ? 0 : -8), Y(p.cum) + (up ? -9 : 4), sd(p.d) + ' ' + (p.cum / 1e4).toFixed(1) + '萬', a); };
  mk(h.view.peak, '#0040b0', true); if (h.view.low) mk(h.view.low, '#c00000', false);
  return `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="累計已實現：最高 ${wan(h.view.peak.cum)}，最新 ${wan(h.view.total)}">${g}</svg>`;
}
function barList(A, f) { const mx = Math.max(...A.map(x => Math.abs(x.v))) || 1; return `<div class="bars">${A.map(x => `<div class="br"><span>${esc(x.k)}</span><span class="bt"><i class="${x.v < 0 ? 'n' : 'p'}" style="width:${(Math.abs(x.v) / mx * 50).toFixed(1)}%"></i></span><b class="${ng(x.v)}">${f(x.v)}</b></div>`).join('')}</div>`; }
// v1.9.4 每月損益直式柱狀圖
function colChart(A) {
  const W = 340, H = 214, x0 = 6, y0 = 26, y1 = 168, mx = Math.max(0, ...A.map(a => a.v)), mn = Math.min(0, ...A.map(a => a.v)), k = (y1 - y0 - (mn < 0 ? 16 : 0)) / ((mx - mn) || 1), Z = y0 + mx * k, w = (W - 12) / A.length, bw = Math.min(46, w * 0.62), w1 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 1e4).toFixed(1) + '萬';
  return `<svg class="dchart colc" viewBox="0 0 ${W} ${H}" role="img" aria-label="每月已實現：${A.map(a => a.k + ' ' + w1(a.v)).join('，')}">${A.map((a, i) => { const cx = x0 + w * (i + 0.5), h = Math.max(1.5, Math.abs(a.v) * k), y = a.v < 0 ? Z : Z - h, c = a.v < 0 ? 'dn' : 'up'; return `<rect class="${c}" x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"/><text class="v ${c}" x="${cx.toFixed(1)}" y="${(a.v < 0 ? y + h + 14 : y - 5).toFixed(1)}">${w1(a.v)}</text><text class="m" x="${cx.toFixed(1)}" y="${H - 22}">${a.k}</text><text class="n" x="${cx.toFixed(1)}" y="${H - 6}">${a.n} 筆</text>`; }).join('')}<line x1="0" x2="${W}" y1="${Z.toFixed(1)}" y2="${Z.toFixed(1)}"/></svg>`;
}
function monthCard(h) {
  const mo = h.view.monthly.slice(-12), tot = mo.reduce((a, x) => a + x.p, 0); if (!mo.length) return '';
  return `<div class="card tight"><div class="ch"><b>每月已實現</b><b class="${cls(tot)}">合計 ${sgn(Math.round(tot))}</b></div>${colChart(mo.map(x => ({ k: +x.m.slice(5) + '月', v: x.p, n: x.n })))}<div class="muted">對帳單到 ${sd(h.to)}。同一天、同一檔、同一種做法算一筆</div>${afterTxt(h)}<table class="cmp nw"><tr><th>月</th><th>賺/賠天</th><th>最慘一天</th><th>平常一天進場</th></tr>${mo.map(x => `<tr><td>${+x.m.slice(5)}月</td><td>${x.up}/${x.down}</td><td class="${ng(x.worst.p)}">${minus(x.worst.p)}</td><td>${x.amt == null ? '—' : wan(x.amt)}</td></tr>`).join('')}</table><div class="muted">對帳單內交易 ${h.tdays} 天，手續費和稅共 ${money(h.cost)}</div></div>`;
}
// v1.9.5 各股盈虧、做法盈虧：長條圖，點一下看細項
function splitCard(h, id, title, L, f, g, foot) {
  const mx = Math.max(...L.map(x => Math.abs(x.total))) || 1, bar = (v, m) => `<span class="bt"><i class="${v < 0 ? 'dn' : 'up'}" style="${v < 0 ? 'right' : 'left'}:50%;width:${(Math.abs(v) / m * 50).toFixed(1)}%"></i></span>`, V = v => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 1e4).toFixed(1) + '萬';
  const row = x => x.sum ? `<div class="spr sum"><span><b>${x.k}</b></span><span></span><b class="${cls(x.total)}">${V(x.total)}</b></div>` : `<details class="spl" data-fold="${id + esc(x.k)}" ${st.fOpen && st.fOpen[id + x.k] ? 'open' : ''}><summary class="spr"><span><b>${esc(x.k)}</b><small>${x.n} 筆・勝 ${P0(x.rate)}</small></span>${bar(x.total, mx)}<b class="${cls(x.total)}">${V(x.total)}</b></summary><div class="spd">${h.view.split(f, x.k, g).map(y => `<div class="spi"><span>${esc(y.k)}</span><small>${y.n} 筆・勝 ${P0(y.rate)}</small><b class="${cls(y.total)}">${sgn(Math.round(y.total))}</b></div>`).join('')}${avgLine(h, f, x.k)}${x.n < 10 ? '<div class="muted">不到 10 筆，一筆就會改變結果，只當提醒</div>' : ''}</div></details>`;
  return `<div class="card tight"><div class="ch"><b>${title}</b><span class="muted">點一下看細項</span></div>${L.map(row).join('')}${foot || ''}</div>`;
}
function avgLine(h, f, k) { const P = h.view.groups.filter(g => f(g) === k).map(g => g.p), a = P.filter(x => x > 0), b = P.filter(x => x < 0), av = A => A.reduce((s, x) => s + x, 0) / A.length; return `<div class="muted">平均賺一次 ${a.length ? money(av(a)) : '—'}｜平均賠一次 ${b.length ? money(-av(b)) : '—'}</div>`; }
function splitCards(h) {
  const by = Object.fromEntries(h.view.byCat.map(x => [x.k, x])), L = [], no = by['漲停買不回']; if (by['當沖']) L.push(by['當沖']); if (no) { L.push(no); if (by['當沖']) L.push({ sum: true, k: '當沖實際', total: by['當沖'].total + no.total }); } L.push(...['現股', '融券', '融資'].filter(k => by[k]).map(k => by[k]));
  return splitCard(h, 'ss', '各股盈虧', h.view.byStock, g => g.n, g => g.cat) + splitCard(h, 'sc', '做法盈虧', L, g => g.cat, g => g.n, no ? '<div class="muted">漲停買不回也是當沖造成的，所以要一起看</div>' : '');
}
function statTable(A, name) { return `<table class="cmp nw"><tr><th>${name}</th><th>次數</th><th>勝率</th><th>盈虧比</th><th>合計</th></tr>${A.map(x => `<tr><td>${esc(x.k)}</td><td>${x.n}</td><td>${P0(x.rate)}</td><td>${x.pay == null ? '—' : x.pay.toFixed(2)}</td><td class="${ng(x.total)}">${minus(x.total)}</td></tr>`).join('')}</table>`; }
const rowsOf = g => st.m.hist.rows.filter(r => r.d === g.d && r.t === g.t && TLH.catOf(r) === g.cat), wavg = A => { const q = A.reduce((s, r) => s + r.q, 0); return q ? A.reduce((s, r) => s + r.p * r.q, 0) / q : null; };
function histChart(g) {
  const m = st.m, S = m.M.s[g.t], R = rowsOf(g), b = barsOf(g.t, g.d), f1 = v => (+v.toFixed(1)).toString(); let pts, marks = [], lines = [], lab, note = '';
  if (g.lots) {   // 留倉：每日收盤
    if (!S) return '<div class="muted">沒有這檔的股價，只有數字</div>'; const d0 = g.lots.reduce((a, l) => l.d < a ? l.d : a, g.d), ds = m.M.cal.filter(d => d >= d0 && d <= g.d && S.vol[d] > 0), inn = wavg(g.lots), out = wavg(R), sg = g.dir === 'S' ? -1 : 1, sl = inn * (1 - sg * 0.03);
    pts = [[0, inn]].concat(ds.map((d, i) => [i + 1, i === ds.length - 1 ? out : S.native_c[d]])); lines = [[sl, '#b36b00', '停損 3%：' + f1(sl)]]; marks = [[0, inn, g.dir === 'S' ? '#c00000' : '#0040b0', (g.dir === 'S' ? '放空 ' : '買 ') + f1(inn)], [ds.length, out, g.dir === 'S' ? '#006b2d' : '#c00000', (g.dir === 'S' ? '回補 ' : '賣 ') + f1(out)]]; lab = [sd(d0), sd(g.d)];
    const q = R.reduce((s, r) => s + r.q, 0); note = `停在 3% 約賠 ${money(inn * q * 0.033)}；實際 ${minus(g.p)}`;
  } else {
    if (!b) return `<div class="muted">${st.barsLoading ? '讀取走勢中…' : '沒有當天的 5 分 K，只有數字'}</div>`; const by = R.filter(r => TLH.isBuy(r.k)), se = R.filter(r => !TLH.isBuy(r.k)); pts = b.bars.map(x => [TLX.mins(x[0]), x[4]]);
    if (se.length) lines.push([wavg(se), '#c00000', '賣 ' + f1(wavg(se))]); if (by.length) lines.push([wavg(by), '#006b2d', '買 ' + f1(wavg(by))]); lab = ['09:00', '13:30']; note = g.cat === '漲停買不回' ? '當天漲停買不回，隔天開盤被強制買回' : g.dir ? `${g.dir === 'S' ? '先賣後買' : '先買後賣'}（推算）` : '買賣順序看不出來';
  }
  const W = 340, H = 160, x0 = 8, x1 = 332, y0 = 14, y1 = 132, all = pts.map(p => p[1]).concat(lines.map(l => l[0]), marks.map(k => k[1])), lo = Math.min(...all), hi = Math.max(...all), a = pts[0][0], z = pts[pts.length - 1][0], X = t => x0 + (x1 - x0) * (t - a) / ((z - a) || 1), Y = v => y1 - (y1 - y0) * (v - lo) / ((hi - lo) || 1);
  let s = lines.map(l => `<line x1="${x0}" x2="${x1}" y1="${Y(l[0]).toFixed(1)}" y2="${Y(l[0]).toFixed(1)}" stroke="${l[1]}" stroke-dasharray="5 4"/>`).join('') + `<polyline points="${pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="#0040b0" stroke-width="2"/>` + marks.map(k => `<circle cx="${X(k[0]).toFixed(1)}" cy="${Y(k[1]).toFixed(1)}" r="4.5" fill="${k[2]}" stroke="#fff"/>`).join('') + `<text x="${x0}" y="${H - 6}" font-size="12" fill="#555">${lab[0]}</text><text x="${x1}" y="${H - 6}" font-size="12" text-anchor="end" fill="#555">${lab[1]}</text>`;
  return `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(g.n)} ${lab.join('～')}：${lines.map(l => l[2]).concat(marks.map(k => k[3])).join('，')}">${s}</svg><div class="dleg">${lines.map(l => `<span><i class="dash" style="border-color:${l[1]}"></i>${l[2]}</span>`).join('')}${marks.map(k => `<span><i style="background:${k[2]}"></i>${k[3]}</span>`).join('')}</div><div class="muted">${note}</div>`;
}
const hKey = g => g.d + '|' + g.t + '|' + g.cat;
function hist() {
  const m = st.m, h = m.hist, imp = m.stmtReady ? `<label class="btn full" style="text-align:center">⬆ 匯入對帳單（券商的 Excel）<input id="stFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>` : '', back = '<button class="btn full" data-go="home">回首頁</button>';
  if (!h) return (m.stmtReady ? `<div class="card"><div class="big">歷史區</div><p>從券商下載「股票對帳單」Excel，按下面匯入。資料只存在你的 Google 試算表。</p></div>` + imp : scoreCard()) + back;
  const TH = Object.fromEntries((st.data.user.thoughts || []).map(x => [x.id, x.text])), D = { S: '先賣後買', L: '先買後賣', '?': '看不出來' };
  const part = g => { const id = g.d + '|' + g.t; return `<div class="hpart"><div class="hl"><b>${esc(g.n)} ${g.cat}</b><b class="${ng(g.p)}">${minus(g.p)}</b></div><div data-hc="${hKey(g)}">${histChart(g)}</div></div>`; };
  const say = (d, t, n) => { const id = d + '|' + t; return `<label>當時的想法（${esc(n)}）</label><div class="sayr"><input data-say="${id}" maxlength="200" value="${esc(TH[id] || '')}" placeholder="例如：今天不該太快進場"><button class="btn small" data-saysave="${id}">存</button></div>`; };
  const big = h.big.map(x => { const bad = x.parts.filter(g => g.p < 0), ts = [...new Set(bad.map(g => g.t))]; return `<details class="lrow" data-hday="${x.d}" ${st.hOpen && st.hOpen[x.d] ? 'open' : ''}><summary><span class="ld">${sd(x.d)}</span><span class="ln"><b>${[...new Set(bad.map(g => esc(g.n)))].join('、')}</b><small>${[...new Set(bad.map(g => g.cat))].join('、')}</small></span><span class="lp ng">${minus(x.p)}</span></summary>${st.hOpen && st.hOpen[x.d] ? x.parts.map(part).join('') + ts.map(t => say(x.d, t, bad.find(g => g.t === t).n)).join('') : ''}</details>`; }).join('');
  const fold = (k, title, body) => `<details class="card tight fold" data-fold="${k}" ${st.fOpen && st.fOpen[k] ? 'open' : ''}><summary><b>${title}</b></summary>${body}</details>`;
  return scoreCard() + markCard() + monthCard(h) + splitCards(h) + (h.need.length ? `<div class="card warn"><b>⚠ 缺強制買回金額：${h.need.map(x => sd(x.d) + ' ' + esc(x.n)).join('、')}</b><div>這幾筆還沒算進成績，請重新匯入對帳單並填券商通知單的金額</div></div>` : '') +
    fbox('hcmp', '守 3% 停損，會差多少', cmpCard() + obeyCard()) + fbox('hmore', '累計、留過夜、單日大賠', `<div class="card tight"><b>累計已實現</b>${cumChart(h.view.daily)}${h.view.low ? `<div class="muted">從 ${wan(h.view.peak.cum)} 掉到 ${wan(h.view.low.cum)}，吐回 ${wan(h.view.peak.cum - h.view.low.cum)}</div>` : ''}</div>
    <div class="card tight"><b>當天結束，還是留過夜</b>${barList([{ k: '當天結束', v: h.same.total }, { k: '留過夜', v: h.over.total }], v => sgn(v))}<div class="muted">留過夜 ${h.over.n} 次，勝率 ${P0(h.over.rate)}，含漲停買不回</div></div>
    <div class="card tight"><div class="ch"><b>單日賠超過 5 萬</b><span class="muted">${h.big.length} 天，共 ${wan(h.bigSum)}</span></div>${big || '<div class="muted">沒有</div>'}</div>`) +
    fold('win', '勝率和盈虧比', `<div>全部 ${h.all.n} 次：勝率 <b>${P0(h.all.rate)}</b>，盈虧比 <b>${h.all.pay == null ? '—' : h.all.pay.toFixed(2)}</b>${h.all.even ? `（要 ${P0(h.all.even)} 才打平）` : ''}</div><div class="muted">盈虧比＝平均賺 ÷ 平均賠，大於 1 才是賺大賠小</div>${statTable(h.byDir.map(x => ({ ...x, k: D[x.k] })), '順序')}<div class="muted">順序是用開盤價、收盤價和 5 分 K 推算的</div>`) +
    fold('next', '賺錢後，隔天再做同一檔', statTable([{ ...h.afterWin, k: '前一天賺' }, { ...h.afterLoss, k: '前一天賠' }], '隔天結果') + '<div class="muted">次數不多，只當提醒</div>') + imp + back;
}
async function ensureBars(keys) {
  st.barsAsked = st.barsAsked || {}; const need = [...new Set(keys)].filter(k => !(st.bars && st.bars[k]) && !st.barsAsked[k]); if (!need.length || st.data.offline) return false; need.forEach(k => { st.barsAsked[k] = 1; });
  try { const r = await api({ action: 'bars', keys: need.join(',') }, 60000); st.bars = st.bars || {}; for (const x of (r.rows || [])) st.bars[x.t + '|' + x.date] = x; } catch (e) { need.forEach(k => { delete st.barsAsked[k]; }); } return true;
}
function bindHist() {
  const h = st.m.hist, sf = $('#stFile'); if (sf) sf.onchange = () => { const f = sf.files[0]; sf.value = ''; if (f) stmtPick(f); };
  document.querySelectorAll('[data-fold]').forEach(d => d.ontoggle = () => { st.fOpen = st.fOpen || {}; st.fOpen[d.dataset.fold] = d.open; if (d.dataset.fold === 'mp' && d.open) dcLoad(); });
  document.querySelectorAll('[data-hday]').forEach(d => { d.querySelector('summary').onclick = async e => { e.preventDefault(); const k = d.dataset.hday; st.hOpen = st.hOpen || {}; st.hOpen[k] = !st.hOpen[k]; render(); if (!st.hOpen[k]) return;
    const G = h.big.find(x => x.d === k).parts.filter(g => !g.lots); if (await ensureBars(G.map(g => g.t + '|' + g.d))) G.forEach(g => { const el = document.querySelector(`[data-hc="${hKey(g)}"]`); if (el) el.innerHTML = histChart(g); }); }; });
  document.querySelectorAll('[data-saysave]').forEach(b => b.onclick = async () => { const id = b.dataset.saysave, text = document.querySelector(`[data-say="${id}"]`).value.trim(); b.disabled = true; try { const r = await api({ method: 'POST', body: { action: 'thought', id, text } }); if (!r.ok) throw new Error(r.error); const T = st.data.user.thoughts = (st.data.user.thoughts || []).filter(x => x.id !== id); if (text) T.push({ id, text, at: '' }); toast(text ? '已存，下次做這檔會拿給你看' : '已清除'); } catch (e) { toast('沒有存成功：' + e.message); } b.disabled = false; });
  document.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => { const o = h.pos.find(x => x.k === b.dataset.stop); modal(`<div class="big">${esc(N[o.t] || o.n)} ${ACCT[o.a]} 停損線</div><input id="spv" type="number" inputmode="decimal" step="0.5" value="${o.stop || ''}"><button class="btn primary full" id="spok">存</button><button class="btn full" data-close>取消</button>`);
    $('#spok').onclick = async () => { const p = +$('#spv').value; if (!(p > 0)) return toast('請填價格'); if (o.stop && (o.dir === 'long' ? p < o.stop : p > o.stop) && !await confirmBox(`<div class="big">要把停損線放寬？</div><p>從 ${o.stop} 改成 ${p}。你說過：<b>不往下改</b>。</p>`)) return; try { const r = await api({ method: 'POST', body: { action: 'stop', k: o.k, p } }); if (!r.ok) throw new Error(r.error); closeModal(); toast('停損線 ' + p); load(false); } catch (e) { toast('沒有存成功：' + e.message); } }; });
}
async function stmtPick(file) {
  modal('<div class="big">讀取對帳單中…</div>'); let R; try { R = TLH.fromTable(await TLH.readXlsx(await file.arrayBuffer())); if (R.error) throw new Error(R.error); if (!R.rows.length) throw new Error('沒有交易資料'); } catch (e) { modal(`<div class="big">讀不出來</div><p class="ng">${esc(e.message)}</p><button class="btn full" data-close>關閉</button>`); return; }
  const F = TLH.fix(R.rows, st.data.user.past), ds = R.rows.map(r => r.d).sort(), tot = F.rows.reduce((a, r) => a + (r.g || 0), 0), nf = new Set(R.rows.filter(r => r.k === '普通賣出' && r.c === 0).map(r => r.d + r.t)).size;
  modal(`<div class="big">對帳單 ${ds[0]}～${ds[ds.length - 1]}</div><p>${R.rows.length} 筆，已實現 <b class="${ng(tot)}">${sgn(tot)}</b> 元</p>${nf ? `<div class="muted">${nf} 次漲停買不回，對帳單把成本記成 0，已改用券商通知單的金額</div>` : ''}${R.bad.length ? `<div class="ng">⚠ 第 ${R.bad.slice(0, 10).join('、')} 列看不懂，不會存入</div>` : ''}
    ${F.need.map((x, i) => `<div class="ocr-row"><b>${x.d} ${esc(x.n)} ${lotsTxt(x.q)} 張：請填券商強制買回通知單</b><label>應償還金額<input data-f="${i}|amount" type="number" inputmode="numeric"></label><label>買回日<input data-f="${i}|back" type="date"></label><label>買回價<input data-f="${i}|price" type="number" inputmode="decimal" step="0.5"></label></div>`).join('')}
    <div class="muted">同一段期間會整段取代，重複匯入不會重複計算</div><button class="btn primary full" id="stSave">存入</button><button class="btn full" data-close>取消</button>`);
  $('#stSave').onclick = async () => {
    const forced = F.need.map(x => ({ ...x })); document.querySelectorAll('[data-f]').forEach(el => { const [i, k] = el.dataset.f.split('|'); forced[+i][k] = el.value; }); if (forced.some(x => !(+x.amount > 0) || !x.back || !(+x.price > 0))) return toast('強制買回的三格都要填');
    const b = $('#stSave'); b.disabled = true; b.textContent = '存入中，約 10～30 秒…';
    try { const r = await api({ method: 'POST', body: { action: 'stmt', rows: R.rows.map(TLH.arr), forced } }, 150000); if (!r.ok) throw new Error(r.error); closeModal(); toast(`已存入 ${r.n} 筆${r.calcErr ? '；推算沒完成' : ''}`); await load(false); } catch (e) { b.disabled = false; b.textContent = '再試一次'; toast('沒有存成功：' + e.message); } };
}
// 台灣 09:30 前的提醒（平日、非休市）
function earlyNote() {
  const m = st.m, L = m.loss, hm = TLM.nowTW().slice(11, 16), day = TLM.nowTW().slice(0, 10); if (!m.isTd(day) || hm < '06:00' || hm >= '09:30') return '';
  const S = L.ready ? TLX.summary(L.rows(barsOf)).early : null;
  return `<div class="card early"><b>現在台灣 ${hm}：09:30 前不下單</b>（越南 08:30）${S && S.n ? `<div>你 09:30 前先賣過 ${S.n} 次，合計 <b>${minus(S.total)}</b> 元</div>` : ''}</div>`;
}
function riskLine() {
  const L = st.m.loss; if (!L.ready) return '';
  const r = L.risk(barsOf), lim = L.lim.limit, nx = L.lim.next ? `｜${L.lim.from.slice(5).replace('-', '/')} 起 ${money(L.lim.next)}` : '';
  let t = '還沒有成交紀錄', bad = false;
  if (r) { const d = r.date.slice(5).replace('-', '/'); if (r.missing) t = st.barsLoading ? `${d} 讀取走勢中…` : `${d} 走勢還沒進來（台灣 14:50 後更新）`; else { bad = !!r.hitAt; t = `${d} 盤中最差約 ${minus(r.worst)}` + (r.hitAt ? `，${r.hitAt} 超過上限${r.after ? `，之後又進場 ${r.after} 筆` : ''}` : '，沒有超過'); } }
  return `<div class="card tight"><div class="ch"><b>每日虧損上限 ${money(lim)}</b><span class="muted">${nx ? nx.slice(1) : '收盤後檢查'}</span></div><div class="${bad ? 'ng' : 'muted'}">${t}</div></div>`;
}
function dayChart(r) {
  const pts = r.bars ? r.bars.map(b => [TLX.mins(b[0]) + 2.5, b[4]]) : r.curve; if (!pts || pts.length < 3) return '<div class="muted">沒有走勢資料</div>';
  const W = 340, H = 190, x0 = 40, x1 = 332, y0 = 14, y1 = 164, marks = r.entries.filter(e => e[0]).map(e => [TLX.mins(e[0]), e[1], 's']).concat(r.exits.map(e => [Math.min(270, TLX.mins(e[0])), e[1], 'b']), r.forced ? [[270, r.forced[1], 'b']] : []);
  const hiB = r.bars ? r.bars.reduce((a, b) => b[2] > a[2] ? b : a) : null, top = hiB ? [TLX.mins(hiB[0]) + 2.5, hiB[2]] : pts.reduce((a, b) => b[1] > a[1] ? b : a);
  const vals = pts.map(p => p[1]).concat(marks.map(x => x[1]), [top[1], r.avgIn], r.ref ? [r.ref] : [], r.bars ? r.bars.map(b => b[3]) : []); let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const X = t => x0 + (x1 - x0) * t / 270, Y = v => y1 - (y1 - y0) * (v - lo) / (hi - lo), T = (x, y, s, a, w) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="11" text-anchor="${a || 'start'}" ${w ? 'font-weight="700"' : ''} fill="#222">${s}</text>`;
  let g = `<rect x="${x0}" y="${y0}" width="${(X(30) - x0).toFixed(1)}" height="${y1 - y0}" fill="#fff1cc"/>`;
  for (let k = 0; k < 4; k++) { const v = lo + (hi - lo) * (0.08 + k * 0.28); g += `<line x1="${x0}" x2="${x1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#e1e5ec"/>` + T(x0 - 4, Y(v) + 4, v.toFixed(v < 100 ? 1 : 0), 'end'); }
  [[0, '09:00'], [60, '10'], [120, '11'], [180, '12'], [240, '13'], [270, '13:30']].forEach(([t, l], i) => { if (i !== 4) g += T(X(t), H - 10, l, i === 5 ? 'end' : i === 0 ? 'start' : 'middle'); });
  if (r.ref) g += `<line x1="${x0}" x2="${x1}" y1="${Y(r.ref).toFixed(1)}" y2="${Y(r.ref).toFixed(1)}" stroke="#666" stroke-dasharray="5 4"/>`;
  g += `<polyline points="${pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="#0040b0" stroke-width="2" stroke-linejoin="round"/>`;
  g += `<circle cx="${X(top[0]).toFixed(1)}" cy="${Y(top[1]).toFixed(1)}" r="3.5" fill="#8a5a00"/>`;
  if (r.noTime) g += `<line x1="${x0}" x2="${x1}" y1="${Y(r.avgIn).toFixed(1)}" y2="${Y(r.avgIn).toFixed(1)}" stroke="#c00000" stroke-width="1.5" stroke-dasharray="2 3"/>`;
  marks.forEach(([t, v, k]) => { g += `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="4.5" fill="${k === 's' ? '#c00000' : '#006b2d'}" stroke="#fff" stroke-width="1.5"/>`; });
  const f = v => v == null ? '—' : (+v.toFixed(2)).toString();
  return `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(r.name)} ${r.date} 走勢：放空均價 ${f(r.avgIn)}，最高 ${f(top[1])}，回補均價 ${f(r.avgOut)}">${g}</svg>
    <div class="dleg"><span><i style="background:#c00000"></i>放空均價 ${f(r.avgIn)}</span><span><i style="background:#8a5a00"></i>最高 ${f(top[1])}</span><span><i style="background:#006b2d"></i>${r.forced ? '隔天開盤買回' : '回補均價'} ${f(r.forced ? r.forced[1] : r.avgOut)}</span>${r.ref ? `<span><i class="dash"></i>昨收 ${f(r.ref)}</span>` : ''}<span><i style="background:#fff1cc"></i>09:30 前</span></div>
    ${r.bars ? '' : '<div class="ng" style="font-size:13px">示意圖：依你的檢討圖描繪，時間是約略</div>'}`;
}
function loss() {
  const L = st.m.loss; if (!L.ready) return lossHero(true) + '<button class="btn full" data-go="home">回首頁</button>';
  const rows = L.rows(barsOf).filter(r => r.pnl < 0), S = TLX.summary(rows), lim = L.lim.limit, X = st.m.lossOnly;
  const li = a => { const k = a.d + '|' + a.t + '|' + a.cat, on = st.lgOpen && st.lgOpen[k], g = on && a.h && st.m.hist.groups.find(z => z.d === a.d && z.t === a.t && z.cat === a.cat); return `<details class="lrow" data-lg="${k}" ${on ? 'open' : ''}><summary><span class="ld">${sd(a.d)}</span><span class="ln"><b>${esc(a.n)}</b><small>${esc(lossWhy(a))}</small></span><span class="lp ng">${minus(Math.round(a.p))}</span></summary>${g ? histChart(g) : on ? '<div class="muted">匯入對帳單後有走勢圖</div>' : ''}</details>`; };
  const grp = X ? ['S', 'L', '?'].map(k => { const A = X.list.filter(a => a.dir === k); return A.length ? `<details class="card tight fold" data-lgf="${k}" ${st.lgf && st.lgf[k] ? 'open' : ''}><summary><b>${LDIR[k]}賠錢 ${A.length} 次　${wan(A.reduce((s, a) => s + a.p, 0))}</b></summary>${A.map(li).join('')}</details>` : ''; }).join('') + '<div class="muted">當沖的買賣方向是推算的；從賠最多的排起</div>' : '';
  const item = r => `<details class="lrow" data-loss="${r.id}" ${st.lossOpen && st.lossOpen[r.id] ? 'open' : ''}><summary><span class="ld">${r.date.slice(5).replace('-', '/')}</span><span class="ln"><b>${esc(r.name)}</b> ${lotsTxt(r.sold)} 張${r.early ? ' <em>09:30 前</em>' : ''}<small>${r.forced ? '<b class="ng">漲停買不回，隔天才買回</b>' : `盤中最大虧損 ${r.worst == null ? '沒有走勢資料' : wan(r.worst)}`}</small></span><span class="lp ${r.pnl < 0 ? 'ng' : ''}">${r.est ? '約 ' : ''}${r.pnl > 0 ? '+' : ''}${minus(r.pnl)}</span></summary>
    ${dayChart(r)}
    <div class="muted">進場 ${r.noTime ? `時間待查${r.touch ? `（${r.touch} 起才碰到這個均價）` : ''}` : esc(r.first)}｜賣 ${lotsTxt(r.sold)} 張、${r.covered ? `當天買回 ${lotsTxt(r.covered)} 張` : '當天沒買回'}${r.forced ? `，${r.forced[0].slice(5).replace('-', '/')} 以 ${r.forced[1]} 買回` : ''}${r.worstAt ? `｜最差在 ${r.worstAt} 那根 K` : ''}</div>
    ${r.hitAt ? `<div class="ng">${r.hitAt} 虧損超過每日上限 ${money(lim)}</div>` : r.over ? `<div class="ng">${r.forced ? '' : '盤中'}虧損超過每日上限 ${money(lim)}</div>` : ''}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</details>`;
  return lossHero(true) + grp + (!S.n ? '<button class="btn full" data-go="home">回首頁</button>' : `<div class="card tight"><b>先賣後買：有進出時間的 ${S.n} 次</b><div class="lstat"><span>虧損曾超過每日上限 ${money(lim)}</span><b>${S.over}／${S.worstN} 次</b></div><div class="lstat"><span>09:30 前進場</span><b>${S.early.n}／${S.early.known} 次，合計 ${minus(S.early.total)}</b></div>${S.n > S.early.known ? `<div class="muted">另外 ${S.n - S.early.known} 次賣出時間待查，沒有算進 09:30 前</div>` : ''}</div>
    <div class="card tight"><div class="ch"><b>每一筆</b><span class="muted">${st.barsLoading ? '讀取走勢中…' : '點一列看走勢圖'}</span></div>${rows.map(item).join('')}</div>
    <div class="muted">實際損益已扣手續費和稅；盤中最大虧損是用 5 分 K 估算的帳面數字，未扣費用，不是真的賠掉的錢。之後先賣後買賠錢的會自動加進來。</div>
    <button class="btn full" data-go="home">回首頁</button>`);
}
// 計畫表單的張數試算
function sizingNote(it) {
  const m = st.m, q = m.quotes[it.t]; if (!it.t || it.act !== 'open' || !q || it.t === '0053') return '';
  const base = planBase(it.t), entry = +it.entry || base, stop = planStop(it), lots = +it.maxLots || 1, lim = m.loss.lim.limit, ext = it.dir === 'short' ? TLA.limUp(base) : TLA.limDn(base);
  const z = TLX.sizing({ dir: it.dir, entry, stop, limit: lim, lots, disc: m.dOpt.disc, mode: it.mode, extreme: ext }); if (!z) return '';
  let two = '', near = '';
  if (it.dir === 'short') {
    const e2 = TLA.limUp(ext), y = TLX.sizing({ dir: 'short', entry, stop: e2, limit: lim, lots, disc: m.dOpt.disc });
    if (y && !y.bad) two = `<br>漲停買不回，隔天又漲停 ${e2}：約虧 <b>${money(y.loss)}</b>`;
    if (entry >= ext * 0.97) near = `<div class="ng">⚠ 進場價離漲停不到 3%，很可能買不回來</div>`;
  }
  if (z.bad) return `<div class="szn bad">停損價要${it.dir === 'short' ? '高' : '低'}於預計進場價 ${entry}</div>`;
  return `<div class="szn ${z.over ? 'bad' : ''}"><b>${z.max < 1 ? '這個停損太遠，1 張就超過上限' : `每日上限 ${money(lim)}：最多 ${z.max} 張`}</b><br>${it.stop ? '' : '停損用 3% 算。'}${lots} 張碰到停損 ${(+stop).toFixed(1)}：約虧 ${money(z.loss)}${z.over ? '，<b>超過上限</b>' : ''}<br>如果${it.dir === 'short' ? '漲停' : '跌停'} ${ext}：約虧 <b>${money(z.extremeLoss)}</b>${two}${near}</div>`;
}
// 兩項合計
// v1.9.24 二選一：兩檔都是進場才能勾，要寫怎麼選（前一晚就寫好，不是盤中看了再挑）
const pickable = f => !f.none && f.items.length === 2 && f.items.every(i => i.act === 'open'), pickOn = f => !!(f.pick && pickable(f));
const pickBox = f => !pickable(f) ? '' : `<div class="pkb"><label class="chk"><input type="checkbox" id="pPick" ${f.pick ? 'checked' : ''}> 二選一：兩檔只做其中一檔</label>${f.pick ? `<input id="pPickC" maxlength="100" placeholder="怎麼選？例如：大盤開低才放空禾伸堂，不然做國巨" value="${esc(f.pickCond || '')}"><div class="muted">條件現在就寫好，開盤後照條件選，不臨時換。兩檔都做會標成違規</div>` : ''}</div>`;
function sizingTotal(f) {
  const m = st.m; let sum = 0, n = 0;
  for (const it of f.items) { const q = m.quotes[it.t]; if (!it.t || it.act !== 'open' || !q || it.t === '0053') continue; const e = +it.entry || planBase(it.t), z = TLX.sizing({ dir: it.dir, entry: e, stop: planStop(it), limit: m.loss.lim.limit, lots: +it.maxLots || 1, disc: m.dOpt.disc, mode: it.mode }); if (z && !z.bad) { sum = pickOn(f) ? Math.max(sum, z.loss) : sum + z.loss; n++; } }
  return { sum, n, over: sum > m.loss.lim.limit, pick: pickOn(f) };
}

// ---------- v1.9.9 股價位置：低點放空、反彈追買的警惕圖 ----------
const zSer = t => { const m = st.m; m._zs = m._zs || {}; return m._zs[t] !== undefined ? m._zs[t] : m._zs[t] = TLZ.series(m.M, t); };
const zCase = k => { const m = st.m; m._zc = m._zc || {}; return m._zc[k] !== undefined ? m._zc[k] : m._zc[k] = (m.hist ? TLZ.cases(m.M, m.hist.view.groups, k)[0] : null) || null; };
// v＝進場前的收盤、price＝進場價、aft＝進場後的收盤（虛線）
function zoneSvg(z, k, price, lab, aft, end) {
  const V = z.v.concat([price]), W = V.concat(aft || []), n = W.length, mx = Math.max(...W), mn = Math.min(...W), X = i => 12 + i * 312 / (n - 1), Y = v => 26 + (mx - v) / (mx - mn || 1) * 108, P = (A, o) => A.map((v, i) => X(i + o).toFixed(1) + ',' + Y(v).toFixed(1)).join(' '), pi = V.length - 1, T = (x, y, s, c, b) => { const a = x < 45 ? 'start' : x > 285 ? 'end' : 'middle'; return `<text x="${a === 'start' ? Math.max(4, x - 8) : a === 'end' ? Math.min(336, x + 10) : x}" y="${y}" font-size="13" text-anchor="${a}" fill="${c}" ${b ? 'font-weight="800" stroke="#fff" stroke-width="4" paint-order="stroke"' : ''}>${s}</text>`; };
  const px = X(pi), py = Y(price), wi = aft && aft.length ? aft.reduce((m, v, i) => (k === 'low' ? v > aft[m] : v < aft[m]) ? i : m, 0) : -1;
  return `<svg viewBox="0 0 340 172" class="zsv" role="img" aria-label="${lab} ${price}">${k === 'low' && z.lo * TLZ.LOW > mn ? `<rect x="8" y="${(Y(Math.min(mx, z.lo * TLZ.LOW))).toFixed(1)}" width="${(px - 4).toFixed(1)}" height="${Math.max(6, Y(Math.max(mn, z.lo)) - Y(Math.min(mx, z.lo * TLZ.LOW)) + 5).toFixed(1)}" fill="#fbd5d1"/>` : ''}
    ${aft && aft.length ? `<line x1="${px}" x2="${px}" y1="18" y2="150" stroke="#9aa1ad" stroke-dasharray="3 3"/>` : ''}<polyline points="${P(V, 0)}" fill="none" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>${aft && aft.length ? `<polyline points="${P([price].concat(aft), pi)}" fill="none" stroke="#c62828" stroke-width="2" stroke-dasharray="4 3" stroke-linejoin="round"/>` : ''}
    ${T(X(z.hiI), Math.max(13, Y(z.hi) - 7), '最高 ' + +z.hi.toFixed(1), '#444')}<circle cx="${px}" cy="${py}" r="6" fill="#c62828"/>${T(aft && aft.length ? Math.max(48, px - 44) : px, aft && aft.length ? (k === 'low' ? Math.min(152, py + 20) : py - 9) : py - 14, lab + ' ' + +price.toFixed(1), '#a01313', 1)}
    ${wi >= 0 ? `<circle cx="${X(pi + 1 + wi)}" cy="${Y(aft[wi])}" r="4" fill="#c62828"/>${T(Math.min(300, X(pi + 1 + wi)), k === 'low' ? Y(aft[wi]) - 9 : Math.min(152, Y(aft[wi]) + 17), (k === 'low' ? '最高 ' : '最低 ') + aft[wi], '#a01313')}` : ''}
    <text x="6" y="168" font-size="12" fill="#555">${sd(z.d[0])}</text>${aft && aft.length ? `<text x="${Math.min(px, 268)}" y="168" font-size="12" text-anchor="middle" fill="#555">${end[0]}</text><text x="336" y="168" font-size="12" text-anchor="end" fill="#555">${end[1]}</text>` : `<text x="336" y="168" font-size="12" text-anchor="end" fill="#555">${sd(z.d[z.d.length - 1])}</text>`}</svg>`;
}
// v1.9.12 本益比：過去四季 EPS；day＝當時（只用當時已公布的）
function peLine(t, price, day, dir) { const x = TLZ.pe(st.m.M, t, price, day); return x ? `<div class="pel"><b>${day ? '當時本益比' : '本益比'} ${x.v.toFixed(1)}</b>　10 年中位 ${x.med.toFixed(1)}<br>比過去 10 年 <b>${P0(x.pct)}</b> 的日子貴${dir ? `<small>估值看半年，不能當短線${dir === 'short' ? '放空' : '買進'}的理由</small>` : ''}</div>` : ''; }
function caseBox(k, noBtn) {   // 自己做過的同一種單：之後怎麼走、賠多少、當時怎麼想
  const o = zCase(k); if (!o) return ''; const a = TLZ.after(st.m.M, o), w = whyOf(o.d, o.t), say = w && (w.note.length > 60 ? w.note.slice(0, 60) + '…' : w.note || w.rs.join('、'));
  return `<div class="zcs"><b>你做過：${esc(o.n)} ${k === 'low' ? '放空' : '買進'} ${+o.price.toFixed(1)}</b>${dual(o.z, k, o.price, k === 'low' ? '放空' : '買進', a.c, [sd(o.d), sd(o.end)])}<div class="zls">${lotsTxt(o.q)} 張，賠 ${money(Math.abs(o.p))}</div>${peLine(o.t, o.price, o.d)}${say ? `<div class="zsay">當時我想：「${esc(say)}」</div>` : ''}${noBtn ? '' : `<button class="btn small" data-why="${o.d}|${o.t}">${say ? '✎ 改當時的想法' : '＋ 寫下當時的想法'}</button>`}</div>`;
}
const posTxt = z => `5 日位置：${z.pos5 == null ? '—' : z.pos5 > 1 ? '高過 5 日最高' : z.pos5 < 0 ? '低過 5 日最低' : Math.round(z.pos5 * 100) + '%（0% 最低、100% 最高）'}｜10 日線 ${z.m10.toFixed(1)} ${z.above ? '之上' : '之下'}`;
// v1.9.16 當天還能走多遠：和昨收比、離跌停和漲停多遠
function limTxt(t, p, d, dir) {
  const r = t === '0053' ? null : (d && refD(t, d)) || planBase(t); if (!r || !(p > 0)) return ''; const lu = TLA.limUp(r), ld = TLA.limDn(r), g = p / r - 1; if (p > lu + 0.001 || p < ld - 0.001) return `<div class="lmt ng"><b>超出當天漲跌停 ${ld}～${lu}，請檢查價格</b></div>`;
  const far = dir === 'short' ? g <= -0.04 : g >= 0.04, D = (1 - ld / p) * 100, U = (lu / p - 1) * 100;
  return `<div class="lmt"><span class="${far ? 'ng' : ''}">${Math.abs(g) < 0.0005 ? '和昨收一樣' : `比昨收${g < 0 ? '低' : '高'} <b>${Math.abs(g * 100).toFixed(1)}%</b>`}</span><span>離跌停 <b>${D.toFixed(1)}%</b></span><span>離漲停 <b>${U.toFixed(1)}%</b></span></div>${far ? `<div class="ng">已經${dir === 'short' ? '跌' : '漲'}了 4% 以上才${dir === 'short' ? '放空：再跌的空間變小，反彈的空間變大' : '買進：再漲的空間變小，拉回的空間變大'}</div>` : ''}`;
}
function zoneNote(it) {
  const f = st.form; if (!it.t || it.t === '0053' || it.act !== 'open' || !it.dir || (f && f.late && !it.live)) return ''; const s = zSer(it.t), p = +it.entry || (st.m.quotes[it.t] || {}).close, z = TLZ.at(s, p); if (!z) return ''; const k = TLZ.kind(z, it.dir, it.mode);
  const pe = it.pos ? '' : peLine(it.t, p, null, it.dir), sh = it.dir === 'short', gap = p / z.lo - 1;   // v1.9.16 不管有沒有警告，圖都攤開
  return `<div class="zbx ${k ? '' : 'calm'}"><div class="zh"><b>${N[it.t]}　${it.pos ? DIRN[it.dir] : `你要${sh ? '放空' : '買進'}${it.mode === 'over' ? '留倉' : ''}`}</b><b class="zt">${k === 'low' ? '在近期低點' : k ? '跌勢中的反彈' : `離 60 日最低 ${(gap * 100).toFixed(1)}%`}</b></div>${dual(z, k || (sh ? 'low' : 'none'), p, it.lab || (+it.entry ? '進場' : '收盤'))}${limTxt(it.t, p, it.d, it.dir)}<div><b>從 60 日高點跌 ${Math.round(-z.drop * 100)}%，${k === 'bounce' ? `5 天內已反彈 ${Math.round(z.up5 * 100)}%` : gap < 0 ? `已經低於 60 日最低 ${+z.lo.toFixed(1)}` : `離最低${k === 'low' ? '只差' : ''} ${(gap * 100).toFixed(1)}%`}</b></div><div class="muted">${posTxt(z)}</div>${pe}${k ? caseBox(k, it.live) : ''}</div>`;
}
function tgtNote(it) {
  if (!it.t || it.act !== 'open' || !+it.tgt) return ''; const p = planEntry(it), r = TLZ.target(zSer(it.t), p, +it.tgt, it.dir), sh = it.dir === 'short', gap = Math.abs(planStop(it) - p); if (!r) return ''; if (r.bad) return `<div class="szn bad">目標價要${sh ? '低' : '高'}於進場價</div>`;
  return `<div class="szn ${r.late ? 'bad' : ''}"><b>這段${sh ? '跌勢' : '漲勢'}已走 ${Math.round(r.done * 100)}%${r.late ? '，大半段已經走完' : ''}</b><br>從 ${+r.from.toFixed(1)} 到目標 ${+it.tgt}：還剩 ${+r.left.toFixed(1)} 元（${(r.leftPct * 100).toFixed(1)}%）｜停損 ${+gap.toFixed(1)} 元</div>`;
}
// 首頁：三檔趨勢圖＋灰色警戒區；標題直接寫出要小心的（v1.9.10）
const zoneRows = () => DL.STOCKS.map(t => { const s = zSer(t), r = TLZ.range(s), z = s && TLZ.at({ d: s.d.slice(0, -1), c: s.c.slice(0, -1) }, s.c[s.c.length - 1]); return { t, r, z, low: !!z && z.low, bo: !!z && z.bounce }; }).filter(x => x.z);
// v1.9.18 首頁標題下面的一句：有股票在低點區或反彈中才出現
function zoneWarn() { const R = zoneRows(), nm = A => A.map(x => N[x.t]).join('、'), L = R.filter(x => x.low), B = R.filter(x => x.bo); return (L.length ? `<div class="zwn">低點區，放空風險高：${nm(L)}</div>` : '') + (B.length ? `<div class="zwn">反彈中，別追買留倉：${nm(B)}</div>` : ''); }
// v1.9.20 手動更新收盤價：交易日台灣 16:00（越南 15:00）以後；need＝現在應該要有的那一天
// 四檔都要有才算最新（有幾檔先到時，m.last 已經是今天）
const lastPx = t => (st.m.quotes[t] || {}).day || '';
const closeState = () => { const m = st.m, n = TLM.nowTW(), d = n.slice(0, 10), hm = n.slice(11, 16), td = m.isTd(d), ok = !(td && hm >= '09:00' && hm < '16:00'), need = td && hm >= '16:00' ? d : prevTd(d), L = DL.TICKERS.filter(t => st.m.quotes[t]).map(t => [t, lastPx(t)]); return { ok, need, d, fresh: L.every(x => x[1] >= need), has: L.map(x => x[1]).sort()[0], miss: L.filter(x => x[1] < need).map(x => x[0]) }; };
// v1.9.26 顯示股價最後抓的時間（越南時間）；舊後端沒有就不顯示
function pxAtTxt() { const A = (st.data && st.data.pxAt) || {}, v = st.m.M.all.map(t => A[t]).filter(x => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x || '')).sort().pop(); if (!v) return ''; const d = v.slice(0, 10); return `<small class="clt">${d === st.m.today ? '' : sd(d) + ' '}越 ${tw2vn(v.slice(11, 16))} 抓</small>`; }
function closeBar() {
  const c = closeState(); return `<div class="clb"><span>資料到 <b>${sd(c.has)}</b>${pxAtTxt()}<br>${c.fresh ? '<b class="okt">✔ 最新</b>' : `<b class="ng">還沒有 ${sd(c.need)}${c.miss.length < st.m.M.all.length ? '：' + c.miss.map(t => N[t]).join('、') : ''}</b>`}</span><button class="btn ${c.ok && !c.fresh ? 'primary' : ''}" id="clNow" ${st.clBusy ? 'disabled' : ''}>${st.clBusy ? '抓取中…約 20 秒' : '更新收盤價'}</button></div>${c.ok || c.has >= c.d ? '' : '<div class="muted">今天的收盤價，越南 15:00 以後可以更新</div>'}`;
}
async function closeNow() {
  if (st.clBusy) return; const c = closeState(), again = () => { if ($('#clNow') && !$('#modal').hidden) zoneModal(); }; if (!c.ok) return toast(c.has >= c.d ? '今天的收盤價已經有了' : '收盤資料還沒出來，越南 15:00 以後再按');
  st.clBusy = true; again(); if (!$('#clNow')) toast(`正在抓 ${sd(c.need)} 的收盤價，約 20 秒`); let r;
  try { r = await api({ method: 'POST', body: { action: 'closenow' } }, 120000); } catch (e) { r = { ok: false, error: '沒有連上後端，請再按一次' }; }
  await load(true); st.clBusy = false; again(); if (st.err) return;   // load 失敗時它自己會說
  const z = closeState(); if (z.fresh && (r.ok || !c.fresh)) return toast(`✔ 收盤價已更新到 ${sd(z.has)}`);
  toast(r.ok ? `${z.miss.map(t => N[t]).join('、')}還抓不到 ${sd(z.need)} 的收盤價，晚一點再按` : /未知動作/.test(r.error) ? '後端還是舊版，請更新 Code.gs 並重新部署' : r.error);
}
// 右上角 ↻：重新讀取後還是沒有該有的收盤價，就順便請後端去抓
async function reload() { if (st.clBusy) return; await load(true); if (!st.err && st.m && closeState().ok && !closeState().fresh) closeNow(); }
// v1.9.22 前波低點那一行
function plLine(t) { const q = TLZ.prevLow(zSer(t)); return q ? `<div class="zpl ${q.broken ? 'ng' : ''}">${q.broken ? '已跌破' : ''}前波低點 <b>${+q.p.toFixed(1)}</b>（${sd(q.d)}）${q.broken ? `，低 ${(-q.gap * 100).toFixed(1)}%` : `，現價高 ${(q.gap * 100).toFixed(1)}%`}</div>` : ''; }
// v1.9.24 ±3% 試算：五檔一頁。價位預設現價（盤中用行情，否則最新收盤），昨收＝今天漲跌停的基準；扣手續費和交易稅，每張計
const P3T = (p, t) => t === '0053' ? (p < 50 ? 0.01 : 0.05) : p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5, p3r = (p, k) => { const t = P3T(p, k); return +(Math.round(p / t) * t).toFixed(2); };
const p3St = () => st.p3 || (st.p3 = { dt: true, px: {} });
function p3Base(t) { const m = st.m, k = st.mk, x = k && (k.rows || []).find(z => z.sym === DL.sym(t) && !z.error && z.time && z.time.slice(0, 10) === m.today && z.time.slice(11, 16) >= '09:00'), q = m.quotes[t] || {};
  return x ? { now: x.close, prev: x.prev, lim: x.prev, live: true } : { now: q.close, prev: q.day && q.day >= m.today ? (m.refOf(t, q.day) || q.close) : q.close, lim: q.close, live: false }; }
function p3Calc(t, p, ref, dt) {
  const L = 1000, disc = st.m.dOpt.disc, tax = t === '0053' ? DL.TAX_ETF : dt ? DL.TAX_DT : DL.TAX_STK, buy = p * L + DL.fee(p * L, disc), net = q => q * L - DL.fee(q * L, disc) - Math.floor(q * L * tax) - buy;
  let be = p3r(p, t); for (let i = 0; i < 400 && net(be) < 0; i++) be = +(be + P3T(be, t)).toFixed(2);
  const up = p3r(p * 1.03, t), dn = p3r(p * 0.97, t), lu = ref ? TLA.limUp(ref) : null, ld = ref ? TLA.limDn(ref) : null;
  return { up, dn, be, nu: net(up), nd: net(dn), xu: lu != null && up > lu + 1e-6, xd: ld != null && dn < ld - 1e-6, lu, ld };
}
function p3Rows() { const c = p3St(); return DL.TICKERS.map(t => { const b = p3Base(t), v = c.px[t] != null ? c.px[t] : b.now; if (!(v > 0)) return `<tr><td class="p3n">${N[t]}</td><td colspan="4" class="muted">沒有價格</td></tr>`; const r = p3Calc(t, +v, b.lim, c.dt), ch = c.px[t] != null && +c.px[t] !== +b.now;
  return `<tr><td class="p3n"><b>${N[t]}</b><small>昨收 ${b.prev != null ? +(+b.prev).toFixed(2) : '—'}</small></td><td><input class="p3i ${ch ? 'chg' : ''}" data-p3="${t}" type="number" inputmode="decimal" step="${P3T(+v, t)}" value="${+(+v).toFixed(2)}"></td>
    <td class="p3d"><b>${r.dn}</b><small>${r.xd ? '跌停到不了' : money(r.nd)}</small></td><td class="p3b">${r.be}</td><td class="p3u"><b>${r.up}</b><small>${r.xu ? '漲停到不了' : '+' + money(r.nu)}</small></td></tr>`; }).join(''); }
function p3Modal() {
  const c = p3St(), m = st.m, L = DL.TICKERS.some(t => p3Base(t).live);
  modal(`<div class="ch"><div class="big">±3% 試算</div><span class="muted">${L ? '盤中行情' : '收盤 ' + sd(m.last)}</span></div><div class="seg p3seg"><button class="btn small ${c.dt ? 'sel' : ''}" data-p3dt="1">當沖</button><button class="btn small ${c.dt ? '' : 'sel'}" data-p3dt="0">留倉</button></div>
    <table class="cmp p3t"><tr><th>股票</th><th>價位</th><th>−3%</th><th>兩平</th><th>+3%</th></tr><tbody id="p3b">${p3Rows()}</tbody></table>
    <div class="muted">做多：−3% 停損、+3% 停利；放空反過來。小字＝每張實際賺賠，已扣手續費（${+(m.dOpt.disc * 10).toFixed(1)} 折）和交易稅（${c.dt ? '當沖 0.15%' : '0.3%'}，0053 0.1%）；放空另有借券費沒算。兩平＝賣到這個價才不賠。價位改成你的成交價就重算</div>
    <button class="btn full" id="p3Re">全部回到現價</button><button class="btn full" data-close>關閉</button>`);
  const bind = () => $('#p3b').querySelectorAll('[data-p3]').forEach(i => i.onchange = () => { const v = +i.value; if (v > 0) c.px[i.dataset.p3] = v; else delete c.px[i.dataset.p3]; $('#p3b').innerHTML = p3Rows(); bind(); });
  bind(); document.querySelectorAll('[data-p3dt]').forEach(b => b.onclick = () => { c.dt = b.dataset.p3dt === '1'; p3Modal(); }); $('#p3Re').onclick = () => { c.px = {}; p3Modal(); };
}
function zoneModal() {
  const m = st.m, R = zoneRows(); if (!R.length) return toast('股價還沒讀到');
  const row = x => `<div class="zr"><div class="hl"><b>${N[x.t]}　${+x.z.price.toFixed(1)}</b>${x.r && x.r.broken ? '<b class="ztag">跌破下緣，區間失效</b>' : x.low ? '<b class="ztag">低點區</b>' : x.bo ? '<b class="ztag">反彈中</b>' : ''}</div>${plLine(x.t)}<div class="z60">${trendSvg(x.t, x.r, 60)}</div><div class="z20">${trendSvg(x.t, x.r, 20)}</div></div>`;
  modal(`<div class="big">股價位置圖</div>${closeBar()}${zwBtn}${R.map(row).join('')}<div class="muted">收盤 ${sd(m.last)}。灰色＝警戒區：靠近下緣 5% 不放空，靠近上緣 5% 不追買。上下緣用最近一次跌到底、又反彈 15% 以上的低點和高點；藍色虛線＝前波低點：最近一次的低點，之後反彈 5% 以上；跌破後改用 60 日最低。只是提醒，不代表一定會漲跌</div><button class="btn full" data-close>關閉</button>`);
  $('#clNow').onclick = closeNow;
}
// 違規率管制圖：用自己的交易算，不是股價
function violChart() {
  const E = judged().filter(e => e.d1).sort((a, b) => a.d0 < b.d0 ? -1 : 1).map(e => ({ d: e.d0, v: e.V.length > 0 })), c = TLZ.pchart(E); if (!c.pts) return fbox('pch', `違規率管制圖　${c.n}／20 筆`, `<div class="card tight"><div>滿 20 筆才開始畫，還差 <b>${c.need}</b> 筆。</div><div class="muted">每 10 筆算一次違規率，前 20 筆當基準</div></div>`);
  const n = c.pts.length, X = i => 40 + i * 280 / Math.max(1, n - 1), Y = r => 130 - r * 110, ln = (r, t, col) => `<line x1="36" x2="326" y1="${Y(r)}" y2="${Y(r)}" stroke="${col}" stroke-dasharray="5 4"/><text x="332" y="${Y(r) - 4}" font-size="12" text-anchor="end" fill="${col}">${t} ${P0(r)}</text>`, last = c.pts[n - 1];
  return fbox('pch', `違規率管制圖　最近 10 筆 ${P0(last.r)}`, `<div class="card tight"><svg viewBox="0 0 340 150" class="zsv" role="img" aria-label="最近違規率 ${P0(last.r)}">${ln(c.ucl, '上限', '#c62828')}${ln(c.p, '平均', '#555')}${c.lcl > 0 ? ln(c.lcl, '下限', '#1b8a4b') : ''}<polyline points="${c.pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p.r).toFixed(1)).join(' ')}" fill="none" stroke="#1f5fbf" stroke-width="2"/>${c.pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.r)}" r="5" fill="${p.r > c.ucl || p.r < c.lcl ? '#c62828' : '#1f5fbf'}"/>`).join('')}</svg><div class="muted">每一點是 10 筆交易。上下限用前 20 筆算；${last.r < c.p ? '最近比平均低' : last.r > c.p ? '最近比平均高' : '和平均一樣'}</div></div>`);
}
// ---------- v1.9.10 紀律：守則、09:30 檢查、臨時想下單、近 20 日交易點 ----------
const refD = (t, d) => { const m = st.m, r = m.refOf(t, d); return r != null ? r : d > m.last && prevTd(d) === m.last ? (m.quotes[t] || {}).close : null; };
const wonOn = d => { const p = prevTd(d); return DL.STOCKS.filter(t => dayPnl(p, t) > 0); };   // 前一個交易日賺錢的股票，這天不做
const nmL = A => A.map(t => N[t]).join('、');
const ruleStat = () => { const m = st.m, k = Object.keys(st.bars || {}).length; if (m._rs && m._rsk === k) return m._rs; m._rsk = k; const G = m.hist ? m.hist.view.groups : []; return m._rs = TLD.stats({ past: st.data.user.past, E: judged(), groups: G, hi: (t, d) => m.actx.px(t, d, 'h'), ref: refD, afterwin: afterAll(G), cmp: m.hist && m.hist.cmp, base: st.data.user.ruleBase, mix: mixD, cal: allTd() }); };
// 賺錢隔天又做同一檔（全部算，不管有沒有上警示榜）
function afterAll(G, sg) { const cal = allTd(), nx = {}, D = {}; cal.forEach((d, i) => { nx[d] = cal[i + 1]; }); G.filter(g => g.p).forEach(g => { const k = g.d + '|' + g.t; D[k] = (D[k] || 0) + g.p; }); const A = Object.keys(D).filter(k => D[k] * (sg || 1) > 0).map(k => D[nx[k.slice(0, 10)] + k.slice(10)]).filter(v => v != null); return { n: A.length, bad: A.filter(v => v < 0).length, p: A.reduce((a, v) => a + v, 0) }; }
const rate0 = z => `${z.n} 次賺 ${z.win} 次｜勝率 <b>${P0(z.win / z.n)}</b>｜<b>${w1(z.p)}</b>`, rate = z => rate0(z) + (z.n < 10 ? '（次數少）' : '');
function ruleLine(k) {
  const S = ruleStat(), z = S[k]; if (k === 'plan') return z.n >= 10 ? rate0(z) : `累積中：${z.n} 次`; if (k === 'mkt') return z ? '試行｜' + rate0(z) : '後端更新後出現'; if (k === 'flat') return z && z.n ? '試行｜' + rate0(z) : '試行｜匯入對帳單後出現';
  if (k === 'cond') return z ? `最大一筆賠 ${w1(z.act).slice(1)}，守 3% 約賠 ${w1(z.rule).slice(1)}` : '匯入對帳單後出現'; if (k === 'stop') return z ? `碰到停損的 ${z.n} 筆，都守住淨${z.net >= 0 ? '少賠' : '多賠'} <b>${w1(Math.abs(z.net)).slice(1)}</b>` : '匯入對帳單後出現';
  if (k === 'gap') { const g = gapHist(); return (z && z.n ? '我：' + rate0(z) + '<br>' : '') + (g ? `歷史 ${g.n} 次開盤空到收盤，賺的只有 <b>${P0(g.win / g.n)}</b>，平均 ${(g.avg * 100).toFixed(2)}%（未扣稅費）` : '試行'); }
  if (k === 'back' || k === 'rest') return z && z.n ? '試行｜' + rate0(z) : '試行｜還沒有紀錄';
  return !z || !z.n ? '還沒有紀錄' : rate0(z);
}
// v1.9.27 第 9 條的歷史：開盤比昨收跌 2%～9.5%，開盤空、收盤回補（三檔＋信昌電，有資料的）
function gapHist() { const m = st.m; if (m._gh) return m._gh; let n = 0, win = 0, s = 0; (m.M.all || []).filter(t => t !== '0053').forEach(t => { const S = m.M.s[t]; if (!S) return; const D = S.days; for (let i = 1; i < D.length; i++) { const pc = S.adj_c[D[i - 1]], o = S.adj_o[D[i]], c = S.adj_c[D[i]], g = o / pc - 1; if (!(g <= -0.02 && g > -0.095)) continue; n++; s += (o - c) / o; if (c < o) win++; } }); return m._gh = n ? { n, win, avg: s / n } : null; }
// 小註放在按鈕下面，早上唸的時候不擋
function ruleNotes() { const S = ruleStat(), few = TLD.RULES.map((r, i) => [r[0], i + 1]).filter(([k]) => ['early', 'afterwin', 'touch', 'mkt'].includes(k) && S[k] && S[k].n && S[k].n < 10).map(x => x[1]); return ['數字是沒守的時候。各條有重複的單，不能相加', few.length ? `次數少，不到 10 次：第 ${few.join('、')} 條` : '', '第 1 條：部分時間是估計的', '第 4 條：三檔碰過漲停 250 次，73.6% 收盤還是漲停', '第 5 條：算的是大盤漲 1% 還放空', '第 7 條：用 5 分 K 試算', S.flat && S.flat.n ? `第 8 條：算的是當沖。其他日子 ${S.flatO.n} 次賺 ${S.flatO.win} 次，${w1(S.flatO.p)}。12/29 開始算` : ''].filter(Boolean).map(x => `<div>${x}</div>`).join(''); }
const dailyOf = d => (st.data.user.daily || []).find(x => x.date === d) || {}, vowRead = d => flag('vow') === d || !!dailyOf(d).read;
const condOk = d => { const C = (st.m.checks || []).filter(c => c.date === d && c.st !== 'none'); const t = condT()[d]; if (t) { const F = st.m.dAct.fills.filter(f => f.date === d && !f.blocked && f.status !== 'exit' && f.status !== 'old').map(f => String(f.time).slice(0, 5)).filter(Boolean).sort(); return !F.length || F[0] <= t; } return (d !== TLD.FROM && !!dailyOf(d).cond) || (C.length > 0 && C.every(c => c.st)); };
const daily = (d, k) => { const U = st.data.user; if (Array.isArray(U.daily)) { const x = U.daily.find(z => z.date === d); if (x) x[k] = true; else U.daily.push({ date: d, [k]: true }); } api({ method: 'POST', body: { action: 'daily', date: d, k } }).catch(() => {}); };
function vowDays() { const m = st.m, t = m.today, A = []; let d = TLD.FROM; for (let i = 0; i < 400 && d <= t; i++) { if (m.isTd(d) && (d < t || m.hm > '13:30')) A.push(TLD.dayScore(d, judged(), condOk(d), restOn(d))); d = new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10); } return A; }
function rules() {
  const m = st.m, D = flowNow().D, wk = '日一二三四五六'[new Date(D + 'T12:00:00Z').getUTCDay()], won = wonOn(D), rd = vowRead(D), S = vowDays(), L = S[S.length - 1], T = TLD.trial(judged()), RL = TLD.RULES.filter(r => r[0] === 'flat' || TLD.rulesOf(D).includes(r)), cp = RL.length > 8, nm = k => RL.findIndex(r => r[0] === k) + 1;   // v1.9.27 超過 8 條：守則只留條文（一頁唸完），紀錄收在下面
  return `<div class="card vow"><div class="ch"><b>我的交易守則</b><span class="muted">${sd(D)}（${wk}）</span></div>${won.length ? `<div class="vno one">今天不做：${nmL(won)}<small>昨天賺錢</small></div>` : ''}
    ${RL.map((r, i) => `<div class="vr"><i>${i + 1}</i><div><b>${r[1]}</b>${r[2] && r[0] !== 'mkt' ? `<small>（${r[2]}）</small>` : ''}${cp ? '' : `<span>${ruleLine(r[0])}</span>`}</div></div>`).join('')}
    <div class="vq">寧可錯過一次獲利，也不要重複一次重大虧損</div>${rd ? `<div class="fend">✔ ${sd(D)} 已經唸過</div><button class="btn full" data-go="home">去首頁 ›</button>` : '<button class="btn primary full" id="vowOk">我唸完了</button>'}
    <div class="muted vnt">${ruleNotes()}</div></div>${cp ? fbox('vst', '每一條沒守的時候', `<div class="card tight vow vst">${RL.map((r, i) => `<div class="vr"><i>${i + 1}</i><div><span>${ruleLine(r[0])}</span></div></div>`).join('')}</div>`) : ''}
    <div class="two"><div class="card"><div class="muted">3% 停損試用</div><div class="vn">${Math.min(T.n, 10)}／10</div><div>當沖 ${T.day}｜留倉 ${T.over}</div><div class="${T.bad ? 'ng' : 'muted'}">破例 ${T.bad} 次</div></div>
    <div class="card"><div class="muted">${L ? sd(L.d) + ' 收盤後' : '收盤後'}</div><div class="vn">守了 ${L ? `${L.ok}／${L.of}` : `—／${RL.length}`}</div><div>連續全守 ${TLD.streak(S)} 天</div><div class="${L && L.bad ? 'ng' : 'muted'}">${!L ? `${sd(TLD.FROM)} 開始記` : L.bad ? '沒守：第 ' + RL.filter(r => L.R[r[0]] === false).map(r => nm(r[0])).join('、') + ' 條' : L.unk ? `第 ${RL.filter(r => L.R[r[0]] == null).map(r => nm(r[0])).join('、')} 條還沒資料` : L.n ? '' : '沒有交易'}</div></div></div>
    ${T.bad ? `<div class="card warn"><b>已經破例：照約定，今天就請券商調降當沖額度</b>${T.B.map(e => `<div>${sd(e.d0)} ${N[e.t]}：${[e.obey === false ? '碰停損沒出場' : '', e.tu === true ? '碰過漲停還放空' : ''].filter(Boolean).join('、')}</div>`).join('')}</div>` : ''}
    ${holdDays().length ? `<div class="card"><b>怕錯過，但忍住了 ${holdDays().length} 天</b><div class="muted">最近：${holdDays().slice(-5).map(sd).join('、')}</div></div>` : ''}${repeatCard()}${reasonCard()}${soxCard()}${fbox('rbc', 'B、C 組和 AI 審查', rulesBC())}`;
}
// v1.9.15 同一種錯，這個月和上個月各幾次
function repeatCard() {
  const R = TLD.repeat(judged(), Object.keys(TLX.VT), st.m.today), mo = x => +x.slice(5) + ' 月', from = st.m.runStart, no = R.p < from.slice(0, 7); if (!R.L.length) return '';
  return `<div class="card"><b>同一種錯，犯了幾次</b><table class="cmp"><tr><th></th><th>${mo(R.p)}</th><th>${mo(R.m)}</th></tr>${R.L.map(x => `<tr><td>${TLX.VT[x.k]}</td><td>${no ? '—' : x.prev}</td><td class="${x.now ? 'ng' : ''}"><b>${x.now}</b></td></tr>`).join('')}</table><div class="muted">只算 App 記錄的成交${no ? `，${sd(from)} 才開始記` : ''}</div></div>`;
}
// v1.9.15 多空不明：前一晚費半漲跌不到 1.5%。true／false／null（還不知道）
const soxD = d => { const s = st.m.sig; return s && s.soxOf ? s.soxOf(d) : null; }, mixD = d => TLP.mixed(soxD(d));
const mixStat = () => { const S = ruleStat(), z = S.flat, o = S.flatO; return z && z.n ? `這種日子當沖 ${z.n} 次賺 ${z.win} 次，<b>${w1(z.p)}</b>${o.n ? `<br>其他日子 ${o.n} 次賺 ${o.win} 次，${w1(o.p)}` : ''}` : ''; };
const dayItems = d => { const p = st.m.plansBy[d]; return p ? (p.items || []).filter(x => x.act === 'open' && x.mode === 'day') : []; };
// 開盤前到收盤：多空不明就寫在首頁最上面，連同計畫裡的當沖
// v1.9.27 第 11 條：連續 3 天虧損，今天不交易（越南 05:30～13:30 放在首頁最上面）
function restCard() { const m = st.m, d = m.today; if (!m.isTd(d) || m.hm < '05:30' || m.hm > '13:30' || !restOn(d)) return ''; const P = allTd().filter(x => x < d).slice(-3); return `<div class="card warn mixc"><b>連續 3 天虧損，今天不交易</b><div>${P.map(x => `${sd(x)} ${w1(dayTot(x))}`).join('、')}<br>今天只看盤、記錄想法，不下單。第 11 條（試行）</div></div>`; }
function mixCard() {
  const m = st.m, d = m.today; if (!m.isTd(d) || m.hm < '05:30' || m.hm > '13:30' || mixD(d) !== true) return ''; const I = dayItems(d);
  return `<div class="card warn mixc"><b>多空不明，今天不當沖</b><div>昨晚費半 ${pct(soxD(d), 2)}，漲跌不到 1.5%。放空、買進都不做</div>${I.length ? `<div class="ng"><b>計畫裡的當沖取消：${I.map(x => N[x.t] + DIRN[x.dir]).join('、')}</b></div>` : ''}${mixStat() ? `<div class="muted">${mixStat()}</div>` : ''}</div>`;
}
// 寫計畫時：選了當沖才出現
function mixNote(d, f) {
  if (f.late || f.none || !f.items.some(x => x.act === 'open' && x.mode === 'day')) return ''; const v = mixD(d);
  if (v == null) return `<div class="muted">${d > st.m.today ? '明早' : '今天'}越南 06:05 後看首頁：費半漲跌不到 1.5%，就不當沖</div>`;
  return v ? `<div class="szn bad"><b>多空不明：昨晚費半 ${pct(soxD(d), 2)}，不到 1.5%</b><br>第 8 條：當沖不放空也不買進。做了算違規${mixStat() ? `<br><small>${mixStat()}</small>` : ''}</div>` : `<div class="szn"><b>昨晚費半 ${pct(soxD(d), 2)}，方向清楚</b></div>`;
}
// v1.9.15 連兩天 U：放空常先碰到停損；買進要看大盤開高還是開低
const uOn = (t, d) => { const g = st.m.sig; return !!(t && g.pat[t] && g.pat[t].bowl >= 2 && st.m.last === prevTd(d)); };
function uNote(it, d) {
  const u = st.m.sig.u; if (!it.t || it.act !== 'open' || !u || !u.all.n || !uOn(it.t, d)) return ''; const h = `${N[it.t]}連 ${st.m.sig.pat[it.t].bowl} 天 ${ico('bowl')}`;
  return it.dir === 'short' ? `<div class="szn bad"><b>${h}，放空要小心</b><br>過去 ${u.all.n} 次，第三天放空 <b>${P0(u.all.stop)}</b> 碰到 3% 停損<br><small>${u.ctl == null ? '' : `波動差不多的日子 ${P0(u.ctl)}。`}大盤開低也有 ${P0(u.dn.stop)}。不擋單</small></div>`
    : `<div class="szn"><b>${h}，要看大盤</b><br>收漲機率：大盤開高 <b>${P0(u.up.cc)}</b>、開低 <b>${P0(u.dn.cc)}</b><br><small>開盤後再漲只有 ${P0(u.all.oc)}，不要開盤追高</small></div>`;
}
// 盤中大盤和個股：用市場頁的行情（可能延遲約 20 分鐘）
function live() {
  const m = st.m, k = st.mk; if (!k) return null; const g = s => { const x = (k.rows || []).find(z => z.sym === s); return x && !x.error && x.time && x.time.slice(0, 10) === m.today && x.time.slice(11, 16) >= '09:00' ? x : null; }, a = g('0053.TW'), b = g('^TWII'), T = {}; DL.STOCKS.forEach(t => { T[t] = g(DL.sym(t)); });
  if (!a && !b) return null; const V = [a, b].filter(Boolean).map(x => x.chg); return { a, b, T, up: V.some(v => v >= 0.01), dn: V.some(v => v <= -0.01), time: (a || b).time.slice(11, 16) };
}
const tuAll = () => { try { const x = JSON.parse(flag('tu') || '{}'); return x.d === st.m.today ? x.u : {}; } catch (e) { return {}; } };
const tuOf = t => { const L = live(), x = L && L.T[t]; return x && x.hi && x.prev && x.hi >= TLA.limUp(x.prev) - 0.001 ? 'y' : tuAll()[t] || ''; };
const touchTxt = () => { const z = ruleStat().touch; return z && z.n ? `你做過：放空當天碰過漲停 ${z.n} 次，賺 ${z.win} 賠 ${z.n - z.win}，合計 ${w1(z.p)}` : ''; };
const inHours = () => { const m = st.m; return m.isTd(m.today) && m.hm >= '09:30' && m.hm <= '13:30'; };
const mktTxt = L => `0053 ${L.a ? pct(L.a.chg, 1) : '—'}｜加權 ${L.b ? pct(L.b.chg, 1) : '—'}`;
function gateCard() {
  if (!inHours()) return ''; const m = st.m, L = live(), won = wonOn(m.today), rs = ruleStat().rs, any = DL.STOCKS.some(t => tuOf(t) === 'y');
  return `<div class="card gate9"><div class="ch"><b>09:30 檢查</b><span class="muted">${L ? '行情 台 ' + L.time : st.mkLoading ? '讀取中…' : '還沒有今天的行情'}</span></div>
    ${tenNote()}<div class="g9w"><b>時間到了，也可以不下單</b>${st.data.user.oneLine ? `<small>${esc(st.data.user.oneLine)}</small>` : ''}</div>
    ${L ? `<div>${mktTxt(L)}</div>${L.up ? '<div class="ng"><b>大盤漲 1% 以上：今天不放空</b></div>' : ''}${L.dn ? '<div class="ng"><b>大盤跌 1% 以上：今天不買進</b></div>' : ''}` : ''}<div class="g9h">今天碰過漲停嗎？</div>
    ${DL.STOCKS.map(t => { const x = L && L.T[t], u = tuOf(t), str = x && L.a && x.chg > L.a.chg; return `<div class="g9"><div class="hl"><b>${N[t]}${x ? ` <span class="${cls(x.chg)}">${pct(x.chg, 1)}</span>` : ''}</b><span>${['n', 'y'].map(v => `<button class="btn small ${u === v ? 'sel' : ''}" data-tu="${t}|${v}">${v === 'n' ? '沒有' : '碰過'}</button>`).join('')}</span></div>${won.includes(t) ? '<div class="ng">昨天賺錢，今天不做</div>' : ''}${u === 'y' ? '<div class="ng"><b>整天不放空，打開了也不放空</b></div>' : str ? '<div class="ng">比 0053 強：別放空（提醒）</div>' : ''}</div>`; }).join('')}
    ${any ? `<div class="szn bad">${touchTxt()}</div>` : ''}${rs ? `<div class="muted">09:30 時比 0053 強還放空：${rate(rs.strong)}</div>` : ''}<div class="foot"><span class="muted">行情可能慢 20 分鐘，碰過漲停請自己看</span><button class="btn small" id="g9r">更新</button></div></div>`;
}
function gateAuto() { const m = st.m; if (!m || !['home', 'calc'].includes(st.page) || !(inHours() || (m.isTd(m.today) && m.hm >= '09:00' && m.hm <= '13:30' && posList(m.today).length)) || st.data.offline || st.mkLoading || Date.now() - (st.gAt || 0) < 3e5) return; st.gAt = Date.now(); loadMarket(true, true); }
// 臨時想下單：符合哪一條就打 ✘
function tmpHits(c) {
  const m = st.m, d = m.orderDay, won = wonOn(d), H = [], L = live(), p = m.plansBy[d], s = c.t && c.t !== '0053' ? zSer(c.t) : null, z = s && TLZ.at(s, +c.entry || (m.quotes[c.t] || {}).close), k = z && TLZ.kind(z, c.dir, c.mode);
  if (c.t ? won.includes(c.t) : won.length) H.push(['won', `昨天賺錢，今天不做：${c.t ? N[c.t] : nmL(won)}`]);
  if (c.t && c.dir && !(p && !p.late && (p.items || []).some(x => x.t === c.t && x.act === 'open' && x.dir === c.dir))) H.push(['plan', '沒寫在計畫裡']);
  if (c.mode !== 'over' && mixD(d) === true) H.push(['flat', `多空不明，不當沖（昨晚費半 ${pct(soxD(d), 2)}）`]);
  { const a = c.t && c.dir === 'short' && d === m.today && amOf(c.t); if (a && a.bad) H.push(['ten', `10:00 檢查：已彈回 09:20 之上（${+a.p920.toFixed(1)} → ${+a.now.toFixed(1)}），不放空`]); }
  if (k) H.push(['zone', k === 'low' ? '在近期低點，放空風險高' : '跌勢中的反彈，別追買留倉']);
  if (L && d === m.today) { if (L.up && c.dir !== 'long') H.push(['mkt', `大盤漲 1% 以上，不放空（${mktTxt(L)}）`]); if (L.dn && c.dir !== 'short') H.push(['mkt', `大盤跌 1% 以上，不買進（${mktTxt(L)}）`]); const x = c.t && L.T[c.t]; if (c.dir === 'short' && x && L.a && x.chg > L.a.chg) H.push(['rs', `個股比 0053 強（${pct(x.chg, 1)}），別放空`]); }
  return H;
}
const tmpBox = () => { const H = tmpHits(st.cf), L = live(); return `<div class="tmpq">盤中臨時看到的理由，<br>再好都不能蓋過前一晚寫好的規則</div>${H.map(x => `<div class="tmpx">✘ ${x[1]}</div>`).join('')}${!L && inHours() ? '<div class="muted">？ 大盤還沒有今天的行情，請自己看 0053 和加權有沒有超過 ±1%</div>' : ''}`; };
// 近 20 日交易點：紅＝賺，綠＝賠；有編號的是可以避免的虧損
function markList() {
  const m = st.m, h = m.hist, D = allTd().filter(d => d <= m.today).slice(-20), J = judged(), avg = A => { const q = A.reduce((a, r) => a + r.q, 0); return q ? A.reduce((a, r) => a + r.p * r.q, 0) / q : null; };
  const L = h.view.groups.filter(g => g.d >= D[0] && DL.STOCKS.includes(g.t) && g.p).map(g => { let d = g.d, price = null, cost = 0, over = false; const af = h.after && h.after.list.includes(g);
    if (g.lots && g.lots.length) { d = g.lots.map(l => l.d).sort()[0]; price = avg(g.lots); cost = g.lots.reduce((a, l) => a + l.p * l.q, 0); over = true; }
    else if (af) { const e = J.find(x => x.t === g.t && x.d1 === g.d && (x.dir === 'short') === (g.dir === 'S')); if (e) { d = e.d0; price = e.pin; cost = e.pin * e.q; over = e.d0 !== e.d1; } else { const F = m.loss.all.fills.filter(f => f.date === g.d && f.t === g.t).map(f => ({ p: +f.price, q: +f.shares })); price = avg(F); cost = F.reduce((a, f) => a + f.p * f.q, 0) - g.p; over = true; const a = g.cat === '現股' ? '普通' : g.cat, B0 = h.rows.filter(r => r.t === g.t && r.k.slice(0, 2) === a && !r.forced && /買/.test(r.k) === (g.dir !== 'S')).slice(-3), l = B0.length && B0[B0.length - 1].d; if (l) { const Z = B0.filter(r => r.d === l); d = l; price = avg(Z); } } }   // App 開始前買的：用對帳單最後一次買進的日期和價格
    else { const R = rowsOf(g), E = R.filter(r => /賣/.test(r.k) === (g.dir !== 'L')); price = avg(E.length ? E : R); }
    return { d, end: g.d, t: g.t, dir: g.dir, price, p: g.p, over, cost, prevWin: dayPnl(prevTd(d), g.t) > 0 }; }).filter(x => x.price);
  const G = {}; L.forEach(x => { const k = x.d + '|' + x.t + '|' + x.dir, o = G[k]; if (!o) { G[k] = { ...x, w: x.cost || 1 }; return; } const w = x.cost || 1; o.price = (o.price * o.w + x.price * w) / (o.w + w); o.w += w; o.p += x.p; o.cost += x.cost; o.over = o.over || x.over; });   // 同一天、同一檔、同方向合成一筆
  return { D, L: TLD.marks(Object.values(G), { ref: refD, hi: (t, d) => m.actx.px(t, d, 'h') }) };
}
const MK = ['', '賺錢隔天', '貼近漲停放空', '留倉沒停損'], CN = ['', '①', '②', '③'];
function markCard() {
  const m = st.m; if (!m.hist) return ''; const { D, L } = markList(); if (!L.length) return ''; const s = A => A.reduce((a, x) => a + x.p, 0), B = L.filter(x => x.T.length), W = L.filter(x => x.p > 0);
  const one = t => { const A = L.filter(x => x.t === t); if (!A.length) return ''; const S = m.M.s[t], C = D.map((d, i) => [i, S.native_c[d]]).filter(x => x[1] > 0), P = A.filter(x => D.includes(x.d)), V = C.map(x => x[1]).concat(P.map(x => x.price)), hi = Math.max(...V), lo = Math.min(...V), X = i => 14 + i * 312 / 19, Y = v => 20 + (hi - v) / (hi - lo || 1) * 100;
    return `<div class="hl"><b>${N[t]}</b><b class="${ng(s(A))}">${w1(s(A))}</b></div><svg viewBox="0 0 340 146" class="zsv" role="img" aria-label="${N[t]} 近 20 日交易點">${`<polyline points="${C.map(x => X(x[0]).toFixed(1) + ',' + Y(x[1]).toFixed(1)).join(' ')}" fill="none" stroke="#9aa1ad" stroke-width="2"/>`}${P.sort((a, b) => a.T.length - b.T.length).map(x => { const a = X(D.indexOf(x.d)).toFixed(1), b = Y(x.price); return x.T.length ? `<circle cx="${a}" cy="${b.toFixed(1)}" r="9.5" fill="#0a7f32" stroke="#fff"/><text x="${a}" y="${(b + 4.5).toFixed(1)}" font-size="13" font-weight="800" text-anchor="middle" fill="#fff">${x.T[0]}</text>` : `<circle cx="${a}" cy="${b.toFixed(1)}" r="5" fill="${x.p > 0 ? '#d02525' : '#0a7f32'}" stroke="#fff"/>`; }).join('')}<text x="6" y="142" font-size="12" fill="#555">${sd(D[0])}</text><text x="336" y="142" font-size="12" text-anchor="end" fill="#555">${sd(D[D.length - 1])}</text></svg>`; };
  return fbox('mark', `近 20 日交易點：可以避免的虧損 <b class="ng">${w1(s(B))}</b>`, `<div class="card tight"><div>${sd(D[0])}～${sd(D[D.length - 1])}：${L.length} 筆，賺 ${W.length}、賠 ${L.length - W.length}，合計 ${w1(s(L))}</div><div class="mkl"><span><i class="r"></i>賺</span><span><i class="g"></i>賠</span>${[1, 2, 3].map(i => `<span>${CN[i]} ${MK[i]}</span>`).join('')}</div>${DL.STOCKS.map(one).join('')}
    ${B.length ? `<b>可以避免的 ${B.length} 筆</b>${B.sort((a, b) => a.p - b.p).map(x => `<div class="hl"><span>${sd(x.d)} ${N[x.t]} ${x.T.map(i => CN[i]).join('')}</span><b class="ng">${w1(x.p)}</b></div>`).join('')}` : ''}<div class="muted">點的位置是進場日和進場價。同一天同一檔合成一筆，每天自動更新</div></div>`, false);
}
// 每月檢討四個指標：守紀律和沒守的兩邊都看
function monthlyCard() {
  const M = TLD.monthly(judged()); if (!M.length) return ''; const r = z => z.n ? `${z.n} 筆｜勝率 ${P0(z.win / z.n)}｜${w1(z.p)}` : '0 筆';
  return `<div class="card tight"><b>每月檢討</b>${M.slice(0, st.moAll ? 12 : 2).map(x => `<div class="mo"><b>${x.m.replace('-', '/')}</b><div class="grid2"><div><span>紀律遵守率</span><b>${P0(x.keep)}</b></div><div><span>臨時下單</span><b>${x.tmp} 次</b></div><div><span>違反紀律累計</span><b class="${ng(x.V.p)}">${w1(x.V.p) || '0'}</b></div><div><span>單筆最大虧損</span><b class="ng">${x.worst ? w1(x.worst.pnl) : '沒有'}</b></div></div><div>守紀律：${r(x.K)}</div><div>沒守：${r(x.V)}</div>${x.V.p > 0 ? '<div class="luck">沒守還賺，是運氣，不是方法對</div>' : ''}</div>`).join('')}<div class="muted">只算 App 記錄的成交，沒走勢的不判斷停損。20 筆以上再比較兩邊</div></div>`;
}
const zwBtn = '<div class="zw"><button data-zw="20">20 日</button><button data-zw="60">60 日</button></div>';
function dual(z, k, p, lab, aft, end) { const v = z.v.slice(-20), d = z.d.slice(-20), hi = Math.max(...v), z2 = { ...z, v, d, hi, hiI: v.indexOf(hi) }; return `${aft ? '' : zwBtn}<div class="z60">${zoneSvg(z, k, p, lab, aft, end)}</div><div class="z20">${zoneSvg(z2, k, p, lab, aft, end)}</div>`; }
// 趨勢圖＋灰色警戒區：下緣 5% 內不放空、上緣 5% 內不追買
function trendSvg(t, r, n) {
  const s = zSer(t), v = s.c.slice(-n), d = s.d.slice(-n), all = s.c.slice(-60), lo = r && !r.broken ? r.lo : Math.min(...all), hi = r ? r.hi : Math.max(...all), p = v[v.length - 1], pl = TLZ.prevLow(s), mx = Math.max(hi, ...v), mn = Math.min(lo, ...v, pl ? pl.p : Infinity), X = i => 10 + i * 316 / (n - 1), Y = q => 16 + (mx - q) / (mx - mn || 1) * 120, box = (a, b, f) => `<rect x="4" width="332" y="${Y(a).toFixed(1)}" height="${Math.max(5, Y(b) - Y(a)).toFixed(1)}" fill="${f}"/>`, L = Math.min(lo * 1.05, hi), H = Math.max(hi * 0.95, L), py = Y(p), T = (y, w) => `<text x="8" y="${y.toFixed(1)}" font-size="12.5" font-weight="700" fill="#444" stroke="#fff" stroke-width="3" paint-order="stroke">${w}</text>`;
  return `<svg viewBox="0 0 340 168" class="zsv" role="img" aria-label="${N[t]} 近 ${n} 日，現在 ${p}">${box(H, L, '#f3f7fd')}${box(hi, H, '#d3d6dc')}${box(L, lo, '#d3d6dc')}<polyline points="${v.map((q, i) => X(i).toFixed(1) + ',' + Y(q).toFixed(1)).join(' ')}" fill="none" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>${T(Y(H) - 3, `不追買 ${+H.toFixed(1)}～${+hi.toFixed(1)}`)}${T(Y(lo) - 3, `不放空 ${+lo.toFixed(1)}～${+L.toFixed(1)}`)}${pl ? `<line x1="4" x2="336" y1="${Y(pl.p).toFixed(1)}" y2="${Y(pl.p).toFixed(1)}" stroke="#1f5fbf" stroke-width="1.8" stroke-dasharray="7 4"/><text x="${(X(v.length - 1) - 16).toFixed(1)}" y="${(Y(pl.p) + (py <= Y(pl.p) ? 16 : -5)).toFixed(1)}" font-size="12.5" font-weight="800" text-anchor="end" fill="#1f5fbf" stroke="#fff" stroke-width="3" paint-order="stroke">前波低點 ${+pl.p.toFixed(1)}</text>` : ''}<circle cx="${X(v.length - 1)}" cy="${py.toFixed(1)}" r="6" fill="#c62828" stroke="#fff"/><text x="${X(v.length - 1) - 10}" y="${(py < 34 ? py + 20 : py - 9).toFixed(1)}" font-size="14" font-weight="800" text-anchor="end" fill="#a01313" stroke="#fff" stroke-width="4" paint-order="stroke">${+p.toFixed(1)}</text><text x="6" y="164" font-size="12" fill="#555">${sd(d[0])}</text><text x="336" y="164" font-size="12" text-anchor="end" fill="#555">${sd(d[d.length - 1])}</text></svg>`;
}
function bindDisc() {
  const v = $('#vowOk'); if (v) v.onclick = () => { const D = flowNow().D; flag('vow', D); daily(D, 'read'); go('home'); };
  document.querySelectorAll('[data-tu]').forEach(b => b.onclick = () => { const [t, x] = b.dataset.tu.split('|'); flag('tu', JSON.stringify({ d: st.m.today, u: { ...tuAll(), [t]: x } })); render(); });
  bindPos(); { const z = $('#zoneBtn'); if (z) z.onclick = zoneModal; const p = $('#p3Btn'); if (p) p.onclick = p3Modal; }
  const r = $('#g9r'); if (r) r.onclick = () => { st.gAt = Date.now(); loadMarket(true); };
  document.querySelectorAll('[data-eight]').forEach(b => b.onclick = () => { flag('eight', '1'); st.fOpen = { ...(st.fOpen || {}), sox6: true }; go('rules'); });
  document.querySelectorAll('[data-bc]').forEach(b => b.onclick = () => { st.fOpen = { ...(st.fOpen || {}), rbc: true }; go('rules'); });
}
const zwSet = n => document.body.classList.toggle('zw20', n === '20');
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-zw]'); if (b) { flag('zw', b.dataset.zw); zwSet(b.dataset.zw); } });
// ---------- ① 首頁 ----------
function home() {
  const m = st.m, md = d => d.slice(5).replace('-', '/');
  const add = (d, mo) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + mo, +d.slice(8, 10))).toISOString().slice(0, 10);
  const prevDay = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - 864e5).toISOString().slice(0, 10);
  const ms = [['試跑', `${md(m.cfg.trialStart || m.runStart)}–${md(prevDay(m.start))}`, m.cfg.trialStart || m.runStart], ['正式起跑', m.start.replace(/-/g, '/'), m.start],
    ['首次檢討', add(m.start, 3).replace(/-/g, '/'), add(m.start, 3)], ['半年檢討', add(m.start, 6).replace(/-/g, '/'), add(m.start, 6)]];
  const cur = ms.reduce((k, x, i) => m.today >= x[2] ? i : k, 0);
  const timeline = `<div class="card hero"><div class="tl">${ms.map((x, i) => `<div class="tl-i ${i < cur ? 'done' : i === cur ? 'cur' : ''}"><i></i><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div></div>`;
  const p = m.pdca, dayN = m.started ? m.tdays.length : 0, nFill = m.dAct.fills.filter(f => !f.blocked).length;
  const tiles = [['交易日', dayN + ' 天'], ['AI 審查', m.reviews.length + ' 次'], ['實際成交', nFill + ' 筆'], ['實際−計畫', p ? `<span class="${cls(p.gap)}">${money(p.gap)}</span>` : '—']];
  const disc = `<div class="card"><div class="ch"><b>◎ 紀律實驗進度</b><span class="muted">${m.phase === '試跑' ? '試跑' : '正式'}第 ${dayN} 天</span></div>
    <div class="tiles">${tiles.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    ${p ? `<div class="muted">當沖 ${p.dayTrade.n}｜違規 ${judged().filter(e => e.V.length).length}｜未填計畫 ${p.acts.missed}｜跌破停損 ${p.breaches}</div>` : ''}</div>`;
  const badge = { A: '#7b3fd6', Ap: '#9b6be0', B: '#1f5fbf', C: '#1b8a4b', D: '#e8780c', DP: '#f0a04b' };
  const dRow = (k, label, L) => `<div class="acc"><span class="bd" style="background:${badge[k]}">D</span><span class="nm">${label}</span><span class="nv ${cls(L.pnl)}">${L.pnl >= 0 ? '+' : ''}${money(L.pnl)}</span><span class="rt ${cls(L.ret)}">${L.maxInvested ? pct(L.ret) : '—'}</span></div>`;
  const accts = `<div class="card"><div class="ch"><b>▤ 帳戶總覽</b><span class="muted">A～C 淨值｜D 損益</span></div>
    ${m.acc.map(a => `<div class="acc"><span class="bd" style="background:${badge[a.k]}">${a.k === 'Ap' ? "A'" : a.k}</span><span class="nm">${a.name.split('　')[1]}</span><span class="nv">${money(a.nav)}</span><span class="rt ${cls(a.ret)}">${pct(a.ret)}</span></div>`).join('')}
    ${m.missing.length ? `<div class="limnote up"><b>缺股價：${m.missing.slice(0, 4).map(x => N[x.t] + ' ' + x.d.slice(5).replace('-', '/')).join('、')}${m.missing.length > 4 ? ` 等 ${m.missing.length} 筆` : ''}</b><br>${m.acc.some(a => isNaN(a.nav)) ? 'A～C 組暫時算不出來。' : 'A～C 組先用前一天收盤價代替。'}後端每天台灣 14:40、18:10 會自動再補</div>` : ''}
    ${dRow('DP', '開盤前計畫', m.dPlan)}${dRow('D', '真實成交', m.dAct)}
    <div class="muted">D 組本金不限：報酬率＝損益 ÷ 最大同時投入金額</div>
    ${m.revealed ? '' : '<div class="muted">B、C 今天的訊號在你送出計畫後才揭曉</div>'}</div>`;
  const tasks = [];
  for (const e of epsDue()) tasks.push([false, e, `<button class="btn small" data-go="pdca">輸入</button>`]);
  for (const o of m.dAct.open) if (o.dir === 'long' && m.limitLast[o.t] === 'up') tasks.unshift(['info', `持股 ${N[o.t]} 收漲停：歷史上隔天開盤賣平均比漲停價多 +1.9%、收盤賣 +1.4%（188 次，只是參考）`, '']);
  for (const o of m.dAct.open) if (o.breach) tasks.unshift(['bad', `${N[o.t]} ${DIRN[o.dir]} 收盤 ${o.close} 已${o.dir === 'long' ? '跌破' : '漲破'}停損 ${o.stop.toFixed(1)}：隔天開盤出場，不等反彈`, `<button class="btn small primary" data-go="decide">去填出場</button>`]);
  const task = !tasks.length ? '' : `<div class="card"><b>提醒</b>
    ${tasks.map(([ok, t, b]) => `<div class="task ${ok === 'bad' ? 'bad' : ok === 'info' ? 'info' : ok ? 'ok' : ''}"><i>${ok === 'bad' ? '!' : ok === 'info' ? 'i' : ok ? '✔' : ''}</i><span>${t}</span>${b}</div>`).join('')}</div>`;
  const warns = [];
  m.acc.forEach(a => { if (a.dd <= -0.10) warns.push(`${a.name.split('　')[0]} 回撤 ${pct(a.dd)}`); });
  if (m.missStreak >= 3) warns.push(`連續 ${m.missStreak} 天未填計畫`);
  if (String(m.cfg.dPaused) === 'true') warns.push('D 組暫停中');
  if (st.data.offline) warns.push('顯示上次資料，正在更新');
  const hold = m.dAct.open.length ? m.dAct.open.map(o => `<div>${N[o.t]} ${DIRN[o.dir]} ${lotsTxt(o.sh)} 張｜均價 ${o.avg.toFixed(2)}｜收盤 ${o.close == null ? '—' : o.close}｜停損 ${o.stop.toFixed(1)}</div>`).join('') : '沒有持股';
  const cd = m.sig.cond, tools = `<div class="tools"><button class="btn" data-go="market">市場行情</button><button class="btn" data-go="calc">算停損</button><button class="btn" data-go="kb">知識庫</button></div>`;
  const open = m.isTd(m.today) && m.hm >= '09:00' && m.hm <= '13:30', hb = '<button class="btn primary full hbtn" data-go="hist">歷史區 ›</button>';   // v1.9.11 盤中只留檢查和三件事，其他收起來
  const mine = posMine(), has = /mypos/.test(mine);
  return (has ? mine : '') + earlyNote() + (m.isTd(m.today) && m.hm >= '05:30' && m.hm <= '13:30' && !vowRead(m.today) ? '<button class="btn full" data-go="rules">今天還沒唸守則 ›</button>' : '') + restCard() + mixCard() + gateCard() + (has ? '' : mine) + shotCard() + eightCard() + flowCard() + (open ? '' : hb + boardCard()) + task + checkCard() + (!open && sigNow() ? lampCard(false) : '') + (cd ? condCard() : '') + (warns.length ? `<div class="card warn"><b>⚠ ${warns.map(esc).join('｜')}</b></div>` : '') + (open ? '' : scoreCard()) + (m.hist && !m.hist.pos.length ? '' : posCard()) + (open ? fbox('hday', '警示榜、成績、賠錢紀錄', hb + boardCard() + scoreCard() + lossHero()) : lossHero()) + tools +
    bkHome() + fbox('hnote', '今天的提醒', patAlert() + riskLine() + modeBadCard() + invalLine() + (cd ? '' : condCard())) + fbox('hexp', '實驗進度和各組帳戶', timeline + disc + accts) +
    (m.hist ? '' : `<div class="card"><b>我的持股（真實）</b>${hold}<div class="muted">停損只提醒，不會自動平倉</div></div>`) + `<div class="muted foot">App ${APP_VERSION}｜引擎 ${TL.ENGINE_VERSION}｜後端 ${esc(st.data.version || '—')}</div>`;
}
function discipline(m) {
  const add = (d, mo) => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + mo, +d.slice(8, 10))); return x.toISOString().slice(5, 10).replace('-', '/'); };
  const p = m.pdca, cells = p ? [['交易日', m.tdays.length], ['主動不交易', p.acts.none], ['追價', p.chase], ['看AI後改', p.acts.modified], ['超過風控', p.heavy], ['AI審查', m.reviews.length]] : null;
  return `<div class="card tight"><div class="foot"><b>紀律實驗進度</b><span class="muted">3 個月檢討 ${add(m.start, 3)}｜半年 ${add(m.start, 6)}</span></div>
    ${cells ? `<div class="grid2">${cells.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` : '<div class="muted">起跑後開始累計：交易日、主動不交易、追價、看 AI 後改變、超過風控、AI 審查次數</div>'}</div>`;
}
function epsDue() {
  const m = st.m, d = m.today, y = +d.slice(0, 4), out = [];
  const exp = d >= `${y}-11-15` ? [y, 3] : d >= `${y}-08-15` ? [y, 2] : d >= `${y}-05-16` ? [y, 1] : d >= `${y}-04-01` ? [y - 1, 4] : [y - 1, 3];
  for (const t of TL.STOCKS) {
    const have = t === '2327' ? m.M.yg.some(x => x.y === exp[0] && x.q === exp[1]) : !!m.M.epsTab[t][exp[0] + 'Q' + exp[1]];
    if (!have) out.push(`${N[t]} ${exp[0]}${exp[1] === 4 ? '全年' : 'Q' + exp[1]} 財報應已公布，請輸入`);
  }
  return out;
}

// ---------- 國際參考行情 ----------
// 時間一律換成台灣時間（例：美股 12/18 收盤＝台灣 12/19 05:00），避免把隔夜資料看成前一天
const twTime = t => t && t.length >= 16 ? t.slice(5, 7) + '/' + t.slice(8, 10) + ' ' + t.slice(11, 16) : '—';
const fmtPx = v => v == null ? '—' : (+v).toLocaleString('zh-TW', { maximumFractionDigits: 2, minimumFractionDigits: v < 1000 ? 2 : 0 });
const INTL_SHOW = { 1: ['TXF:N', '^SOX', 'TSM'], 2: TLS.INTL_TIERS.filter(it => it.tier === 2).map(it => it.sym), 3: ['VSH', 'TXF:D', ...TLS.INTL_TIERS.filter(it => it.tier === 3).map(it => it.sym)] };
const intlName = (sym, x) => ({ 'TXF:N': '台指期夜盤', 'TXF:D': '台指期日盤', 'VSH': '威世' })[sym] || (TLS.INTL_TIERS.find(it => it.sym === sym) || {}).name || (x && x.name) || sym;
function intlCard(title, coreOnly) {
  const L = (st.data.intl || []).filter(x => x.sym), by = {}; L.forEach(x => { by[x.sym] = x; });
  if (!L.length) return '';
  const f = L.map(x => x.fetched).sort().pop() || '';
  const rows = tr => INTL_SHOW[tr].map(sym => { const x = by[sym]; if (!x) return sym.startsWith('TXF') ? `<tr><td>${intlName(sym)}</td><td colspan="3" class="muted">後端更新後出現</td></tr>` : ''; return `<tr><td>${esc(intlName(sym, x))}</td><td>${twTime(x.time)}</td><td>${x.close != null ? fmtPx(x.close) : '失敗'}</td><td class="${cls(x.chg)}">${pct(x.chg, 2)}</td></tr>`; }).join('');
  const tbl = tr => `<table class="cmp"><tr><th>${['', '核心連動指標', '亞洲同業', '其他國際市場'][tr]}</th><th>台灣時間</th><th>收盤</th><th>漲跌</th></tr>${rows(tr)}</table>`;
  const more = coreOnly ? '' : `<details><summary>亞洲同業（盤中觀察，待驗證）</summary>${tbl(2)}</details>
    <details><summary>其他國際市場（威世、台指期日盤等）</summary>${tbl(3)}</details>`;
  return `<div class="card tight"><b>${title}</b>${tbl(1)}${more}
    <div class="foot"><span class="muted">夜盤比日盤結算價｜抓取 ${esc(twTime(f))}</span><span>${coreOnly ? '<button class="btn small" data-go="market">市場 ›</button>' : ''}<button class="btn small" id="intlRefresh">重抓</button></span></div></div>`;
}
function intlText() {
  const L = (st.data.intl || []).filter(x => x.sym), by = {}; L.forEach(x => { by[x.sym] = x; });
  const n = by['TXF:N'];
  const txf = n && n.close != null ? `台指期夜盤（近月）台灣 ${twTime(n.time)} 收 ${n.close}，${pct(n.chg, 2)}（對日盤結算價）；台股隔夜情緒，未做連動統計驗證` : '台指期夜盤：缺值';
  const out = [1, 2, 3].map(tr => `【${TLS.TIER_NAME[tr]}】` + (tr === 1 ? txf + '\n' : '') + TLS.INTL_TIERS.filter(it => it.tier === tr).map(it => { const x = by[it.sym]; return x ? `${it.name}（${it.sym}）台灣 ${twTime(x.time)} 收 ${x.close ?? '—'}，${pct(x.chg, 2)}；${it.note}` : `${it.name}：缺值`; }).join('\n'));
  return out.join('\n') + `\n（時間皆為台灣時間；抓取 ${(L.map(x => x.fetched).sort().pop() || '').replace('T', ' ')}；來源 Yahoo Finance、期交所；日韓盤中報價可能延遲約 20 分鐘）`;
}

// ---------- 市場頁（只顯示公開行情；近 20 日收盤走勢；盤中不自動更新） ----------
const MK_CACHE = '/tradelab-market.json';
async function loadMarket(force, quiet) {
  if (!st.mk) { try { const c = await caches.open(DATA_CACHE), r = await c.match(MK_CACHE); if (r) { st.mk = { ...(await r.json()), old: true }; if (st.page === 'market') render(); } } catch (e) {} }
  if (!force && st.mk && !st.mk.old && Date.now() - st.mk.got < 10 * 60e3) return;
  if (st.mkLoading) return; st.mkLoading = true; if (st.page === 'market') render();
  try {
    const r = await api(force ? { action: 'market', force: '1' } : { action: 'market' }, 60000);
    if (!r.ok) throw new Error(r.error || '讀取失敗');
    st.mk = { ...r, got: Date.now() };
    try { const c = await caches.open(DATA_CACHE); await c.put(MK_CACHE, new Response(JSON.stringify(st.mk))); } catch (e) {}
    if (force && !quiet) toast('市場行情已更新');
  } catch (e) { toast('市場行情：' + e.message + (st.mk ? '（顯示上次資料）' : '')); }
  st.mkLoading = false; if (st.page === 'market' || (st.page === 'home' && inHours())) render(); else if (st.page === 'calc' && $('#cRule')) $('#cRule').innerHTML = tmpBox();
}
// v1.9.12 大戶籌碼是不是最新：每週六台灣約 10–11 點更新，統計到那週最後一個交易日（整週休市就往前找）
const dAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), wkOf = d => new Date(d + 'T12:00:00Z').getUTCDay();
function holdFresh(d) {
  const m = st.m, n = TLM.nowTW(), t = n.slice(0, 10); let s = dAdd(t, -((wkOf(t) + 1) % 7)); if (s === t && n.slice(11, 16) < '11:30') s = dAdd(s, -7);
  for (let i = 0; i < 4 && ![5, 4, 3, 2, 1].some(k => m.isTd(dAdd(s, -k))); i++) s = dAdd(s, -7); return { ok: d >= dAdd(s, -5), sat: s, wkend: [0, 6].includes(wkOf(t)) };
}
function holdWhen(d) { const f = holdFresh(d), up = dAdd(d, (6 - wkOf(d) + 7) % 7); return `${f.ok ? `<b class="okt">✔ ${f.wkend ? '本週最新' : '最新'}</b>` : '<b class="ng">還是上週的資料</b>'}｜統計到 ${sd(d)}，${sd(up)} 更新${f.ok ? '' : `<div class="ng">${sd(f.sat)} 的還沒抓到，按右上角 ↻ 再看</div>`}`; }
function holdersCard() {
  const H = st.m ? st.m.holders : []; if (!H.length) return '';
  const sg = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2), pp = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toLocaleString('zh-TW'), md = d => d.slice(2, 7).replace('-', '/');
  const chart = h => {
    const S = h.series, v = S.map(x => x.p400), n = v.length; if (n < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), X = i => 6 + i * 308 / (n - 1), Y = y => 20 + (hi - y) / ((hi - lo) || 1) * 44, ih = v.indexOf(hi), il = v.indexOf(lo), an = i => X(i) < 40 ? 'start' : X(i) > 280 ? 'end' : 'middle';
    const T = (i, y, s) => `<text x="${X(i).toFixed(1)}" y="${y.toFixed(1)}" font-size="12" text-anchor="${an(i)}" fill="#444">${s}</text>`;
    return `<svg class="hchart" viewBox="0 0 320 98" role="img" aria-label="${N[h.t]} 大戶比例近 ${n} 週，最高 ${hi.toFixed(1)}%，最低 ${lo.toFixed(1)}%，最新 ${v[n - 1].toFixed(2)}%"><polyline points="${v.map((y, i) => X(i).toFixed(1) + ',' + Y(y).toFixed(1)).join(' ')}" fill="none" stroke="#1f5fbf" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="${X(n - 1).toFixed(1)}" cy="${Y(v[n - 1]).toFixed(1)}" r="4" fill="#1f5fbf"/>${T(ih, Y(hi) - 6, '高 ' + hi.toFixed(1))}${T(il, Y(lo) + 14, '低 ' + lo.toFixed(1))}
      <text x="6" y="95" font-size="12" fill="#666">${md(S[0].date)}</text><text x="314" y="95" font-size="12" text-anchor="end" fill="#666">${md(S[n - 1].date)}</text></svg>`; };
  const tag = h => h.d400 < 0 && h.dPeople > 0 ? '<span class="htag w">大戶減、散戶增</span>' : h.d400 > 0 && h.dPeople < 0 ? '<span class="htag g">大戶增、散戶減</span>' : '';
  return `<div class="card tight"><div class="ch"><b>大戶籌碼</b></div><div class="hfr">${holdWhen(H[0].date)}</div>
  ${H.map(h => `<div class="hrow2"><div class="hl"><b>${N[h.t]}</b>${tag(h)}</div><div class="hl"><span class="hv">${h.p400.toFixed(2)}%</span><span class="muted">千張以上 ${h.p1000.toFixed(2)}%</span></div>${chart(h)}
    <table class="cmp hcp"><tr><th></th><th>比上週</th><th>比 4 週前</th></tr><tr><td>大戶</td><td class="${cls(h.w400)}">${h.w400 == null ? '—' : sg(h.w400)}</td><td class="${cls(h.d400)}">${sg(h.d400)}</td></tr><tr><td>股東 ${h.people.toLocaleString('zh-TW')} 人</td><td>${h.wPeople == null ? '—' : pp(h.wPeople)}</td><td>${pp(h.dPeople)}</td></tr></table></div>`).join('')}
  <div class="muted">大戶＝持股 400 張以上，含外資、投信、ETF。每檔的線各自放大，只看方向，不要三檔互比。每週六更新，是落後指標</div></div>`;
}
function spark(v, chg) {   // v1.9.5 顏色跟著當天漲跌，形狀是近 20 天
  if (!v || v.length < 2) return '<svg class="spk" viewBox="0 0 80 26"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v), W = 80, H = 26, k = hi > lo ? (H - 4) / (hi - lo) : 0;
  const pts = v.map((y, i) => (i * W / (v.length - 1)).toFixed(1) + ',' + (H - 2 - (y - lo) * k).toFixed(1)).join(' ');
  const c = chg > 0 ? '#d23a3a' : chg < 0 ? '#1b8a4b' : '#8a8f98';
  return `<svg class="spk" viewBox="0 0 80 26" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function mkRow(x, sub) {
  if (!x || x.error) return `<div class="mk"><div class="mn"><b>${esc(x ? x.name : '')}</b><span>${esc(sub || '')}</span></div><div class="mp muted">${x && x.error ? '抓取失敗' : '—'}</div></div>`;
  const d = x.prev ? x.close - x.prev : null;
  return `<div class="mk"><div class="mn"><b>${esc(x.name)}</b><span>${esc(sub)}・${twTime(x.time)}</span></div>${x.spark ? spark(x.spark, x.chg) : '<span class="spk"></span>'}
    <div class="mp ${cls(x.chg)}">${fmtPx(x.close)}</div><div class="mc ${cls(x.chg)}">${pct(x.chg, 2)}<br>${d == null ? '' : (d >= 0 ? '+' : '') + fmtPx(Math.round(d * 100) / 100)}</div></div>`;
}
function market() {
  const k = st.mk;
  if (!k) return lampCard(true) + `<div class="card">${st.mkLoading ? '市場行情載入中…（第一次約 10–20 秒）' : '尚未取得市場行情'}</div><button class="btn full" id="mkRefresh">更新</button>`;
  const by = {}; (k.rows || []).forEach(x => { by[x.sym] = x; });
  const tx = kd => { const x = k.txf && k.txf[kd]; return x && !x.error ? { ...x, name: x.name } : { name: kd === 'N' ? '台指期夜盤' : '台指期日盤', error: x ? x.error : '無資料' }; };
  const N8 = tx('N'), sox = by['^SOX'], tsm = by['TSM'], ix = by['^IXIC'];
  const lead = (nm, x) => `${nm} <b class="${cls(x && x.chg)}">${x && !x.error ? pct(x.chg, 2) : '—'}</b>`;
  const sym = s => s.replace(/\.TWO?$/, '').replace('^TWII', '加權指數');
  const tw = ['^TWII'].map(s => mkRow(by[s], sym(s))).join('') + mkRow(tx('D'), '近月合約') + mkRow(N8, '近月・比日盤結算價')
    + ['2327.TW', '2492.TW', '3026.TW', '0053.TW'].map(s => mkRow(by[s], sym(s))).join('')
    + '<div class="mksep">被動元件同業</div>' + ['6173.TWO', '2478.TW', '2375.TW', '3090.TW'].map(s => mkRow(by[s], sym(s))).join('');
  const intl = ['6981.T', '6976.T', '6762.T', '009150.KS', 'VSH', '^SOX', '^IXIC', 'TSM', '^N225'].map(s => mkRow(by[s], s)).join('');
  return `<div class="card tight lead"><b>隔夜領先參考</b>　${lead('台指期夜盤', N8)}｜${lead('費半', sox)}｜${lead('NASDAQ', ix)}｜${lead('台積ADR', tsm)}
    <div class="muted">美股、夜盤在台股收盤後才交易 → 影響的是下一個台股交易日</div></div>
    ${lampCard(true)}
    <div class="card tight"><div class="ch"><b>台股</b><span class="muted">走勢＝近 20 日收盤</span></div>${tw}</div>
    <div class="card tight"><div class="ch"><b>國際</b><span class="muted">時間＝台灣時間</span></div>${intl}</div>
    <div class="foot"><span class="muted">${st.mkLoading ? '更新中…' : '抓取 ' + esc(twTime(k.fetched)) + (k.old ? '（上次資料）' : '')}｜公開行情、盤中不自動更新</span><button class="btn small" id="mkRefresh">更新</button></div>
    ${fbox('mh', '大戶籌碼', holdersCard())}${fbox('md', '當沖比率', dtCard())}${fbox('mp', '一天的走勢形狀', patCard())}`;
}
function statsCard() {
  if (!st.stats) return '<div class="card tight">國際連動統計：尚未取得海外歷史資料</div>';
  return `<div class="card tight"><b>國際連動統計</b>（資料至 ${st.stats.cutoff.slice(5)}，每月重算）` + TL.STOCKS.concat('0053').map(t => `<details><summary>${t === '0053' ? '0053' : N[t]}</summary><pre>${esc(TLS.text(st.stats, t))}</pre></details>`).join('') + '</div>';
}

// ---------- ② 我的決定 ----------
function decide() {
  const m = st.m, paused = String(m.cfg.dPaused) === 'true';
  const mkt = `<div class="card tight"><b>行情</b>（收盤 ${m.last.slice(5)}）<table class="cmp"><tr><th>股票</th><th>收盤</th><th>漲跌</th><th>PE<br><small>近兩季年化</small></th><th>PE<br><small>過去四季</small></th><th>分位</th></tr>${m.M.all.map(t => {
    const q = m.quotes[t]; if (!q || q.close == null) return ''; const dg = m.diag.find(x => x.t === t), lq = st.quotes[t];
    const lf = m.limitLast[t];
    return `<tr><td>${N[t]}${lf ? `<span class="lim ${lf}">${lf === 'up' ? '漲停' : '跌停'}</span>` : ''}</td><td>${q.close.toFixed(2)}${lq ? `<br><small>即時 ${lq.price}</small>` : ''}</td><td class="${cls(q.close / q.prev - 1)}">${pct(q.close / q.prev - 1, 2)}</td><td>${dg && dg.pe ? dg.pe.toFixed(1) : '—'}</td><td>${dg && dg.pe && m.peT(t) ? m.peT(t).toFixed(1) : '—'}</td><td>${dg && dg.pct != null ? 'P' + Math.round(dg.pct) : '—'}</td></tr>`;
  }).join('')}</table><div class="muted">PE（本益比）用已公布的財報，不是預估。近兩季年化＝最近兩季 EPS × 2；分位＝它在近 3 年的位置，B 組規則用這個</div>${limitNote(m)}<div class="foot"><span class="muted">只有公開數據；B、C 判斷送出計畫後揭曉</span><button class="btn small" id="qAll">抓即時</button></div></div>`;
  const intl = intlCard('國際參考行情', true);
  let body = paused ? `<div class="card warn"><div class="big">D 組暫停中</div><button class="btn primary" id="unpause">恢復 D 組</button></div>` : '';
  if (!paused) body += (!m.revealed || st.form) ? planForm() : planCard() + (draft() ? draftCard(draft()).replace(' id="planBox"', '') : '') + revealCard();
  // v1.9.6 照時間排：收盤後還沒輸入完，成交紀錄排前面；其他時候計畫排前面
  const w = flowNow(), fst = w.cur === 'fill' && !paused && !(st.form && st.form.late), F = fillsCard() + reconCard();
  if (st.sent) return (st.sent.top ? body : `<div class="card"><div class="big okt">✔ ${st.sent.t}</div><div>${esc(st.sent.x)}</div></div>`) + earlyNote() + checkCard() + F + (st.sent.top ? '' : body);   // v1.9.12 剛送出：先看到送了什麼
  if (st.form && wzStep(st.form) > 1) return body;   // v1.9.13 寫到第 2、3 步，只看這一張
  const ck = checkCard(), wr = !paused && !fst && (!m.revealed || st.form), late = (m.checks || []).some(c => !c.st && !beforeOpen(c.date));
  return earlyNote() + (wr && !late ? '' : ck) + (fst ? F + fbox('plan', `${sd(m.X)} 的計畫`, body) : wr ? body + (late ? '' : ck) + fbox('ffill', '成交紀錄和對帳', F) : body + F) + fbox('dmk', '行情和本益比', mkt + intl) + fbox('doth', '其他', '<button class="btn full" data-go="calc">臨時想下單？先算停損 ›</button><button class="btn danger full" id="pause">一鍵暫停 D 組</button>');
}
function limitNote(m) {
  const S = TLA.LIMIT_STATS, ups = Object.keys(m.limitLast).filter(t => m.limitLast[t] === 'up'), dns = Object.keys(m.limitLast).filter(t => m.limitLast[t] === 'dn'), P = x => (x * 100).toFixed(1) + '%';
  let h = '';
  if (ups.length) h += `<div class="limnote up"><b>${ups.map(t => N[t]).join('、')} ${m.last.slice(5)} 收漲停</b>：歷史隔天開高 ${P(S.up.gapUp)}、平盤 ${P(S.up.flat)}、開低 ${P(S.up.gapDown)}；隔天開盤追買當天勝率只有 ${P(S.up.chaseWin)}。持股者隔天開盤賣平均比漲停價多 +${P(S.up.sellOpen)}（收盤賣 +${P(S.up.sellClose)}，最差跳空 ${P(S.up.worstGap)}）</div>`;
  if (dns.length) h += `<div class="limnote dn"><b>${dns.map(t => N[t]).join('、')} ${m.last.slice(5)} 收跌停</b>：隔天開低只有 ${P(S.dn.gapDown)}，但跳空跌 5% 以上 ${P(S.dn.bigGap)}、再度跌停 ${P(S.dn.again)}</div>`;
  return h ? h + `<div class="muted">歷史統計：三檔 2015/6 起漲停 ${S.up.n} 次、跌停 ${S.dn.n} 次，未扣成本；只是參考</div>` : '';
}
const newItem = () => ({ t: null, act: null, dir: 'long', mode: '', maxLots: 1, stop: '', entry: '', inval: '', tgt: '' });
// v1.9.3：補登用那一天的昨收和漲跌停，不用明天的
const planBase = t => { const f = st.form, m = st.m; return (f && f.late && f.lateDate && m.refOf(t, f.lateDate)) || (m.quotes[t] || {}).close; };
const autoStop = it => it.act === 'open' && it.t && +it.entry ? TLX.stopPrice(it.dir, +it.entry) : '';
const stopTag = it => { const e = +it.entry, s = +it.stop; if (!e || !s) return s ? '填了進場價，會檢查有沒有比 3% 寬' : ''; const p = (s - e) / e * (it.dir === 'short' ? 1 : -1); return p <= 0 ? `<b class="ng">停損要${it.dir === 'short' ? '高' : '低'}於進場價</b>` : `離進場價 <b class="${p > 0.0301 ? 'ng' : ''}">${(p * 100).toFixed(1)}%</b>${p > 0.0301 ? '<b class="ng">，比 3% 寬</b>' : ''}（自己填的）`; };
const planEntry = it => +it.entry || planBase(it.t), planStop = it => +it.stop || TLX.stopPrice(it.dir, planEntry(it));
const sizingTotalHtml = f => { const z = f.none ? { n: 0 } : sizingTotal(f); return (f.late ? '' : amtNote(f)) + (z.n > 1 ? `<div class="szn ${z.over ? 'bad' : ''}">${z.pick ? '二選一，比較大的那檔碰到停損' : '兩檔都碰到停損'}：約虧 <b>${money(z.sum)}</b>${z.over ? '，<b>超過每日上限</b>' : ''}</div>` : ''); };
// 最常用的 5 個理由：用自己的計畫統計，不夠的用預設補；已經選的一定看得到
const sideOf = r => (TLM.REASON_GROUPS.find(g => g.list.includes(r)) || {}).k || '';
function topReasons(sel) { const n = {}, all = TLM.REASON_GROUPS.flatMap(g => g.list); (st.data.user.plans || []).forEach(p => (p.reasons || []).map(TLM.reasonNow).forEach(r => { if (all.includes(r)) n[r] = (n[r] || 0) + 1; })); const L = [...new Set(Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 5).concat(['美股／費半大漲', '美股／費半大跌', '日系被動元件大漲', '日系被動元件大跌', '多空不明']))].slice(0, 5); return L.concat(sel.filter(r => !L.includes(r))); }
// v1.9.12 計畫草稿：每改一次就存在這支手機，送出後清掉；過了那一天就不再問
const draft = () => { const x = jget('draft', null); if (!x || !x.f || !Array.isArray(x.f.items)) return null; const m = st.m; x.f.reasons = (x.f.reasons || []).map(TLM.reasonNow); return x.f.late || (x.d === m.fillFor(TLM.nowTW()) && (!m.revealed || x.f.modify)) ? x : null; };
function saveDraft() { const f = st.form; if (!f) return; if (!f.none && !f.reasons.length && !f.conf && !f.note && !f.items.some(i => i.t || i.act)) return; flag('draft', JSON.stringify({ at: TLM.nowTW(), d: st.m.fillFor(TLM.nowTW()), f })); }
const clearDraft = () => flag('draft', '');
function draftCard(x) { const f = x.f, L = f.none ? '今天不交易' : f.items.filter(i => i.t).map(i => N[i.t] + (i.act === 'open' ? DIRN[i.dir] : i.act === 'close' ? '出場' : i.act === 'hold' ? '持有不動' : '')).join('、');
  return `<div class="card" id="planBox"><div class="big">接著填上次的計畫？</div><div>${f.late ? `補登 ${sd(f.lateDate)}` : sd(x.d)}${L ? '｜' + esc(L) : ''}${f.reasons.length ? `<br>理由：${esc(f.reasons.join('、'))}` : ''}</div><div class="muted">${sd(x.at.slice(0, 10))} 台 ${x.at.slice(11, 16)} 存的，還沒送出</div><button class="btn primary full" id="drOk">接著填</button><button class="btn full" id="drNo">不要了，重新填</button></div>`; }
// 停損：自動 3%（沒填進場價就用昨收估）／自己填
function stopView(it) { if (!it.t) return '<span class="muted">先選股票</span>'; const f = st.form, e = +it.entry, b = planEntry(it); return `<b>${TLX.stopPrice(it.dir, b)}</b><span>${e ? `進場 ${e} 的 3%` : `照${f && f.late ? '前一天收盤' : '昨收'} ${b} 估算，填了進場價會重算`}</span>`; }
// v1.9.13 分三步：1 做什麼 2 價格和停損 3 理由，一步一個螢幕。沒有進出場的跳過第 2 步
function wzStep(f) { return f.step || 1; }
const wzMid = f => !f.none && f.items.some(i => i.act === 'open' || i.act === 'close'), wzNext = f => wzStep(f) === 1 && wzMid(f) ? 2 : 3, wzPrev = f => wzStep(f) === 3 && wzMid(f) ? 2 : 1;
const wzDepth = () => { const f = st.form; return st.page !== 'decide' || !f ? 0 : wzStep(f) === 3 ? (wzMid(f) ? 2 : 1) : wzStep(f) === 2 ? 1 : 0; };
function wzGo(n) { st.form.step = n; const o = $('#toast'); if (o) o.hidden = true; render(); const e = $('#planBox'); if (e) window.scrollTo(0, n === 1 ? Math.max(0, e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10) : 0); }
// v1.9.14 在低點放空：用自己的當沖放空紀錄對照（對帳單＋之後的 App 成交），只提醒不擋單
const lo5Of = (t, d) => { const m = st.m, C = m.M.cal.filter(x => x < d).slice(-5).map(x => m.actx.px(t, x, 'l')).filter(x => x > 0); return C.length === 5 ? Math.min(...C) : null; };
function low5Stat() {
  const m = st.m; if (m._l5) return m._l5; const h = m.hist, avg = L => { const q = L.reduce((a, x) => a + x[1], 0); return q ? L.reduce((a, x) => a + x[0] * x[1], 0) / q : 0; };
  const E = (h ? h.view.groups : []).filter(g => g.cat === '當沖' && g.dir === 'S' && g.t !== '0053').map(g => { const R = h.rows.filter(r => r.d === g.d && r.t === g.t && /現沖賣/.test(r.k)).map(r => [r.p, r.q]), F = R.length ? R : m.dAct.fills.filter(f => f.date === g.d && f.t === g.t && !f.blocked && /賣/.test(f.kind)).map(f => [+f.price, +f.shares]); return { p: g.p, avg: avg(F), lo: lo5Of(g.t, g.d) }; });
  return m._l5 = TLZ.low5(E);
}
function low5Note(it) {
  if (!it.t || it.t === '0053' || it.act !== 'open' || it.dir !== 'short' || (st.form && st.form.late && !it.live)) return ''; const p = +it.entry || (st.m.quotes[it.t] || {}).close, lo = lo5Of(it.t, '9999'), k = TLZ.side5(p, lo), s = k && low5Stat()[k]; if (!k || k === 'far' || !s.n) return '';
  return `<div class="szn"><b class="${s.win / s.n < 0.5 ? 'ng' : ''}">${k === 'near' ? '離低點 3% 內、還沒跌破' : '已經跌破低點'}才放空：你做過 ${s.n} 次，賺 ${s.win} 次</b><br><small>前 5 天最低 ${+lo.toFixed(1)}。次數少，只供參考，不擋單</small></div>`;
}
// 位置圖先收起來，標題直接寫重點
function zonePlan(it) { return zoneNote({ ...it, d: st.m.fillFor(TLM.nowTW()) }) + low5Note(it) + gapNote(it); }
// v1.9.27 第 9 條：放空時先算好「開低 2%」的價格，開盤低於這個價就不追空
function gapNote(it) { if (!it || it.dir !== 'short' || it.act !== 'open' || !it.t || it.t === '0053') return ''; const m = st.m, d = m.fillFor(TLM.nowTW()), r = refD(it.t, d) || (m.quotes[it.t] || {}).close; if (!r) return ''; const g = gapHist(); return `<div class="szn"><b>開盤在 ${fmtP(r * (1 - TLD.GAP))} 以下就不追空</b>（昨收 ${r} 跌 2%）${g ? `<br><small>歷史 ${g.n} 次開低 2% 還空，賺的只有 ${P0(g.win / g.n)}</small>` : ''}</div>`; }
const fmtP = v => { const t = TLX.tick(v); return +(Math.floor(v / t + 1e-9) * t).toFixed(2); };   // v1.9.16 不收合
const foldKeep = r => r.querySelectorAll('[data-fold]').forEach(d => d.ontoggle = () => { (st.fOpen = st.fOpen || {})[d.dataset.fold] = d.open; });
const wzLine = it => it.act === 'open' ? `${N[it.t]}　${DIRN[it.dir]}${it.mode ? '　' + MODEN[it.mode] : ''}` : it.act === 'close' ? `${N[it.t]}　出場` : it.act === 'hold' ? `${N[it.t]}　持有不動` : it.t ? N[it.t] : '';
// v1.9.14 盤中按「寫計畫」先問哪一天；日期放大
const WKN = '日一二三四五六', dayTag = d => { const t = TLM.nowTW().slice(0, 10); return d === t ? '今天' : d === dAdd(t, 1) ? '明天' : d < t ? '以前' : ''; }, dayBig = d => `${sd(d)}（${WKN[wkOf(d)]}）${dayTag(d)}`;
function askDay() { const n = TLM.nowTW(), h = n.slice(11, 16); return st.m.isTd(n.slice(0, 10)) && h >= '09:00' && h <= '13:30'; }
function askDayCard() {
  const n = TLM.nowTW(), d = n.slice(0, 10), x = st.m.fillFor(n);
  return `<div class="card" id="planBox"><div class="big">現在是盤中，要寫哪一天的？</div>
    <button class="btn full ayb" id="ayCond"><b>已經下單了</b><small>填成交價，看停損要掛多少</small></button>
    <button class="btn full ayb" id="ayNext"><b>${dayBig(x)}</b><small>寫下一個交易日的計畫</small></button>
    <button class="btn full ayb" id="ayToday"><b>${dayBig(d)}</b><small>補記今天的。開盤後才寫，規則 ② 還是算「沒寫在計畫裡」</small></button></div>`;
}
function planForm() {
  if (!st.form) { const x = draft(); if (x) return draftCard(x); if (askDay()) return askDayCard(); }
  const m = st.m, f = st.form || (st.form = { items: [newItem()], none: false, reasons: [], conf: null, note: '', late: false, lateDate: m.today, modify: m.revealed, step: 1 }), S = wzStep(f), on = n => !S || S === n;
  const fill = f.late ? f.lateDate : m.fillFor(TLM.nowTW()), held = Object.fromEntries(m.dAct.open.map(o => [o.t, o])), won = f.late ? [] : wonOn(fill), I = f.none ? [] : f.items, one = I.length < 2;
  I.forEach(it => { if (it.act === 'open' && !it.stopT) it.stop = autoStop(it); });
  const head = (it, i) => one ? '' : `<div class="ch"><b>${S === 1 ? `第 ${i + 1} 檔` : wzLine(it)}</b>${S === 1 ? `<button class="btn small" data-rm="${i}">移除</button>` : ''}</div>`;
  const s1 = I.map((it, i) => {
    const o = f.late ? null : held[it.t], acts = [['open', o ? '加碼／加空' : '進場'], ['close', '出場'], ['hold', '持有不動']], tick = it.act === 'open' && it.dir === 'short' ? DL.STOCKS : DL.TICKERS;
    return `<div class="pitem">${head(it, i)}
      <label id="nt${i}">① 哪一檔？</label><div>${tick.map(t => `<button class="btn ${it.t === t ? 'sel' : ''}" data-set="${i}|t|${t}">${N[t]}</button>`).join('')}</div>
      ${o ? `<div class="muted">目前持有：${DIRN[o.dir]} ${lotsTxt(o.sh)} 張，均價 ${o.avg.toFixed(2)}</div>` : ''}
      <div class="actb ${it.t && !it.act ? 'miss' : ''}" id="na${i}"><label>② 要做什麼？（必選）${it.t && !it.act ? '<b class="ng">還沒選</b>' : ''}</label>${acts.map(([a, l]) => `<button class="btn ${it.act === a ? 'sel' : ''}" data-set="${i}|act|${a}">${l}</button>`).join('')}</div>
      ${it.act === 'open' ? `<div class="two"><div><label>做多還是放空</label>${['long', 'short'].map(d => `<button class="btn ${it.dir === d ? 'sel' : ''} ${d === 'short' ? 'act-sell' : ''}" data-set="${i}|dir|${d}" ${o && o.dir !== d ? 'disabled' : ''}>${DIRN[d]}</button>`).join('')}</div>
        <div id="nm${i}"><label>當沖還是留倉</label>${['day', 'over'].map(d => `<button class="btn ${it.mode === d ? 'sel' : ''}" data-set="${i}|mode|${d}">${MODEN[d]}</button>`).join('')}</div></div>${f.late ? '' : uNote(it, fill)}` : ''}</div>`; }).join('');
  const s2 = I.map((it, i) => it.act === 'open' ? `<div class="pitem">${head(it, i)}
        <div class="two"><div id="ne${i}"><label>預計進場價</label><input data-in="${i}|entry" type="number" inputmode="decimal" step="0.5" value="${it.entry || ''}" placeholder="${it.t && m.quotes[it.t] ? `例如 ${planBase(it.t)}` : '請輸入'}"></div>
        <div><label>最多幾張（加起來）</label><div class="stepper"><button data-step="${i}|-1">−</button><input data-in="${i}|maxLots" type="number" inputmode="numeric" min="1" value="${it.maxLots}"><button data-step="${i}|1">＋</button></div></div></div>
        <div class="fq" id="ns${i}"><b>停損價</b><span><button class="btn small ${it.stopT ? '' : 'sel'}" data-sta="${i}|a">自動 3%</button><button class="btn small ${it.stopT ? 'sel' : ''}" data-sta="${i}|m">自己填</button></span></div>${it.stopT ? `<input data-in="${i}|stop" type="number" inputmode="decimal" step="0.5" value="${it.stop}" placeholder="${it.t ? `請輸入，例如 ${TLX.stopPrice(it.dir, planEntry(it))}` : '請輸入'}"><div class="fq"><span data-stp="${i}">${stopTag(it)}</span></div>` : `<div class="stv" data-stv="${i}">${stopView(it)}</div>`}
        ${f.late ? '' : `<div data-zn="${i}">${zonePlan(it)}</div>`}<div data-szn="${i}">${sizingNote(it)}</div>${f.late ? '' : `${it.mode === 'over' ? `<label id="ng${i}">目標價（選填）</label><input data-in="${i}|tgt" type="number" inputmode="decimal" step="0.5" value="${it.tgt || ''}" placeholder="例如：你覺得會到哪裡"><div data-tgn="${i}">${tgtNote(it)}</div>` : ''}` + boardNote(it) + afterWinNote(it) + weakNote(it) + thoughtNote(it)}</div>`
    : it.act === 'close' ? `<div class="pitem">${head(it, i)}<label>${one ? N[it.t] + '：' : ''}出場張數（0＝全部）</label><input data-in="${i}|maxLots" type="number" inputmode="numeric" min="0" value="${it.maxLots}"></div>` : '').join('');
  const s3 = I.map((it, i) => it.act === 'open' ? `${one ? '' : `<b>${wzLine(it)}</b>`}${invalBox(it, i)}` : '').join(''), gate = f.late ? '' : I.map((it, i) => shortGate(it, i)).join('');
  const warn = TLM.reasonWarn(f.items, f.reasons), ST = ['做什麼', '價格停損', '理由'], sum = I.filter(x => x.t).map(it => `<div>${wzLine(it)}${it.act === 'open' && S === 3 ? `<small>最多 ${it.maxLots} 張｜停損 ${planStop(it)}${+it.entry || +it.stop ? '' : '（估）'}</small>` : ''}</div>`).join('') || (f.none ? '今天不交易' : '');
  return `<div class="card" id="planBox"><div class="ch"><b>✎ ${f.modify ? '看過訊號後想改（只記錄，不採用）' : `<span class="pday">${dayBig(fill)}</span> 的計畫${f.late ? '（補登）' : ''}`}</b>${S ? `<span class="muted">第 ${S} 步／3</span>` : ''}</div>
  ${S ? `<div class="wz">${ST.map((x, i) => `<button class="${S === i + 1 ? 'cur' : S > i + 1 ? 'done' : ''}" data-wz="${i + 1}" ${S > i + 1 && !(i === 1 && !wzMid(f)) ? '' : 'disabled'}>${i + 1} ${x}</button>`).join('')}</div>` : ''}${S > 1 ? `<div class="wzs">${sum}</div>` : ''}
  ${on(1) ? `${!f.late && restOn(fill) ? `<div class="vno one">連續 3 天虧損，這天不交易<small>第 11 條（試行）：請按「今天不交易」，下單會算違規</small></div>` : ''}${won.length ? `<div class="vno one">不做：${nmL(won)}<small>前一個交易日賺錢，送不出去</small></div>` : ''}<button class="btn full nob ${f.none ? 'sel' : ''}" id="pNone">今天不交易</button>${f.none ? '' : `<div class="orl">或是</div>${s1}${mixNote(fill, f)}`}` : ''}
  ${on(2) && !f.none ? `${s2}<div id="sznTotal">${sizingTotalHtml(f)}</div>${f.late || !planGoalL(f).length ? '' : fbox('goal', '想賺多少？先算價位', goalBox(fill, goalOut(planGoalL(f), goalAmt(fill), fill)))}` : ''}
  ${on(3) ? `${s3}<label>理由（可複選）</label>
  <div class="chips rq">${topReasons(f.reasons).map(r => `<button class="chip ${sideOf(r)} ${f.reasons.includes(r) ? 'sel' : ''}" data-r="${r}">${r}</button>`).join('')}</div>
  <details class="fold" data-fold="rsn" ${st.fOpen && st.fOpen.rsn ? 'open' : ''}><summary><b>全部理由</b></summary>${TLM.REASON_GROUPS.map(g => `<div class="rg ${g.k}"><div class="rgl">${g.label}</div><div class="chips">${g.list.map(r => `<button class="chip ${f.reasons.includes(r) ? 'sel' : ''}" data-r="${r}">${r}</button>`).join('')}</div></div>`).join('')}</details>
  ${warn.length ? `<div class="ng" style="font-weight:800">⚠ ${warn.join('<br>⚠ ')}</div>` : ''}
  <div class="fq cfr" id="ncf"><b>信心（必選）</b><span>${['低', '中', '高'].map(c => `<button class="btn ${f.conf === c ? 'sel' : ''}" data-conf="${c}">${c}</button>`).join('')}</span></div>${confNote(f)}
  <input id="note" value="${esc(f.note)}" placeholder="${f.conf === '高' ? '開盤前就看得到的證據，例如：費半大跌' : '備註（選填）'}" aria-label="備註">${gate}` : ''}
  <div class="wzb">${S > 1 ? '<button class="btn" id="wzPrev">‹ 上一步</button>' : ''}${S && S < 3 ? '<button class="btn primary" id="wzNext">下一步 ›</button>' : '<button class="btn primary" id="submit">送出計畫</button>'}</div>
  ${on(1) ? `<div class="wzx">${!f.none && f.items.length < 2 ? '<button class="btn small" id="pAdd">＋ 第 2 檔</button>' : ''}${pickBox(f)}<label class="chk"><input type="checkbox" id="pLate" ${f.late ? 'checked' : ''}> 補登以前的</label></div>${f.late ? `<input id="pLateDate" type="date" value="${f.lateDate}" max="${m.today}">` : '<div class="muted">越南 08:00（台灣 09:00）前送出都算當天</div>'}` : ''}
  ${f.modify ? '<button class="btn full" id="cancelMod">取消</button>' : ''}</div>`;
}
function confNote(f) {   // v1.9.16 信心連到停利，開盤前就決定
  const I = (f.items || []).filter(x => x.act === 'open' && x.t && x.mode === 'day'); if (f.none || f.late || !f.conf || !I.length) return '';
  return `<div class="szn">${f.conf === '低' ? `<b>信心低：賺到 3% 就全部出</b><br>${I.map(x => `${N[x.t]} ${TLX.tpPrice(x.dir, planEntry(x))}`).join('、')}${I.every(x => +x.entry) ? '' : '（用昨收估）'}` : `<b>信心${f.conf}：抱到收盤，或碰到停損就出</b>`}<br><small>開盤前決定，盤中不改</small></div>`;
}
function planCard() {
  const m = st.m, p = m.planX, after = m.planXAll.filter(x => x.after), vN = (st.data.user.plansVoid || []).filter(x => x.fill === m.X).length;
  return `<div class="card" id="planBox"><div class="ch"><b class="okt">✔ ${sd(m.X)} 計畫已送出${dayTag(m.X) ? `（${dayTag(m.X)}）` : ''}</b><span class="muted">${p.late ? '事後寫的' : '送出 ' + p.at.slice(11, 16)}</span></div>
    <div class="big">${planText(p)}</div>${p.pick ? `<div class="pkn"><b>二選一，只做一檔</b>：${esc(p.pickCond || '')}</div>` : ''}${(p.items || []).filter(x => x.inval).map(x => `<div class="ng">${N[x.t]}看錯的條件：${esc(x.inval)} → 發生就出場</div>`).join('')}<div class="muted">理由：${esc((p.reasons || []).join('、') || '—')}｜信心：${esc(p.conf || '—')}${(p.items || []).some(x => x.act === 'open' && x.mode === 'day') && p.conf ? `（${p.conf === '低' ? '到 3% 全部出' : '抱到收盤或停損'}）` : ''}${p.note ? `<br>備註：${esc(p.note)}` : ''}</div>
    ${after.length ? `<div class="muted">看過後想改 ${after.length} 次：${after.map(planText).join('；')}（不採用）</div>` : ''}
    ${vN ? `<div class="muted">作廢過 ${vN} 次（有保留紀錄）</div>` : ''}${!p.late && beforeOpen(m.X) ? '<button class="btn full" id="planVoid">送錯了，作廢重寫</button>' : ''}
    <button class="btn full" id="modify">看過訊號後想改（只記錄，不採用）</button></div>`;
}
function revealCard() {
  const m = st.m, p = m.planX;
  if (!m.dataReady) return `<div class="card">收盤資料更新後（約台灣 14:40）才揭曉 B、C 組判斷。</div>`;
  if (!m.bSignal) return `<div class="card">B、C 組在起跑前一個交易日收盤後才產生第一筆訊號。</div>`;
  const b = m.bSignal, c = m.cSignal, dBuy = (p.items || []).find(x => x.act === 'open' && x.dir === 'long');
  const same = b.act === 'buy' ? !!(dBuy && dBuy.t === b.t) : b.act === 'sell' ? (p.items || []).some(x => x.act === 'close' && x.t === b.t) : !(p.items || []).some(x => x.act !== 'hold');
  return `<div class="card tight reveal"><b>成交日 ${m.X.slice(5)} 的三組決定</b>
  <table class="cmp"><tr><th></th><th>決定</th><th>依據</th></tr>
  <tr><td>B</td><td>${esc(b.text)}</td><td>固定規則</td></tr><tr><td>C</td><td>${esc(c.text)}${c.act === 'buy' ? '（待審）' : ''}</td><td>規則＋AI</td></tr>
  <tr><td>D 你</td><td>${esc(planText(p))}</td><td>個人判斷</td></tr></table>
  <div class="${same ? 'ok' : 'ng'}" style="margin-top:4px;font-weight:800">${same ? (b.act === 'buy' ? `和 B 同一檔（你上限 ${dBuy.maxLots}／B ${b.lots} 張）` : '你和 B 組相同') : '你和 B 組不同'}</div></div>`;
}
// v1.9.4 成交紀錄補寫理由和備註：存在「想法」（日期＋股票），後端不用改
const whyOf = (d, t) => { const x = (st.data.user.thoughts || []).find(z => z.id === d + '|' + t), m = x && /^理由：([^｜]*)(?:｜([\s\S]*))?$/.exec(x.text); return !x ? null : m ? { rs: m[1].split('、').filter(Boolean).map(TLM.reasonNow), note: m[2] || '' } : { rs: [], note: x.text }; };
const whyBtn = (d, t, txt) => `<button class="btn small" data-why="${d}|${t}">${txt || (whyOf(d, t) ? '✎ 看' : '＋')}</button>`;
// v1.9.19 理由直接寫在按鈕右邊（小字、最多兩行），點了看全文
function whyLine(d, t) { const w = whyOf(d, t); return `<div class="whl">${whyBtn(d, t, !w ? '＋ 補理由' : w.rs.length ? '✎ 看理由' : '✎ 勾理由')}${w ? `<span data-why="${d}|${t}">${w.rs.length ? `<b>${esc(w.rs.join('、'))}</b>` : ''}${w.rs.length && w.note ? '｜' : ''}${esc(w.note)}</span>` : ''}</div>`; }
// 理由統計：App 成交＋歷史區勾過理由的那幾天。一筆的理由＝自己勾的＋計畫寫的
function reasonRows() {
  const m = st.m, h = m.hist, to = h ? h.to : '', E = judged().filter(e => e.d1 && e.d1 > to), pr = e => { const p = m.plansBy[e.d0]; return p && (p.items || []).some(x => x.t === e.t && x.act === 'open' && x.dir === e.dir) ? p.reasons || [] : []; }, mine = (d, t) => { const w = whyOf(d, t); return w ? w.rs : []; };
  const R = E.map(e => ({ rs: mine(e.d0, e.t).concat(pr(e)), p: e.pnl })), D = {}; if (h) h.view.groups.filter(g => g.d <= to && mine(g.d, g.t).length).forEach(g => { const k = g.d + '|' + g.t; (D[k] = D[k] || { rs: mine(g.d, g.t), p: 0 }).p += g.p; });
  return { rows: R.concat(Object.values(D)).filter(x => x.rs.length), miss: [...new Set(E.filter(e => !mine(e.d0, e.t).length).map(e => e.d0 + '|' + e.t))].sort().reverse() };
}
function reasonCard() {
  const { rows, miss } = reasonRows(), S = TLD.reasonStats(rows, TLM.EXITR); if (!S.length && !miss.length) return ''; const v = x => x == null ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + (Math.abs(x) / 1e4).toFixed(1), M = S.filter(x => TLM.MIND.list.includes(x.r)), O = S.filter(x => !TLM.MIND.list.includes(x.r)), few = S.length && S.every(x => x.n < 10);
  const tb = (T, L) => L.length ? `<table class="cmp rst"><tr><th>${T}</th><th>次數</th><th>平均賺</th><th>平均賠</th><th>合計</th></tr>${L.map(x => `<tr><td>${esc(x.r)}${!few && x.n < 10 ? '＊' : ''}</td><td>${x.n}<small>賺 ${x.win}</small></td><td>${v(x.aw)}</td><td class="${x.al == null ? '' : 'ng'}">${v(x.al)}</td><td class="${ng(x.p)}"><b>${v(x.p)}</b></td></tr>`).join('')}</table>` : '';
  return fbox('rsn6', `理由統計${miss.length ? `　<b class="ng">${miss.length} 筆沒勾</b>` : ''}`, `<div class="card tight">${miss.slice(0, 5).map(k => `<button class="btn full rwt" data-why="${k}">${sd(k.slice(0, 10))} ${N[k.slice(11)]}：還沒勾理由 ›</button>`).join('')}${tb('當時的心態', M)}${tb('行情理由', O)}<div class="muted">${S.length ? `單位：萬元。${few ? '每個都不到 10 次，先不要下結論' : S.some(x => x.n < 10) ? '＊ 不到 10 次，先不要下結論' : ''}。一筆勾幾個就算幾次，合計不能相加；計畫寫的理由也算` : '勾了理由才會出現統計'}</div></div>`);
}
const bindWhy = () => document.querySelectorAll('[data-why]').forEach(b => b.onclick = () => whyModal(b.dataset.why));
// v1.9.15 想法最多 500 字；後端還沒更新就先用舊的上限
const whyMax = () => (st.data.user.thoughtMax || 210) - 100;
function whyModal(id) {
  const d = id.slice(0, 10), t = id.slice(11), w = whyOf(d, t) || { rs: [], note: '' }, S = new Set(w.rs);
  modal(`<div class="big">${sd(d)} ${N[t]}：為什麼做？</div><div class="whys">${[TLM.MIND].concat(TLM.REASON_GROUPS).map(g => `<div class="rg ${g.k}"><div class="rgl">${g.label}</div><div class="chips">${g.list.map(r => `<button class="chip ${S.has(r) ? 'sel' : ''}" data-wr="${r}">${r}</button>`).join('')}</div></div>`).join('')}</div><label>當時的想法</label><textarea id="whyNote" rows="5" maxlength="${whyMax()}" placeholder="例如：忍不住追低，沒有先算回補價">${esc(w.note)}</textarea><div class="muted" id="whyLeft"></div><button class="btn primary full" id="whySave">存</button><button class="btn full" data-close>取消</button>`);
  document.querySelectorAll('[data-wr]').forEach(b => b.onclick = () => { const r = b.dataset.wr; S.has(r) ? S.delete(r) : S.add(r); b.classList.toggle('sel', S.has(r)); });
  const W = $('#whyNote'), left = () => { $('#whyLeft').textContent = `還可以寫 ${Math.max(0, whyMax() - W.value.length)} 字`; }; W.oninput = left; left();
  $('#whySave').onclick = async () => { const note = $('#whyNote').value.trim().replace(/｜/g, '／').replace(/\r?\n+/g, '\n'), text = S.size ? `理由：${[...S].join('、')}${note ? '｜' + note : ''}` : note; if (!text && !whyOf(d, t)) return toast('請勾理由'); if (note && !S.size) { $('.whys').scrollTop = 0; return toast('請至少勾一個，才能統計'); } if (text.length > (st.data.user.thoughtMax || 200)) return toast('太長了，請少選幾個理由或縮短備註'); const b = $('#whySave'); b.disabled = true;
    try { const r = await api({ method: 'POST', body: { action: 'thought', id, text } }); if (!r.ok) throw new Error(r.error); const T = st.data.user.thoughts = (st.data.user.thoughts || []).filter(x => x.id !== id); if (text) T.push({ id, text, at: '' }); closeModal(); render(); toast(text ? '已存，在檢討頁的交易日記看得到' : '已清除'); } catch (e) { b.disabled = false; toast('沒有存成功：' + e.message); } };
}
const KIND_LIST = ['現買', '現賣', '資買', '資賣', '券賣', '券買'];
const qtyHint = f => { const v = +f.shares; return !(v > 0) ? '' : f.odd ? `${money(v)} 股` : `${v} 張＝${money(v * 1000)} 股`; };
function fillsCard() {
  const m = st.m, ff = st.fillForm || (st.fillForm = { date: m.today, time: '', t: '2492', kind: '現買', price: '', shares: '' });
  const sum = m.dAct.daily.length ? m.dAct.daily[m.dAct.daily.length - 1] : null;
  return `<div class="card" id="fillBox"><div class="ch"><b>⇄ 真實成交紀錄</b><span class="muted">照券商「成交回報」輸入</span></div>
  <div class="grid-in"><label>日期<input id="fDate" type="date" value="${ff.date}" max="${m.today}"></label><label>時間<input id="fTime" placeholder="09:06:57" value="${esc(ff.time)}"></label>
  <label>標的<select id="fT">${DL.TICKERS.map(t => `<option value="${t}" ${ff.t === t ? 'selected' : ''}>${N[t]}</option>`).join('')}</select></label>
  <label>交易別<select id="fKind">${KIND_LIST.map(k => `<option ${ff.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
  <label>成交價格<input id="fPrice" type="number" inputmode="decimal" step="0.05" value="${ff.price}"></label><label>成交數量（${ff.odd ? '股' : '張'}）<input id="fShares" type="number" inputmode="numeric" min="1" value="${ff.shares}" placeholder="${ff.odd ? '例：500' : '例：2'}"></label></div><div class="fq"><b id="fHint">${qtyHint(ff)}</b><button class="btn small" id="fUnit">${ff.odd ? '改用張' : '零股：改用股'}</button></div>
  <button class="btn primary full" id="fSave">記錄這筆</button>
  <label class="btn full" style="text-align:center;margin-top:8px">📷 讀截圖<input id="ocrFile" type="file" accept="image/*" multiple hidden></label><button class="btn full" id="clBtn">用 Claude 讀</button>${shotCard()}
  <details class="how"><summary>怎麼截圖、怎麼填？</summary><div class="szn"><b>委託明細</b>：有「已成交」的，買和賣都要<br><b>損益明細</b>：右下角有損益金額的；「--」不用<br>同一檔的圖，請一次選完</div><div class="muted">「理由」可以事後補，同一天同一檔共用一份。違規也要照實記錄，照算損益。點開卡片可以加行為標籤（例：開盤追價）或作廢。違規有 ${Object.keys(TLX.VT).length} 種：${Object.values(TLX.VT).join('、')}。開盤前有寫計畫的，09:30 前成交不算。截圖請先裁掉帳號；讀出的數字要你確認才存。截圖只暫存在手機，存入後就刪掉。</div></details>
  ${tradeList()}
  ${sum ? `<div class="muted">累計：已實現 ${money(sum.realizedCum)}｜未實現 ${money(sum.unreal)}｜合計 <b class="${cls(sum.cum)}">${money(sum.cum)}</b>｜手續費 ${+(m.dOpt.discAt(m.today) * 10).toFixed(1)} 折</div>` : ''}</div>`;
}
// v1.9.2 對不起來時，直接說缺什麼
function reconWhy(r) {
  if (r.old) { const P = ((st.m.hist || {}).pos || []).filter(o => o.t === r.t); return P.length ? `App 還留著 ${P.map(o => `${ACCT[o.a]} ${lotsTxt(o.q)} 張`).join('、')}，如果已經賣掉，就是少輸入這筆` : '張數都賣完了但金額不同，請檢查價格，或券商金額是不是同一檔全部加總'; }
  const F = st.m.dAct.fills.filter(f => f.date === r.date && f.t === r.t && !f.blocked), q = s => F.filter(f => (/買/.test(f.kind) ? 1 : -1) === s).reduce((a, f) => a + +f.shares, 0), b = q(1), s = q(-1); if (!F.length) return `${N[r.t]}還沒輸入成交，請傳這天的委託明細`;
  const o = st.m.dAct.open.find(x => x.t === r.t); if (o && o.dir === 'short' && s > b) return `還缺買回 ${lotsTxt(s - b)} 張，請傳「現買」的委託明細`; if (o && o.dir === 'long' && b > s) return `還缺賣出 ${lotsTxt(b - s)} 張，請傳「現賣」的委託明細`; return '買賣都有了但金額不同，請檢查價格、張數，或券商金額是不是同一檔全部加總';
}
// v1.9.18 當月總和：對帳單＋之後的成交，對過的以券商為準。view.daily 已經用了對得上的券商金額，這裡只補有差的
function monthSum(R, wait) {
  const m = st.m, h = m.hist, D = h ? h.view.daily : [], last = [R.length ? R[0].date : '', D.length ? D[D.length - 1].d : '', wait.length ? wait[0].slice(0, 10) : ''].sort().pop(), mo = last.slice(0, 7); if (!mo) return null; const inM = d => d.slice(0, 7) === mo, W = wait.filter(inM);
  const p = h ? D.filter(x => inM(x.d)).reduce((a, x) => a + x.p, 0) + R.filter(r => inM(r.date) && r.date > h.to && (r.unk || !r.ok)).reduce((a, r) => a + r.broker - (r.app || 0), 0) : R.filter(r => inM(r.date)).reduce((a, r) => a + r.broker, 0) + W.reduce((a, k) => a + m.dAct.recon[k], 0);
  return { mo, p: Math.round(p), wait: W.length, note: `${h ? `${+mo.slice(5)}/1 起的已實現，含對帳單` : 'App 開始後的已實現'}${W.length ? `。${W.length} 筆還沒對，先用 App 算的` : ''}` };
}
// v1.9.18 對帳：點哪一筆才填哪一筆，日期和股票固定；賺賠用按的，不用打負號（手機數字鍵盤沒有「-」）
function reconEdit() {
  const c = st.rc, m = st.m; if (!c) return '';
  return `<div class="rce" id="reconEd">${c.free ? `<div class="grid-in"><label>日期<input id="rDate" type="date" value="${c.d}" max="${m.today}"></label><label>股票<select id="rT"><option value="">請選</option>${DL.TICKERS.map(t => `<option value="${t}" ${t === c.t ? 'selected' : ''}>${N[t]}</option>`).join('')}</select></label></div>` : `<b>${sd(c.d)} ${N[c.t]}，券商損益多少？</b>`}
    <div class="rcs"><button class="btn ${c.sg === 'win' ? 'sel' : ''}" data-rcs="win">賺</button><button class="btn ${c.sg === 'loss' ? 'sel' : ''}" data-rcs="loss">賠</button><input id="rAmt" type="number" inputmode="numeric" placeholder="只打數字" value="${esc(c.amt)}" aria-label="券商損益金額"></div>
    <div class="rcb"><button class="btn primary" id="rSave">比對</button><button class="btn" id="rCancel">取消</button></div></div>`;
}
function reconCard() {
  const m = st.m, seen = {}, R = m.recons.slice().reverse().filter(r => { const k = r.date + '|' + r.t; return seen[k] ? false : (seen[k] = true); }).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const wait = Object.entries(m.dAct.recon).filter(([k, v]) => v != null && !seen[k]).map(([k]) => k).sort().reverse(), D3 = [...new Set(R.map(r => r.date))].slice(0, 3), V = R.filter(r => st.reconAll || !r.ok || D3.includes(r.date)), bad = R.filter(r => !r.ok).length, S = monthSum(R, wait), sm = v => (v > 0 ? '+' : '') + money(v);
  const row = r => { const k = r.date + '|' + r.t, on = st.rRow === k; return `<tr data-rrow="${k}" class="${on ? 'on' : ''}"><td>${sd(r.date)}</td><td>${N[r.t]}</td><td class="${ng(r.broker)}">${sm(r.broker)}</td><td class="${r.ok ? 'ok' : 'ng'}">${r.unk ? '看對帳單' : r.ok ? '✔' : '差 ' + money(Math.round(r.diff))}</td></tr>${r.ok ? '' : `<tr><td colspan="4" class="rwhy">⚠ App 算 ${money(Math.round(r.app))}。${reconWhy(r)}</td></tr>`}${on || !r.ok ? `<tr><td colspan="4" class="rop"><button class="btn small" data-rnew="${k}">改金額</button><button class="btn small" data-rdel="${k}">刪掉</button></td></tr>` : ''}`; };
  return `<details class="card tight" ${st.reconOpen ? 'open' : ''} id="reconBox"><summary>對帳（券商損益明細）　${wait.length ? `<b class="ng">${wait.length} 筆還沒對</b>` : bad ? `<b class="ng">${bad} 筆有差</b>` : R.length ? '<b class="ok">✔ 都對好了</b>' : ''}</summary>${wait.slice(0, 5).map(k => `<button class="btn full rwt ${st.rc && !st.rc.free && st.rc.d + '|' + st.rc.t === k ? 'sel' : ''}" data-rnew="${k}">${sd(k.slice(0, 10))} ${N[k.slice(11)]}：還沒對帳，填券商損益 ›</button>`).join('')}${reconEdit()}
  ${R.length || S ? `<table class="cmp rct"><tr><th>日期</th><th>股票</th><th>券商損益</th><th></th></tr>${V.map(row).join('')}${S ? `<tr class="sum"><td colspan="2">${+S.mo.slice(5)} 月總和</td><td class="${ng(S.p)}">${sm(S.p)}</td><td></td></tr>` : ''}</table>${S ? `<div class="muted">${S.note}</div>` : ''}` : '<div class="muted">還沒有對帳紀錄</div>'}
  <div class="rcf">${R.length > V.length ? `<button class="btn small" id="rAll">看全部 ${R.length} 筆</button>` : st.reconAll ? '<button class="btn small" id="rAll">只看 3 天</button>' : ''}${st.rc ? '' : '<button class="btn small" id="rFree">補別的日期</button>'}</div></details>`;
}
const rcOpen = c => { st.rc = { sg: '', amt: '', ...c }; st.reconOpen = true; st.rRow = ''; render(); const e = $('#reconEd'); if (e) e.scrollIntoView({ block: 'center' }); };
function bindRecon() {
  const box = $('#reconBox'); if (!box) return; box.ontoggle = () => { st.reconOpen = box.open; }; const c = st.rc, m = st.m;
  document.querySelectorAll('[data-rnew]').forEach(b => b.onclick = () => { const [d, t] = b.dataset.rnew.split('|'); rcOpen({ d, t }); });
  document.querySelectorAll('[data-rrow]').forEach(b => b.onclick = () => { st.rRow = st.rRow === b.dataset.rrow ? '' : b.dataset.rrow; render(); });
  document.querySelectorAll('[data-rdel]').forEach(b => b.onclick = async () => { const [d, t] = b.dataset.rdel.split('|'); if (!await confirmBox(`<div class="big">刪除對帳紀錄？</div><p>${sd(d)} ${N[t]}。成交紀錄不受影響。</p>`)) return; st.reconOpen = true; st.rRow = ''; const r = await api({ method: 'POST', body: { action: 'recondel', date: d, t } }).catch(e => ({ ok: false, error: e.message })); toast(r.ok ? '已刪除' : r.error); load(false); });
  { const a = $('#rAll'), f = $('#rFree'); if (a) a.onclick = () => { st.reconAll = !st.reconAll; render(); }; if (f) f.onclick = () => rcOpen({ d: m.today, t: '', free: true }); } if (!c || !$('#reconEd')) return;
  const sg = v => { c.sg = v; document.querySelectorAll('[data-rcs]').forEach(x => x.classList.toggle('sel', x.dataset.rcs === v)); }, inp = $('#rAmt');
  document.querySelectorAll('[data-rcs]').forEach(b => b.onclick = () => { sg(b.dataset.rcs); if (!inp.value) inp.focus(); });
  inp.oninput = () => { if (+inp.value < 0) { inp.value = Math.abs(+inp.value); sg('loss'); } c.amt = inp.value; }; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#rSave').click(); } };
  if (c.free) { $('#rDate').onchange = e => { c.d = e.target.value; }; $('#rT').onchange = e => { c.t = e.target.value; }; } $('#rCancel').onclick = () => { st.rc = null; render(); };
  $('#rSave').onclick = async () => {
    if (!c.t) return toast('請選股票'); if (!c.d || c.d > m.today) return toast('請選日期'); if (c.amt === '') return toast('請填金額'); if (+c.amt && !c.sg) return toast('請選「賺」或「賠」');
    const v = c.sg === 'loss' ? -c.amt : +c.amt, k = c.d + '|' + c.t, app = m.dAct.recon[k], old = m.recons.slice().reverse().find(r => r.date + '|' + r.t === k), nm = `${sd(c.d)} ${N[c.t]}`, w = x => x < 0 ? '賠 ' + money(-x) : '賺 ' + money(x);
    if (v && app != null && Math.abs(v + app) <= 1) { if (!await confirmBox(`<div class="big">賺和賠選反了嗎？</div><p>${nm}：App 算的是${w(Math.round(app))}，你選的是${w(v)}。</p>`)) return; }
    else if (old && old.ok && !old.unk && old.broker !== v && !await confirmBox(`<div class="big">這筆已經對好了</div><p>${nm} 原本是${w(old.broker)}，要改成${w(v)}嗎？</p>`)) return;
    const b = $('#rSave'); if (b) b.disabled = true; const r = await api({ method: 'POST', body: { action: 'recon', date: c.d, t: c.t, broker: v } }).catch(e => ({ ok: false, error: '沒有存成功：' + e.message })); if (!r.ok) { if (b) b.disabled = false; return toast(r.error); }
    st.rc = null; st.reconOpen = true; await load(false); const z = st.m.recons.slice().reverse().find(x => x.date + '|' + x.t === k); toast(z && !z.unk ? (z.ok ? `✔ ${nm} 對好了` : `${nm} 差 ${money(Math.round(z.diff))}`) : '已存'); };
}
// v1.9.14 計畫送錯：到成交日開盤前可以作廢重寫，舊的保留在試算表。看過 B、C 判斷後才作廢，重寫的會註明
async function voidPlan() {
  const m = st.m, p = m.planX, seen = !!m.dataReady; if (!p) return; if (!Array.isArray(st.data.user.plansVoid)) return toast('要先更新 Apps Script（v1.9.14）才能作廢');
  const how = await new Promise(res => { modal(`<div class="big">作廢 ${dayBig(m.X)} 的計畫？</div><p>${esc(planText(p))}</p><p>舊的會保留紀錄，不算數。</p>${seen ? '<p class="ng">你已經看過 B、C 的判斷，重寫的計畫會註明「看過後重寫」。</p>' : ''}<button class="btn primary full" id="pvNo">整張不要</button><button class="btn full" id="pvEdit">改一改再送</button><button class="btn full" id="pvBack">取消，不作廢</button>`); [['#pvNo', 'no'], ['#pvEdit', 'edit'], ['#pvBack', '']].forEach(([q, v]) => { $(q).onclick = () => { closeModal(); res(v); }; }); }); if (!how) return;
  const r = await api({ method: 'POST', body: { action: 'planvoid', id: p.id, seen } }).catch(e => ({ ok: false, error: '沒有作廢：' + e.message })); if (!r.ok) return toast(r.error);
  const f0 = { items: (p.items || []).length ? p.items.map(x => ({ ...newItem(), t: x.t, act: x.act, dir: x.dir || 'long', mode: x.mode || '', maxLots: x.maxLots, inval: x.inval || '' })) : [newItem()], none: !(p.items || []).length, reasons: p.reasons || [], conf: p.conf || null, note: p.note || '', late: false, lateDate: m.today, modify: false, step: 1 };
  clearDraft(); st.form = how === 'edit' ? f0 : null; if (how === 'edit') saveDraft(); st.sent = null; toast(how === 'edit' ? '已作廢，改好要再按送出' : `${sd(m.X)} 的計畫已作廢，沒有留草稿`); (st.fOpen = st.fOpen || {}).plan = true; await load(false); const e = $('#planBox'); if (st.page === 'decide' && e) window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10));
}
// 沒填完：捲到那一格，框紅
function need(msg, id) { toast(msg); const e = document.getElementById(id); if (e) { document.querySelectorAll('.needed').forEach(x => x.classList.remove('needed')); e.classList.add('needed'); e.scrollIntoView({ block: 'center' }); } }
// 缺什麼、在第幾步：下一步只查到目前這一步，送出查全部
function planMiss(f, upto) {
  const m = st.m, X = m.fillFor(TLM.nowTW()), L = [], add = (step, msg, id) => { if (step <= upto) L.push({ step, msg, id }); }, items = f.none ? [] : f.items.filter(it => it.t || it.act);
  if (!f.none && !items.length) add(1, '請選哪一檔，或按「今天不交易」', 'nt0');
  if (pickOn(f) && !String(f.pickCond || '').trim()) add(1, '二選一：請寫怎麼選', 'pPickC');
  for (const it of items) { const n = f.items.indexOf(it), op = it.act === 'open'; if (!it.t) add(1, '請選哪一檔', 'nt' + n); if (!it.act) add(1, '請選進場、出場或持有', 'na' + n); if (!op || !it.t || f.late) { if (op && it.stopT && !+it.stop) add(2, '請填停損價，或按「自動 3%」', 'ns' + n); continue; }
    if (wonOn(X).includes(it.t)) add(1, `${N[it.t]}前一個交易日賺錢，這天不做`, 'nt' + n); if (!it.mode) add(1, '請選當沖還是留倉', 'nm' + n);
    if (it.stopT && !+it.stop) add(2, '請填停損價，或按「自動 3%」', 'ns' + n); if (+it.stop && +it.entry && Math.abs(+it.stop / +it.entry - 1) > 0.0301) add(2, '停損不能比 3% 寬', 'ns' + n);
    const B = blocks({ t: it.t, dir: it.dir, mode: it.mode, entry: planEntry(it), touched: '' }).filter(x => m.busy === '' || X === m.orderDay || !/^這天/.test(x)); if (B.length) add(2, N[it.t] + '：' + B[0], 'ne' + n);
    if (it.mode === 'over' && +it.tgt && (it.dir === 'short' ? +it.tgt >= planEntry(it) : +it.tgt <= planEntry(it))) add(2, `目標價要${it.dir === 'short' ? '低' : '高'}於進場價`, 'ng' + n);
    if (!String(it.inval || '').trim()) add(3, '請寫「什麼情況代表我看錯了」', 'nv' + n); }
  if (!f.conf) add(3, '請選信心程度', 'ncf');
  if (!f.late) items.forEach(it => { if (it.act === 'open' && it.dir === 'short' && it.t && it.t !== '0053' && !it.ack) add(3, '放空要先按「我知道可能買不回來」', 'nk' + f.items.indexOf(it)); });
  return L.sort((a, b) => a.step - b.step)[0] || null;
}
function planOk(f, upto) { const x = planMiss(f, upto); if (!x) return true; if (wzStep(f) && wzStep(f) !== x.step) wzGo(x.step); need(x.msg, x.id); return false; }
async function submitPlan() {
  const m = st.m, f = st.form; if (!planOk(f, 3)) return;
  const items = f.none ? [] : f.items.filter(it => it.t || it.act);
  const body = { action: 'plan', items: items.map(it => ({ t: it.t, act: it.act, dir: it.act === 'open' ? it.dir : '', mode: it.act === 'open' ? it.mode : '', maxLots: +it.maxLots || 0, stop: it.stop === '' ? '' : +it.stop, inval: it.act === 'open' ? String(it.inval || '').trim() : '' })),
    reasons: f.reasons, conf: f.conf, note: [f.note, !f.late && !f.modify && (st.data.user.plansVoid || []).some(x => x.seen && x.fill === m.fillFor(TLM.nowTW())) && !/看過後重寫/.test(f.note) ? '看過後重寫' : ''].concat(f.late ? [] : items.filter(it => it.act === 'open' && it.mode === 'over' && +it.tgt).map(it => `目標 ${N[it.t]} ${+it.tgt}`)).filter(Boolean).join('｜'), late: f.late, fill: f.late ? f.lateDate : '', device: 'pwa ' + APP_VERSION, pick: pickOn(f), pickCond: pickOn(f) ? String(f.pickCond).trim() : '' };
  const fill = f.late ? f.lateDate : m.fillFor(TLM.nowTW());
  const warn = TLM.reasonWarn(body.items, body.reasons);
  const ok = await confirmBox(`<div class="big">確認送出計畫？</div><p>成交日 <b class="pday">${dayBig(fill)}</b>${f.late ? '（補登）' : ''}<br>${esc(planText({ items: body.items }))}<br>理由：${esc(body.reasons.join('、') || '—')}${!f.late && mixD(fill) === true && body.items.some(x => x.act === 'open' && x.mode === 'day') ? '<br><b class="ng">⚠ 多空不明還要當沖，做了算違規</b>' : ''}${body.items.filter(x => x.inval).map(x => `<br>${N[x.t]}看錯的條件：${esc(x.inval)}`).join('')}<br>信心：${f.conf}</p>${warn.length ? `<p class="ng"><b>⚠ ${warn.join('；')}</b></p>` : ''}${(() => { const z = f.none ? { n: 0 } : sizingTotal(f); return z.n && z.over ? `<p class="ng"><b>⚠ 碰到停損約虧 ${money(z.sum)}，超過每日上限 ${money(m.loss.lim.limit)}</b></p>` : ''; })()}<p class="ng">送出後不可修改${f.modify ? '' : '，並揭曉 B、C 組判斷'}。${f.modify || f.late ? '' : '真的送錯，開盤前可以作廢重寫。'}</p>`);
  if (!ok) return;
  const r = await api({ method: 'POST', body }).catch(e => ({ ok: false, error: '沒有送出：' + e.message + '。填的內容還在' }));
  if (!r.ok) return toast(r.error);
  toast(r.after ? '已記錄（看過後想改，不採用）' : `已送出，成交日 ${r.fill}`);
  clearDraft(); st.form = null; const at = st.page === 'decide'; if (at) st.sent = { top: !f.late && !r.after, t: f.late ? `${sd(fill)} 補登完成` : r.after ? '已記錄（不採用）' : '', x: planText({ items: body.items }) }; await load(false); if (at && st.page === 'decide') window.scrollTo(0, 0);
}
async function saveFill() {
  const ff = st.fillForm, b = { action: 'fill', date: $('#fDate').value, time: $('#fTime').value.trim(), t: $('#fT').value, kind: $('#fKind').value, price: +$('#fPrice').value, shares: Math.round(+$('#fShares').value * (ff.odd ? 1 : 1000)) };
  Object.assign(ff, { date: b.date, time: b.time, t: b.t, kind: b.kind, price: $('#fPrice').value, shares: $('#fShares').value });
  if (!b.time || !b.price || !b.shares) return toast('請填時間、價格、數量'); if (!ff.odd && !Number.isInteger(+$('#fShares').value)) return toast('張數要是整數；零股請按「改用股」'); if (b.shares > 100000 && !await confirmBox(`<div class="big">${lotsTxt(b.shares)} 張？</div><p>等於 ${money(b.shares)} 股。是不是把股數打成張數了？</p>`)) return;
  const r = await api({ method: 'POST', body: b });
  if (!r.ok) return toast(r.error);
  toast(r.status === 'old' ? '已記錄：App 開始前的部位，不算進 D 組' : r.viol && r.status !== 'over' ? `已記錄，標記違規：${r.text}` : `已記錄 ${N[b.t]} ${b.kind} ${lotsTxt(b.shares)} 張`); ff.time = ''; ff.price = ''; ff.shares = ''; await load(false);
}

// ---------- v1.2.1 讀成交截圖（Gemini，後端呼叫；失敗自動重試 2 次） ----------
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res({ mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('讀不到這張圖')); };
    img.src = url;
  });
}
// v1.9.17 截圖先存在手機（IndexedDB，不上傳到別的地方），讀不到也不用重選；存入後自動刪掉
const shotDb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('tradelab-shots', 1); o.onupgradeneeded = () => o.result.createObjectStore('q'); o.onerror = () => rej(o.error); o.onsuccess = () => { const db = o.result, t = db.transaction('q', mode), q = fn(t.objectStore('q')); t.oncomplete = () => { db.close(); res(q && q.result); }; t.onabort = t.onerror = () => { db.close(); rej(t.error); }; }; });
let shotQ = null, shotBusy = false, shotKept = true, shotTm;   // shotQ：{ at, images, later, parts: [{ a, b, rid, t0, st: wait|run|done|fail, records, model, tries, error }] }
const shotSave = async () => { try { await shotDb('readwrite', o => shotQ ? o.put(shotQ, 'cur') : o.delete('cur')); shotKept = true; } catch (e) { shotKept = false; } };
const shotState = () => { const q = shotQ; return !q ? '' : !q.parts.length ? 'later' : q.parts.some(p => p.st === 'run' || p.st === 'wait') ? 'run' : q.parts.every(p => p.st === 'done') ? 'done' : 'fail'; };
const shotOpen = () => !$('#modal').hidden && !!$('#shotBox'), sleep = ms => new Promise(r => setTimeout(r, ms));
const shotFails = () => shotQ.parts.filter(p => p.st === 'fail').map(p => `第 ${p.a + 1}${p.b - p.a > 1 ? `～${p.b}` : ''} 張：${p.error}`);
const shotDrop = async () => { shotQ = null; await shotSave(); };
const shotDraw = () => { if (['home', 'decide'].includes(st.page) && $('#modal').hidden && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render(); };
async function ocrPick(files) {
  files = Array.from(files || []); if (!files.length) return; if (shotBusy) return toast('上一批還在讀，請等一下');
  try {
    const old = shotQ && shotQ.images.length ? shotQ : null, images = []; for (const f of files) images.push(await shrinkImage(f));
    if (old && shotState() !== 'done' && await confirmBox(`<div class="big">之前還有 ${old.images.length} 張沒讀</div><p>要跟這次的 ${files.length} 張一起讀嗎？按取消，只讀這次的，之前的會刪掉。</p>`)) images.unshift(...old.images);
    shotQ = { at: TLM.nowTW(), images, later: false, parts: [] }; await shotSave();
  } catch (e) { modal(`<div class="big">讀取失敗</div><p class="ng">${esc(e.message)}</p><button class="btn full" data-close>關閉</button>`); return; }
  shotRun(6);
}
// 一批最多 6 張；再試一次改成 2 張一批。已經讀好的不重讀
async function shotRun(size) {
  const q = shotQ; if (!q || shotBusy) return; shotBusy = true; const nu = [];
  (q.parts.length ? q.parts.filter(p => p.st !== 'done') : [{ a: 0, b: q.images.length }]).forEach(p => { for (let i = p.a; i < p.b; i += size) nu.push({ a: i, b: Math.min(p.b, i + size), st: 'wait' }); });
  q.parts = q.parts.filter(p => p.st === 'done').concat(nu).sort((x, y) => x.a - y.a); q.later = false; shotProg();
  try { for (const p of nu) { await shotOne(p); if (shotQ !== q) return; } } finally { shotBusy = false; clearInterval(shotTm); } shotEnd();
}
async function shotOne(p) {
  p.rid = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); p.t0 = Date.now(); p.st = 'run'; await shotSave(); let x;
  try { x = await api({ method: 'POST', body: { action: 'ocr', rid: p.rid, images: shotQ.images.slice(p.a, p.b) } }, 150000); } catch (e) { x = await shotWait(p); } await shotPut(p, x);
}
async function shotPut(p, x) {
  if (x.ok && !x.records) x = { ok: false, error: '後端還是舊版，請更新 Code.gs 並重新部署' };
  if (x.ok) Object.assign(p, { st: 'done', records: x.records, model: x.model, tries: x.tries || 1 }); else Object.assign(p, { st: 'fail', error: x.error }); await shotSave();
}
// 手機沒等到：後端可能還在讀，每 6 秒問一次結果，最多到第 6 分鐘
async function shotWait(p) {
  let none = 0, bad = 0; for (;;) {
    try { const g = await api({ method: 'POST', body: { action: 'ocrget', rid: p.rid } }, 20000); bad = 0; if (!g.ok) return { ok: false, error: /未知/.test(g.error) ? '後端還是舊版，請更新 Code.gs 並重新部署' : g.error }; if (g.st === 'done') return g.r; if (g.st === 'none' && ++none > 1) return { ok: false, error: '沒有傳到後端，請再試一次' }; } catch (e) { if (++bad > 4) return { ok: false, error: '網路不穩，請再試一次' }; }
    if (Date.now() - p.t0 > 360000) return { ok: false, error: '超過 6 分鐘還沒讀好' }; await sleep(6000); }
}
function shotProg() {
  const q = shotQ, t0 = Date.now(), txt = () => { const s = Math.round((Date.now() - t0) / 1000), d = q.parts.filter(p => p.st === 'done').length; return `已經 ${s} 秒${q.parts.length > 1 ? `，讀好 ${d}／${q.parts.length} 批` : ''}。${s < 40 ? '通常 10～30 秒' : 'Gemini 比較慢，還在讀，結果不會丟掉'}`; };
  modal(`<div id="shotBox"><div class="big">讀取截圖中…</div><p>共 ${q.images.length} 張</p><p id="shotT">${txt()}</p><button class="btn full" data-close id="shotBg">先做別的，讀好會通知</button></div>`);
  clearInterval(shotTm); shotTm = setInterval(() => { const e = $('#shotT'); if (e) e.textContent = txt(); }, 1000);
}
function shotEnd() {
  const open = shotOpen(), s = shotState(), any = s && shotQ.parts.some(p => p.st === 'done' && p.records.length); if (!s) return; if (s === 'fail') shotSave();
  if (open) return any ? shotShow() : shotFail(); if (st.m) { toast(any ? '截圖讀好了，請確認' : '截圖沒有讀成功，之後可以再讀'); shotDraw(); }
}
function shotShow() {
  const D = shotQ.parts.filter(p => p.st === 'done'), records = D.flatMap(p => p.records); if (!records.length) return shotFail();
  st.ocr = { ...DL.ocrNormalize(records, TLM.nowTW().slice(0, 10)), count: records.length, tries: Math.max(...D.map(p => p.tries || 1)), models: [...new Set(D.map(p => p.model).filter(Boolean))], fails: shotFails(), imgs: shotQ.images.length }; showOcr();
}
function shotFail() {
  const F = shotFails(), n = shotQ.images.length;
  modal(`<div class="big">讀取失敗</div><p class="ng">${esc(F.join('；') || '圖上沒有讀到交易')}</p><button class="btn primary full" id="shAgain">再試一次（一次 2 張）</button><button class="btn full" id="shClaude">用 Claude 讀</button><button class="btn full" id="shLater">晚點再讀</button><button class="btn full" id="shHand">改用手動輸入</button>`);
  $('#shAgain').onclick = () => { if (!F.length) shotQ.parts = []; shotRun(2); }; $('#shClaude').onclick = claudeModal;
  $('#shLater').onclick = async () => { shotQ.later = true; await shotSave(); closeModal(); render(); toast(shotKept ? `${n} 張已留在手機，首頁可以再讀` : '這支手機不能存圖，關掉 App 後要重新選圖'); };
  $('#shHand').onclick = async () => { await shotDrop(); closeModal(); render(); };
}
// 首頁和成交紀錄：還沒讀的、讀好還沒存的
function shotCard() {
  const s = shotState(); if (!s) return ''; const n = shotQ.images.length, t = `${sd(shotQ.at.slice(0, 10))} 台 ${shotQ.at.slice(11, 16)}`; if (s === 'run') return `<div class="card shot"><b>正在讀 ${n} 張截圖…</b><div class="muted">可以先做別的，讀好會通知</div></div>`;
  if (s === 'done' || shotQ.parts.some(p => p.st === 'done' && p.records.length)) return `<div class="card shot"><b>${n} 張截圖讀好了，還沒存</b>${s === 'fail' ? '<div class="ng">有幾張沒讀到，存完可以再讀</div>' : ''}<button class="btn primary full" data-shot="show">看結果，確認存入 ›</button><button class="btn small" data-shot="drop">不要了，刪掉</button></div>`;
  return `<div class="card shot"><b>還有 ${n} 張截圖沒讀</b><span class="muted">　${t}</span><div class="shb"><button class="btn primary" data-shot="again">再讀一次</button><button class="btn" data-shot="claude">用 Claude 讀</button><button class="btn" data-shot="drop">刪掉</button></div></div>`;
}
function bindShot() {
  document.querySelectorAll('[data-shot]').forEach(b => b.onclick = async () => { const k = b.dataset.shot; if (k === 'show') return shotShow(); if (k === 'claude') return claudeModal(); if (k === 'again') return shotRun(2); if (await confirmBox(`<div class="big">刪掉這 ${shotQ.images.length} 張？</div><p>只刪 App 裡暫存的，手機相簿裡的還在。已經存入的成交不受影響。</p>`)) { await shotDrop(); render(); } });
}
// 開 App 時接回上次沒讀完的
async function shotInit() {
  try { shotQ = (await shotDb('readonly', o => o.get('cur'))) || null; } catch (e) { return; } if (!shotQ) return; const R = shotQ.parts.filter(p => p.st === 'run'); shotQ.parts.forEach(p => { if (p.st === 'wait') Object.assign(p, { st: 'fail', error: '還沒讀' }); });
  if (R.length) { shotBusy = true; shotDraw(); try { for (const p of R) await shotPut(p, await shotWait(p)); } finally { shotBusy = false; } shotEnd(); } else { await shotSave(); shotDraw(); }
}
// v1.9.17 用 Claude 讀：複製指令＋附圖 → 貼回來，走同一個確認畫面。不用金鑰、不用付費 API
const OCR_ASK = [
  '你是台灣券商 App 截圖的資料擷取工具。只擷取看得到的文字，不要猜測、不要計算、不要補資料，看不清楚就填 null。',
  '截圖可能有三種：order＝委託明細／委託回報（有委託時間、狀態、委託價、委託數量、成交數量）；fill＝成交回報／成交明細（每一筆成交的時間、成交價、成交股數）；pnl＝已實現損益明細（日期、交易別如現沖賣、價格、股數、手續費、交易稅、損益）。',
  '委託明細的版面：上方有「委託日期」「委託書號」，下方表格欄位是 時間／狀態／價位／數量。「委託成功」那一列輸出一個 order（price＝價位、qty＝數量）；每一個「已成交」列各輸出一個 fill（time、fillPrice＝價位、filled＝數量），並帶上同一個委託書號和日期。這種圖通常沒有股票名稱和買賣別，沒有就填 null，不要猜。',
  'color：「已成交」文字的顏色，填 red 或 green，看不出來就填 null。委託書號大小寫要照圖上寫。',
  '一張圖可能有好幾筆，每一筆輸出一個 record。數字去掉千分位逗號。股數用「股」（1 張＝1000 股）。',
  '欄位：type（order/fill/pnl）、date（照圖上寫的，如 2026/12/17 或 12/21）、time（照圖上寫的，如 09:08:19）、name（股票名稱）、code（股票代號，沒有就 null）、side（照圖上的交易別原文，如 現沖賣、現賣ROD、融資買、現股買進）、price（委託價或明細上的價格）、fillPrice（成交價或成交均價，沒有就 null）、qty（委託數量）、filled（成交股數；委託失敗或沒成交填 0）、status（照圖上的狀態原文，如 委託失敗、全部成交）、orderNo（委託書號）、fee（手續費）、tax（交易稅）、pnl（損益，虧損為負數）。pnl 只取右下角的損益金額；右下角是「--」就填 null，不要拿右上角的收付金額（例如現沖買的 -1,508,574）當損益。',
  '只輸出 JSON：{"records":[...]}'
].join('\n');
function ocrParse(t) {
  const s = String(t || '').replace(/[“”]/g, '"'), P = x => { try { return JSON.parse(x); } catch (e) { return null; } }, cut = (a, b) => { const i = s.indexOf(a), j = s.lastIndexOf(b); return i >= 0 && j > i ? P(s.slice(i, j + 1)) : null; }, j = cut('{', '}') || cut('[', ']'), R = Array.isArray(j) ? j : j && (j.records || (j.type ? [j] : null)); return Array.isArray(R) && R.length && R.every(x => x && typeof x === 'object') ? R : null;
}
function claudeModal() {
  const q = shotQ, n = q ? q.images.length : 0, files = n ? q.images.map((x, i) => { const b = atob(x.data), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k); return new File([u], `trade${i + 1}.jpg`, { type: 'image/jpeg' }); }) : [], can = n && navigator.canShare && navigator.canShare({ files });
  modal(`<div class="big">用 Claude 讀</div><div class="cl"><b>1　複製指令</b><button class="btn primary full" id="clCopy">複製指令</button></div>
    <div class="cl"><b>2　到 Claude 貼上，附上${n ? `同樣的 ${n} 張` : ''}截圖</b>${can ? '<button class="btn full" id="clShare">分享截圖（選 Claude）</button>' : ''}<a class="btn full" href="https://claude.ai/new" target="_blank" rel="noopener">打開 Claude</a><div class="muted">截圖請先裁掉帳號和姓名</div></div>
    <div class="cl"><b>3　把 Claude 的回覆整段貼回來</b><textarea id="clTxt" rows="5" placeholder="長按這裡，貼上"></textarea><button class="btn primary full" id="clGo">讀取貼上的內容</button></div><button class="btn full" data-close>關閉</button>`);
  $('#clCopy').onclick = () => navigator.clipboard.writeText(OCR_ASK).then(() => toast('指令已複製'), () => { $('#clTxt').value = OCR_ASK; $('#clTxt').select(); toast('請自己複製下面這段'); });
  const sh = $('#clShare'); if (sh) sh.onclick = () => navigator.share({ files }).catch(() => {});
  $('#clGo').onclick = () => { const R = ocrParse($('#clTxt').value); if (!R) return toast('看不懂這段內容，請把 Claude 的回覆整段貼上'); st.ocr = { ...DL.ocrNormalize(R, TLM.nowTW().slice(0, 10)), count: R.length, tries: 1, models: ['Claude'], fails: [], imgs: n || '—', claude: true }; showOcr(); };
}
function showOcr() {
  const r = st.ocr, ex = st.m.dAct.fills;
  r.fills.forEach(f => { if (f.dup == null) f.dup = DL.ocrDup(f, ex); if (f.use == null) f.use = !f.dup; });
  r.recons.forEach(x => { if (x.use == null) x.use = true; });
  const tSel = (v, id) => `<select data-o="${id}|t"><option value="">請選</option>${DL.TICKERS.map(t => `<option value="${t}" ${v === t ? 'selected' : ''}>${N[t]}</option>`).join('')}</select>`;
  const kSel = (v, id) => `<select data-o="${id}|kind"><option value="">請選</option>${KIND_LIST.map(k => `<option ${v === k ? 'selected' : ''}>${k}</option>`).join('')}</select>`;
  const fr = r.fills.map((f, i) => `<div class="ocr-row ${f.dup ? 'dup' : ''}"><label class="chk"><input type="checkbox" data-o="f${i}|use" ${f.use ? 'checked' : ''}> <b>成交 ${i + 1}</b>${f.orderNo ? `　書號 ${esc(f.orderNo)}` : ''}</label>
    <div class="grid-in"><label>日期<input type="date" data-o="f${i}|date" value="${f.date}"></label><label>成交時間<input data-o="f${i}|time" value="${esc(f.time)}" placeholder="09:06:57"></label>
    <label>標的${tSel(f.t, 'f' + i)}</label><label>交易別${kSel(f.kind, 'f' + i)}</label>
    <label>成交價<input type="number" inputmode="decimal" step="0.05" data-o="f${i}|price" value="${f.price == null ? '' : f.price}"></label><label>${f.shares % 1000 ? '股數' : '張數'}<input type="number" inputmode="numeric" data-o="f${i}|${f.shares % 1000 ? 'shares' : 'lots'}" value="${f.shares % 1000 ? f.shares : f.shares / 1000}"></label></div>
    ${f.orderTime ? `<div class="muted">委託 ${esc(f.orderTime)}${f.orderPrice ? ' @' + f.orderPrice : ''}</div>` : ''}
    ${f.info ? `<div class="muted">${esc(f.info)}</div>` : ''}${f.note ? `<div class="ng">${esc(f.note)}</div>` : ''}${f.dup ? '<div class="ng">⚠ 已經有一樣的紀錄，可能重複（預設不勾）</div>' : ''}</div>`).join('');
  const rr = r.recons.map((x, i) => `<div class="ocr-row"><label class="chk"><input type="checkbox" data-o="r${i}|use" ${x.use ? "checked" : ""}><span>對帳 ${sd(x.date)} ${N[x.t]}：<b class="${ng(x.broker)}">${money(x.broker)}</b>${x.n > 1 ? `（${x.n} 筆加總）` : ""}</span></label></div>`).join('');
  const sk = r.skipped.length ? `<div class="muted">略過 ${r.skipped.length} 筆：${r.skipped.map(x => esc(x.why)).join('；')}</div>` : '';
  modal(`<div class="big">讀到的資料（請核對）</div><div class="muted">${r.imgs} 張圖，讀到 ${r.count} 列資料${r.tries > 1 ? `，第 ${r.tries} 次才讀成功` : ''}${r.models && r.models.length ? `（${esc(r.models.join('、'))}）` : ''}。${(r.models || []).some(x => /lite/.test(x)) ? '<b class="ng">這次用輕量模型，價格和張數請仔細核對。</b>' : ''}數字跟截圖一樣再按存入。</div>${r.fails.length ? `<div class="ng">⚠ 有圖沒讀到，請重讀：${r.fails.map(esc).join('；')}</div>` : ''}
    ${fr || '<p>沒有讀到成交。</p>'}${rr}${sk}
    ${r.fills.length || r.recons.length ? '<button class="btn primary full" id="ocrSave">確認存入勾選的</button>' : ''}<button class="btn full" id="ocrCancel">取消</button>`);
  const box = $('#modal');
  box.querySelectorAll('[data-o]').forEach(el => el.onchange = () => {
    const [id, k] = el.dataset.o.split('|'), o = id[0] === 'f' ? r.fills[+id.slice(1)] : r.recons[+id.slice(1)];
    if (k === 'lots') { o.shares = Math.round(+el.value * 1000); return; }
    o[k] = el.type === 'checkbox' ? el.checked : (k === 'price' || k === 'shares') ? (el.value === '' ? null : +el.value) : el.value;
  });
  $('#ocrCancel').onclick = () => { st.ocr = null; closeModal(); render(); if (shotQ) toast('還沒存，首頁可以再打開'); };
  const sv = $('#ocrSave'); if (sv) sv.onclick = ocrSave;
}
async function ocrSave() {
  const r = st.ocr, fs = r.fills.filter(f => f.use).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), rs = r.recons.filter(x => x.use);
  for (const f of fs) if (!f.date || !f.time || !f.t || !f.kind || !f.price || !f.shares) return toast('勾選的成交要有日期、時間、標的、交易別、價格、數量');
  const hv = fs.find(f => f.shares > 100000); if (hv && !await confirmBox(`<div class="big">${N[hv.t]} ${lotsTxt(hv.shares)} 張？</div><p>等於 ${money(hv.shares)} 股，是不是打錯了？</p>`)) return showOcr();
  const bad = [];
  let okN = 0;
  modal('<div class="big">存入中…</div>');
  for (const f of fs) {
    const x = await api({ method: 'POST', body: { action: 'fill', date: f.date, time: f.time, t: f.t, kind: f.kind, price: f.price, shares: f.shares, orderNo: f.orderNo, orderTime: f.orderTime, src: 'ocr' } });
    if (x.ok) { okN++; if (x.viol && x.status !== 'over') bad.push(`${N[f.t]} ${f.kind} ${f.time}：已存，標記違規（${x.text}）`); } else bad.push(`${N[f.t]} ${f.kind} ${f.time}：${x.error}`);
  }
  let rN = 0;
  for (const x of rs) { const y = await api({ method: 'POST', body: { action: 'recon', date: x.date, t: x.t, broker: x.broker, note: '截圖' } }); if (y.ok) rN++; else bad.push('對帳：' + y.error); }
  st.ocr = null;   // 存好就刪掉手機裡的暫存圖；沒讀到的那幾張留著
  if (shotQ) { const L = r.claude ? [] : shotQ.parts.filter(p => p.st === 'fail'); if (L.length && okN + rN) { shotQ.images = L.flatMap(p => shotQ.images.slice(p.a, p.b)); shotQ.parts = []; shotQ.later = true; await shotSave(); } else await shotDrop(); }
  if (bad.length) modal(`<div class="big">存入 ${okN} 筆成交、${rN} 筆對帳</div><p class="ng">${bad.map(esc).join('<br>')}</p><button class="btn full" data-close>關閉</button>`);
  else { closeModal(); toast(`已存入 ${okN} 筆成交${rN ? `、${rN} 筆對帳` : ''}`); }
  if (rN) st.reconOpen = true;
  await load(false);
}

// ---------- ③ 紀律與 AI ----------
function rulesBC() {
  const m = st.m;
  if (!m.revealed) return `<div class="card lock"><div class="big">🔒 先送出開盤前計畫</div><p>成交日 ${m.X} 的 B、C 組判斷，要等你在「決定」頁送出計畫後才顯示，避免影響你的判斷。</p><button class="btn primary" data-go="decide">去填寫</button></div>` + diffTable();
  if (!m.dataReady) return `<div class="card lock">收盤資料尚未更新（約台灣 14:40）。</div>` + diffTable();
  if (!m.bSignal) return `<div class="card lock">B、C 組在起跑前一個交易日（${m.runStart} 的前一個交易日）收盤後才產生第一筆訊號。</div>`;
  const B = m.R.B, dg = m.diag;
  let h = `<h2>B 組：${m.bSignal.text}</h2>`;
  const ck = v => `<span class="${v ? 'ok' : 'ng'}">${v ? '✔' : '✘'}</span>`;
  h += `<div class="card tight"><table class="cmp nw"><tr><th>股票</th><th>收盤</th><th>PE<br><small>近兩季</small></th><th>P25</th><th>P75</th><th>EPS</th><th>≤P25</th><th>5日線</th></tr>${dg.map(d => `<tr><td>${d.name}</td><td>${d.close.toFixed(1)}</td><td>${d.pe ? d.pe.toFixed(1) : '—'}</td><td>${d.p25 ? d.p25.toFixed(1) : '—'}</td><td>${d.p75 ? d.p75.toFixed(1) : '—'}</td><td>${ck(d.epsOk)}</td><td>${ck(d.peOk)}</td><td>${ck(d.above)}</td></tr>`).join('')}</table>
    <div class="muted">${dg.map(d => `${d.name} 分位 P${d.pct != null ? Math.round(d.pct) : '—'}${B.cd[d.t] ? `・冷靜期剩 ${Math.max(0, 20 - (m.M.cal.filter(x => x >= m.runStart).length - 1 - B.cd[d.t].i))} 天` : ''}`).join('｜')}</div></div>`;
  if (B.pos) {
    const p = B.pos, d = dg.find(x => x.t === p.t), v = p.sh * d.close + p.inc;
    h += `<h3>B 組持股檢查：${N[p.t]}</h3><div class="card">
      <div class="row"><span class="k">距停損（−10%）</span><span class="v">${pct(v / (p.cost * 0.9) - 1)}</span></div>
      <div class="row"><span class="k">P75 出場價（約）</span><span class="v">${d.p75 && d.eps ? (d.p75 * d.eps).toFixed(1) : '—'}</span></div></div>`;
  }
  h += `<h2>C 組：AI 兩階段審查</h2>`;
  const nr = m.cNeedReview, rv = nr && nr.done;
  if (!nr) h += `<div class="card">今天沒有需要審查的買進訊號。停損與 P75 出場不等 AI，直接執行。</div>`;
  else {
    h += `<div class="card tight"><b>${N[nr.t]} 買進 ${nr.lots} 張｜期限 ${nr.deadline.slice(5).replace('T', ' ')}（越 07:30）</b>
      <div class="muted">只完成第一階段→採第一階段；貼了環境卡但第二階段未完成→不買；第一階段沒做→未審查、不買</div>
      ${rv ? `<div class="row"><span class="k">第一階段（鎖定）</span><span class="v">${esc(rv.s1Verdict)}｜${esc(rv.s1At.slice(5, 16).replace('T', ' '))}</span></div>` : ''}
      ${rv && rv.s2At ? `<div class="row"><span class="k">第二階段（最終）</span><span class="v">${esc(rv.s2Verdict)}｜${rv.changed ? '<span class="ng">已改判</span>' : '維持'}</span></div>${rv.changed ? `<div class="muted">改判原因：${esc(rv.changeReason)}</div>` : ''}` : ''}</div>`;
    if (!rv) h += `<div class="card tight"><b>第一階段：只看原始數據</b><p>複製審查單貼到 AI Council，把完整回覆和結論貼回來。送出後鎖定。</p>
      <button class="btn" id="copyReview">複製第一階段審查單</button>
      <label>AI 第一階段完整回覆</label><textarea id="revFull" rows="6"></textarea>
      <label>第一階段結論</label><div>${['採用', '否決', '延後'].map(v => `<button class="btn" data-s1="${v}">${v}</button>`).join('')}</div></div>`;
    else {
      if (!rv.envAt) h += `<div class="card tight"><b>市場環境卡（選填）</b><p>沒有環境卡就以第一階段為準。貼上後必須在期限內完成第二階段，否則不買。</p>
        <button class="btn" id="copyEnvTpl">複製環境卡範本</button><textarea id="envText" rows="8" placeholder="照範本填 8 項，每項註明資料日期與來源"></textarea>
        <button class="btn primary" id="sendEnv">送出環境卡</button></div>`;
      else if (!rv.s2At) h += `<div class="card tight"><b>第二階段：加入環境卡</b><p>環境卡已送出（${esc(rv.envAt.slice(5, 16).replace('T', ' '))}）。複製第二階段提示，貼到 AI Council。</p>
        <button class="btn" id="copyStage2">複製第二階段提示</button>
        <label>AI 第二階段完整回覆</label><textarea id="revFull2" rows="6"></textarea>
        <label>結論若和第一階段不同：改變原因與採用的證據</label><textarea id="chgReason" rows="3"></textarea>
        <label>最終結論</label><div>${['採用', '否決', '延後'].map(v => `<button class="btn" data-s2="${v}">${v}</button>`).join('')}</div></div>`;

    }
  }
  return h + intlCard('國際參考行情（C 組審查用）') + statsCard() + diffTable();
}
function reviewSheet() {
  const m = st.m, nr = m.cNeedReview, d = m.diag.find(x => x.t === nr.t), T = d.tech, f2 = v => v == null ? '—' : v.toFixed(2);
  return `【TradeLab C 組審查單｜第一階段：只依原始數據獨立判斷】
訊號日：${nr.signal}（收盤後）｜預定成交：${m.X} 開盤｜審查期限：${m.X} 台灣 08:30
固定規則建議：買進 ${N[nr.t]} ${nr.t} ${nr.lots} 張（策略未通過回測驗證，屬模擬交易）

一、估值（規則依據）
收盤 ${f2(d.close)}｜近兩季年化 EPS ${f2(d.eps)}｜本益比 ${d.pe.toFixed(1)}
滾動 3 年分位：P25 ${d.p25.toFixed(1)}／P50 ${d.p50.toFixed(1)}／P75 ${d.p75.toFixed(1)}（目前 P${Math.round(d.pct)}）

二、技術面
當日 ${pct(T.chg1, 2)}｜近 5 日 ${pct(T.chg5, 1)}
5 日線 ${f2(d.ma5)}｜20 日線 ${f2(T.ma20)}｜60 日線 ${f2(T.ma60)}（均線為還原價）
近 20 日區間 ${f2(T.lo20)}～${f2(T.hi20)}｜成交量 ${Math.round(T.vol / 1000).toLocaleString()} 張，20 日均量 ${Math.round(T.vol20 / 1000).toLocaleString()} 張

三、國際市場與被動元件同業（行情數據，依連動統計分層）
${intlText()}

四、國際連動統計（歷史數據，非預測）
${st.stats ? TLS.text(st.stats, nr.t) : '缺值：尚未取得海外歷史資料'}

五、請你自行查證（只用此刻已公開的資訊，每項註明日期與來源）
月營收（月增、年增、近 3 個月趨勢）、最近一季毛利率與 EPS 趨勢、外資／投信買賣超、融資增減、近期法說會或重大訊息

規則：停損 −10%、PE 到 P75 出場、單檔 ≤25%、單筆風險 ≤2.5%。你只能三選一：採用／否決／延後；不可建議改買其他股票或改變張數。
延後＝今天不買；之後若仍在 P25 估值區並重新站上 5 日線，會再送審。

請依下列 6 段回答：
1. 估值：為什麼便宜？
2. 獲利：未來獲利有沒有下修風險？
3. 趨勢：是否有止跌跡象？
4. 同業與國際市場：是否支持這次判斷？（費半、NASDAQ、美光同時上漲多半是同一個因素，不可重複計算）
5. 反方論證：如果買進後虧損，最可能的原因是什麼？
6. 結論：採用／否決／延後（擇一）`;
}
function envTemplate() {
  return `【TradeLab 市場環境卡】（每項註明資料日期、公開時間、來源；沒有可靠資料就寫「缺值」）
① 法人籌碼（外資／投信／自營商買賣超，億元）：
② 市場成交量（成交金額；與 20 日均量比較）：
③ 市場廣度（上漲／下跌家數）：
④ 恐慌指數 VIX（數值與近期變化）：
⑤ 信用風險（美國高收益債利差，基點）：
⑥ 被動元件族群（九檔平均漲跌；相對大盤）：
⑦ 產業重大事件（漲價、擴產、需求、庫存、AI 資本支出）：
⑧ 國際重大事件（利率、關稅、戰爭、出口管制）：
（只放客觀數據與公開事件，不放主持人或 AI 的買賣建議；審查截止後才公開的資料不得使用）`;
}
function stage2Prompt() {
  const m = st.m, nr = m.cNeedReview, rv = nr.done;
  return `【TradeLab C 組審查｜第二階段：加入市場環境卡後重新評估】
股票：${N[nr.t]} ${nr.t}｜訊號日 ${nr.signal}｜預定成交 ${m.X} 開盤｜期限 ${m.X} 台灣 08:30
第一階段結論（已鎖定）：${rv.s1Verdict}

市場環境卡：
${rv.env || '缺值'}

規則：
1. 新增資訊不足以推翻原始判斷時，維持原決定。不得為了呈現分析價值而刻意改變結論。
2. 若改變結論，必須指出是環境卡的哪幾項證據、為什麼足以推翻第一階段。
3. 同一事件的多個報導只算一次；只能三選一：採用／否決／延後，不可改買其他股票或改變張數。

請回答：
A. 最終結論：採用／否決／延後
B. 是否改變第一階段結論：是／否
C. 改變（或維持）的原因與採用的證據`;
}
const hidDays = () => { try { return JSON.parse(flag('hide') || '[]'); } catch (e) { return []; } };
function diffTable() {
  const m = st.m; if (!m.started) return '';
  const hid = hidDays(), all = m.M.cal.filter(d => d >= m.runStart), days = all.filter(d => !hid.includes(d)).slice(-10).reverse(), nh = all.filter(d => hid.includes(d)).length;
  const f = (k, d) => (m.R[k].fills.filter(x => x.day === d && x.t !== '0053').map(x => (x.side === 'buy' ? '買' : '賣') + N[x.t] + x.lots).join('、')) || '—';
  const dd = d => planText(m.plansBy[d]);
  const df = d => m.dAct.fills.filter(x => x.date === d && !x.blocked).map(x => x.kind + N[x.t] + lotsTxt(x.shares)).join('、') || '—';
  return `<h2>近 10 個交易日：三組做了什麼</h2><div class="scroll"><table><tr><th>日期</th><th>B</th><th>C</th><th>D 計畫</th><th>D 成交</th></tr>${days.map(d => `<tr><td class="dh">${sd(d)}<br><button class="btn small" data-hide="${d}">隱藏</button></td><td>${f('B', d)}</td><td>${f('C', d)}</td><td>${esc(dd(d))}</td><td>${df(d)}</td></tr>`).join('')}</table></div>${nh ? `<div class="foot"><span class="muted">隱藏了 ${nh} 天（資料沒有刪除）</span><button class="btn small" id="unhide">全部顯示</button></div>` : ''}`;
}

// ---------- ④ 績效 ----------
const COLORS = { A: '#7a7a7a', Ap: '#000000', B: '#0040b0', C: '#7b1fa2', D: '#c00000', DP: '#e07000' };
function perf() {
  const m = st.m; if (!m.started) return `<div class="card tight">${m.runStart} 起跑後才有績效。</div>`;
  const acc = m.acc, dd = st.chart === 'dd';
  const series = dd ? acc.map(a => { let pk = 0; return { k: a.k, pts: a.series.map(p => { pk = Math.max(pk, p[1]); return [p[0], p[1] / pk - 1]; }) }; })
    : acc.map(a => ({ k: a.k, pts: a.series.map(p => [p[0], p[1] / m.capital]) }));
  let h = `<div class="card tight"><div class="foot"><b>A～C ${dd ? '回撤' : '淨值'}</b><span><button class="btn small ${dd ? '' : 'sel'}" data-chart="nav">淨值</button><button class="btn small ${dd ? 'sel' : ''}" data-chart="dd">回撤</button></span></div>
    ${lineChart(series, dd ? v => (v * 100).toFixed(1) + '%' : v => (v * 100 - 100).toFixed(1) + '%')}
    <div class="legend">${acc.map(a => `<span><i style="background:${COLORS[a.k]}"></i>${a.name.split('　')[0]}</span>`).join('')}</div></div>`;
  h += `<div class="card tight"><table class="cmp"><tr><th>帳戶</th><th>淨值</th><th>報酬</th><th>最大回撤</th><th>成本</th></tr>${acc.map(a => `<tr><td>${a.name.split('　')[0]}</td><td>${money(a.nav)}</td><td class="${cls(a.ret)}">${pct(a.ret)}</td><td>${pct(a.mdd)}</td><td>${money(a.log ? a.log.costs : 0)}</td></tr>`).join('')}</table></div>`;
  const A = m.dAct, P = m.dPlan, dser = [{ k: 'DP', pts: P.daily.map(x => [x.d, x.cum]) }, { k: 'D', pts: A.daily.map(x => [x.d, x.cum]) }];
  h += `<div class="card tight"><b>D 組累計損益（本金不限）</b>${A.daily.length ? lineChart(dser, v => (v / 10000).toFixed(1) + '萬') : ''}
    <div class="legend"><span><i style="background:${COLORS.DP}"></i>開盤前計畫</span><span><i style="background:${COLORS.D}"></i>真實成交</span></div>
    <table class="cmp"><tr><th></th><th>損益</th><th>已實現</th><th>未實現</th><th>最大投入</th><th>報酬</th></tr>
    ${[['計畫', P], ['真實', A]].map(([k, L]) => `<tr><td>${k}</td><td class="${cls(L.pnl)}">${money(L.pnl)}</td><td>${money(L.realized)}</td><td>${money(L.unreal)}</td><td>${money(L.maxInvested)}</td><td class="${cls(L.ret)}">${L.maxInvested ? pct(L.ret) : '—'}</td></tr>`).join('')}
    <tr><td><b>真實−計畫</b></td><td class="${cls(A.pnl - P.pnl)}"><b>${money(A.pnl - P.pnl)}</b></td><td colspan="4" class="muted">正＝分批、盤中操作加分；負＝照計畫開盤做反而比較好</td></tr></table></div>`;
  const ts = arr => { const n = arr.length; return n ? [n, pct(arr.filter(x => x.pnl > 0).length / n, 0).replace('+', ''), pct(arr.reduce((s, x) => s + x.ret, 0) / n), Math.round(arr.reduce((s, x) => s + x.days, 0) / n) + ' 天'] : [0, '—', '—', '—']; };
  h += `<div class="card tight"><b>每筆交易比較</b><table class="cmp"><tr><th></th><th>完整交易</th><th>勝率</th><th>平均報酬</th><th>平均持有</th></tr>
    ${[['B', m.R.B.trades], ['C', m.R.C.trades], ['D 計畫', P.trades], ['D 真實', A.trades]].map(([k, T]) => `<tr><td>${k}</td>${ts(T).map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</table>
    <div class="muted">D 的報酬＝每筆損益 ÷ 該筆最大投入；B、C 照帳戶計算。</div></div>`;
  const sel = st.perfAcc === 'D' ? null : acc.find(a => a.k === st.perfAcc);
  h += `<details class="card tight" ${st.tradesOpen ? 'open' : ''} id="tradesBox"><summary>交易明細</summary><div>${['B', 'C', 'D'].map(k => `<button class="btn small ${st.perfAcc === k ? 'sel' : ''}" data-acc="${k}">${k}</button>`).join('')}</div>
  ${sel ? `<table class="cmp"><tr><th>日期</th><th>動作</th><th>股票</th><th>張</th><th>價格</th></tr>${sel.fills.slice().reverse().map(f => `<tr><td>${f.day.slice(2)}</td><td>${f.side === 'buy' ? '買' : '賣'}</td><td>${N[f.t]}</td><td>${+f.lots.toFixed(2)}</td><td>${f.price.toFixed(2)}</td></tr>`).join('')}</table>` : ''}
  ${(sel ? sel.trades : A.trades).length ? `<table class="cmp"><tr><th>期間</th><th>股票</th><th>損益</th><th>報酬</th></tr>${(sel ? sel.trades : A.trades).slice().reverse().map(t => `<tr><td>${t.d0.slice(5)}→${t.d1.slice(5)}${t.dayTrade ? ' 當沖' : ''}${t.dir === 'short' ? ' 空' : ''}</td><td>${N[t.t]}</td><td class="${cls(t.pnl)}">${money(t.pnl)}</td><td class="${cls(t.ret)}">${pct(t.ret)}</td></tr>`).join('')}</table>` : '<div class="muted">還沒有完整交易</div>'}</details>`;
  return h;
}
function lineChart(series, fmt) {
  if (series.some(x => x.pts.some(p => p[1] == null || isNaN(p[1])))) return '<div class="muted">缺股價，暫時畫不出走勢圖（缺哪一天請看首頁）</div>';
  const W = 680, H = 230, L = 54, R = 10, T = 10, B = 28, all = series.flatMap(s => s.pts.map(p => p[1]));
  if (!all.length) return '';
  let lo = Math.min(...all), hi = Math.max(...all); if (hi - lo < 1e-6) { hi += 0.01; lo -= 0.01; }
  const n = Math.max(...series.map(s => s.pts.length)), x = i => L + (W - L - R) * (n <= 1 ? 0 : i / (n - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => lo + (hi - lo) * f);
  const days = series[0].pts.map(p => p[0]);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const t of ticks) s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#bbb"/><text x="${L - 6}" y="${y(t) + 5}" font-size="15" text-anchor="end" font-weight="700">${fmt(t)}</text>`;
  [0, Math.floor((n - 1) / 2), n - 1].forEach(i => { if (days[i]) s += `<text x="${x(i)}" y="${H - 6}" font-size="15" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" font-weight="700">${days[i].slice(2)}</text>`; });
  for (const se of series) s += `<polyline fill="none" stroke="${COLORS[se.k]}" stroke-width="${se.k === 'D' ? 3.5 : 2.5}" ${se.k === 'DP' ? 'stroke-dasharray="6 4"' : ''} points="${se.pts.map((p, i) => x(i).toFixed(1) + ',' + y(p[1]).toFixed(1)).join(' ')}"/>`;
  return s + '</svg>';
}

// ---------- ⑤ 檢討 ----------
// v1.9.3 交易日記：每天每檔當時的理由、備註、信心，和後來的結果
function diaryCard() {
  const m = st.m, F = m.dAct.fills.filter(f => !f.blocked || f.status === 'old'), D = [...new Set(F.map(f => f.date).concat(Object.keys(m.plansBy)))].filter(d => d >= m.runStart).sort().reverse(), show = st.diaAll ? D.slice(0, 60) : D.slice(0, 5), q = A => { const n = A.reduce((s, f) => s + +f.shares, 0); return { n, p: n ? A.reduce((s, f) => s + f.price * f.shares, 0) / n : 0 }; }, f1 = v => (+v.toFixed(1)).toString();
  const day = d => { const p = m.plansBy[d], X = F.filter(f => f.date === d), T = [...new Set(X.map(f => f.t))], pl = p ? (p.items || []).filter(x => x.t) : [];
    const one = t => { const A = X.filter(f => f.t === t), b = q(A.filter(f => /買/.test(f.kind))), s = q(A.filter(f => /賣/.test(f.kind))), old = A.filter(f => f.status === 'old'), w = whyOf(d, t), vs = [...new Set(judged().filter(e => e.t === t && e.d0 === d).flatMap(e => e.V.map(k => violTxt(e, k))))], ex = old.length || A.some(f => f.status === 'exit'), unk = old.some(f => f.oldPnl == null), r = A.reduce((a, f) => a + (f.realized || 0) + (f.oldPnl || 0), 0), sf = /賣/.test(A[0].kind), bd = b.n && s.n; return `<div class="hl"><b>${N[t]}　${bd ? (sf ? '先賣後買' : '先買後賣') : sf ? '賣' : '買'} ${lotsTxt(Math.max(b.n, s.n))} 張</b><b class="${cls(r)}">${unk ? '損益看對帳單' : ex ? (old.length ? '約 ' : '') + sgn(Math.round(r)) : '還沒結束'}</b></div><div class="muted">${(sf ? [s, b] : [b, s]).filter(z => z.n).map(z => f1(z.p)).join(' → ') + (A.some(f => f.dayTrade) ? '｜當沖' : '') + (vs.length ? '｜<b class="ng">違規：' + vs.join('、') + '</b>' : '') + (old.length ? '｜App 開始前買的' : '')}</div>${w ? `${w.rs.length ? `<div>理由：${esc(w.rs.join('、'))}</div>` : ''}${w.note ? `<div class="wnt">想法：${esc(w.note)}</div>` : ''}` : ''}${whyBtn(d, t, w ? '✎ 改理由、想法' : '＋ 補理由、想法')}`; };
    return `<div class="dia" data-dday="${d}"><div class="ch"><b>${sd(d)}</b><span class="muted">${p ? (p.late ? '計畫是事後寫的' : '開盤前寫的') : '沒有填計畫'}</span></div>${T.map(one).join('') || (p && !pl.length ? '<div>今天不交易</div>' : '<div class="muted">沒有成交</div>')}
      ${p ? `${pl.length ? `<div>計畫：${esc(planText(p))}</div>` : ''}<div>理由：${esc((p.reasons || []).join('、') || '沒選')}</div>${p.note ? `<div>備註：${esc(p.note)}</div>` : ''}${pl.filter(x => x.inval).map(x => `<div>看錯的條件：${esc(x.inval)}</div>`).join('')}<div class="muted">信心：${esc(p.conf || '—')}</div>` : ''}</div>`; };
  return `<div class="card tight"><div class="ch"><b>交易日記</b><span class="muted">${D.length} 天</span></div>${show.map(day).join('') || '<div class="muted">還沒有紀錄</div>'}${D.length > 5 ? `<button class="btn full" id="diaMore">${st.diaAll ? '只看最近 5 天' : '看更多'}</button>` : ''}</div>`;
}
function pdca() {
  const m = st.m, p = m.pdca;
  let h = '<button class="btn primary full" data-go="hist">歷史區：對帳單分析 ›</button>' + kbBtn() + (m.started ? monthlyCard() + diaryCard() + violChart() : '') + ixCard(); const h0 = h; h = '';
  if (p) {
    const a = p.acts, grid = items => `<div class="grid2">${items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
    const ts = x => x.n ? `${x.n} 筆｜勝率 ${pct(x.win, 0).replace('+', '')}｜平均 ${money(x.avg)}` : '0 筆';
    h += `<div class="card tight"><b>開盤前計畫（次）</b>${grid([['做多進場', a.open], ['放空進場', a.short], ['出場', a.close], ['持有不動', a.hold], ['今天不交易', a.none], ['未填計畫', a.missed], ['看過後想改', a.modified], ['補登', a.late]])}</div>`;
    h += `<div class="card tight"><b>真實交易</b>
      <div class="row"><span class="k">全部</span><span class="v">${ts(p.trades)}</span></div><div class="row"><span class="k">做多</span><span class="v">${ts(p.long)}</span></div>
      <div class="row"><span class="k">放空</span><span class="v">${ts(p.short)}</span></div><div class="row"><span class="k">當沖</span><span class="v">${ts(p.dayTrade)}</span></div>
      <div class="row"><span class="k">真實−計畫</span><span class="v ${cls(p.gap)}">${money(p.gap)}</span></div><div class="row"><span class="k">最大同時投入</span><span class="v">${money(p.maxInvested)}</span></div>
      <div class="row"><span class="k">違規（照實計入）</span><span class="v ng">${judged().filter(e => e.V.length).length}</span></div><div class="row"><span class="k">目前跌破停損</span><span class="v">${p.breaches}</span></div></div>`;
    h += humanCard(p);
    h += `<div class="card tight"><b>盤中出場 vs 當天收盤</b>${grid([['止損有效', p.exitGood + ' 次'], ['不如收盤', p.exitBad + ' 次'], ['合計差額', `<span class="${cls(p.exitEdge)}">${money(p.exitEdge)}</span>`]])}
      <div class="muted">拿出場價和當天收盤比：比收盤好＝出場有效；比收盤差＝不如抱到收盤。</div></div>`;
    h += tapeCard(p);
    h += limitExitCard(p.limitExits) + timeCard();
    const R = Object.entries(p.byReason);
    h += `<details class="card tight"><summary>理由排行（完整交易）</summary>${R.length ? `<table class="cmp"><tr><th>理由</th><th>次數</th><th>損益合計</th></tr>${R.sort((x, y) => y[1].s - x[1].s).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}</td><td class="${cls(v.s)}">${money(v.s)}</td></tr>`).join('')}</table>` : '<div class="muted">還沒有完整交易</div>'}
      <div class="muted">一筆交易可能有多個理由，各列不能相加。</div></details>`;
    h += `<div class="muted">交易成本 B／C／D：${money(p.costs.B)}／${money(p.costs.C)}／${money(p.costs.D)}</div>`;
    h += cReviewTable() + samplesCard();
    h += `<button class="btn primary full" id="copyReport">複製本月報告（給 ChatGPT／Claude）</button>`;
  } else h += `<div class="card">${m.runStart} 起跑後才有檢討資料。</div>`;
  h = h0 + fbox('pst', '完整統計', h); const h1 = h; h = `<div class="card"><button class="btn full" id="epsForm">輸入季報</button><button class="btn full" id="settings">設定</button><div class="muted">App ${APP_VERSION}｜引擎 ${TL.ENGINE_VERSION}｜後端 ${esc(st.data.version || '')}</div></div>`;
  return h1 + fbox('pmt', '資料維護（季報、備份、設定）', bkLine() + h, epsDue().length > 0 || bkBad());
}
// v1.2.2 人性成本：D 真實 − D 計畫，拆成四項（相加剛好等於總差距）
const VIOL_NAME = { noplan: '計畫外進場', over: '超過上限', dir: '方向與計畫不同', reverse: '反手', max2: '超過 2 檔', pick2: '二選一兩檔都做', noshort: '0053 放空' };
function humanCard(p) {
  const H = p.human, c = p.chase, row = (k, v, note) => `<tr><td>${k}${note ? `<br><small class="muted">${note}</small>` : ''}</td><td class="${cls(v)}" style="text-align:right">${money(v)}</td></tr>`;
  const vb = Object.entries(p.violBy || {}).map(([k, n]) => `${VIOL_NAME[k] || k} ${n}`).join('、');
  const tg = Object.entries(p.tagBy || {});
  return `<div class="card tight"><b>人性成本：D 真實 − D 計畫</b>
  <table class="cmp">${row('成交價差', H.parts.price, '沒在開盤價成交（含當沖、盤中進出）')}${row('張數與出場時機差', H.parts.size, '少買／多買、比計畫早或晚出場')}
  ${row('計畫外成交', H.parts.offplan, vb ? '違規：' + vb : '沒有違規')}${row('費用差', H.parts.fees, '手續費、稅、融資融券費')}
  <tr><td><b>合計</b></td><td class="${cls(H.total)}" style="text-align:right"><b>${money(H.total)}</b></td></tr></table>
  <div class="muted">四項相加剛好等於總差距，不重複計算。正數＝比照計畫做得好，負數＝人性干預的代價。</div>
  ${c.n ? `<div class="row"><span class="k">進場 vs 開盤</span><span class="v">${c.n} 筆，平均 ${pct(c.avg, 2)}（比開盤貴 ${c.worse} 筆）</span></div>` : ''}
  ${tg.length ? `<table class="cmp"><tr><th>你標的行為</th><th>次數</th><th>相關已實現</th></tr>${tg.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}</td><td class="${cls(v.pnl)}">${money(v.pnl)}</td></tr>`).join('')}</table><div class="muted">行為標籤是你自己標的，金額只供參考，不和上面四項相加。</div>` : '<div class="muted">成交紀錄的「行為」欄可以自己標：開盤追價、過早獲利了結、捨不得停損…</div>'}</div>`;
}
function limitExitCard(L) {
  if (!L || !L.n) return `<div class="card tight"><b>持股漲停後怎麼賣</b><div class="muted">還沒有持股遇到漲停的紀錄</div></div>`;
  return `<div class="card tight"><b>持股漲停後怎麼賣</b>
  <div class="grid2"><div><span>遇到次數</span><b>${L.n}</b></div><div><span>隔天有賣</span><b>${L.sold}</b></div><div><span>隔天沒賣</span><b>${L.kept}</b></div>
  <div><span>賣價 vs 隔天開盤</span><b class="${cls(L.avgVsOpen)}">${L.avgVsOpen == null ? '—' : pct(L.avgVsOpen, 2)}</b></div></div>
  <table class="cmp"><tr><th>漲停日</th><th>股票</th><th>漲停價</th><th>隔天開</th><th>隔天收</th><th>你賣</th></tr>${L.events.slice().reverse().map(e => `<tr><td>${e.d.slice(5)}</td><td>${N[e.t]}</td><td>${e.limit}</td><td>${e.open ?? '—'}</td><td>${e.close ?? '—'}</td><td>${e.sold ? lotsTxt(e.sold) + ' 張 @' + e.avg.toFixed(2) : '沒賣'}</td></tr>`).join('')}</table>
  <div class="muted">歷史參考：隔天開盤賣平均比漲停價 +1.94%、收盤賣 +1.42%。正＝你賣得比隔天開盤好。</div></div>`;
}
// v1.9.26 大盤開盤方向準不準：加權 5 分 K，比較 09:05／09:30／10:00 的漲跌方向和收盤是否一樣
const IXP = ['09:05', '09:30', '10:00'];
function ixDays(R) {
  const D = Object.values(R || {}).filter(x => x.bars && x.bars.length).sort((a, b) => a.date < b.date ? -1 : 1), out = [];
  for (let i = 1; i < D.length; i++) { const pb = D[i - 1].bars, b = D[i].bars; if (pb[pb.length - 1][0] < '13:25' || b[b.length - 1][0] < '13:25') continue;
    const pc = pb[pb.length - 1][4], cl = b[b.length - 1][4], at = hm => { const c = b.filter(x => x[0] < hm); return c.length ? c[c.length - 1][4] : null; };
    out.push({ d: D[i].date, p: IXP.map(h => { const v = at(h); return v == null ? null : v / pc - 1; }), c: cl / pc - 1 }); }
  return out;
}
async function loadIx() {
  if (st.ixLoading || st.ix || st.data.offline) return; st.ixLoading = true;
  try { const r = await api({ action: 'intraday', t: '^TWII' }, 60000); if (r.ok) { st.ix = {}; for (const x of r.rows) st.ix[x.date] = x; } else st.ix = {}; } catch (e) { st.ix = {}; }
  st.ixLoading = false; if (st.page === 'pdca') render();
}
function ixCard() {
  if (!st.ix) { setTimeout(loadIx, 0); return '<div class="card tight"><b>大盤開盤方向準不準</b><div class="muted">讀取加權 5 分 K 中…</div></div>'; }
  const A = ixDays(st.ix); if (A.length < 5) return '';
  const same = i => A.filter(x => x.p[i] != null && Math.sign(x.p[i]) === Math.sign(x.c)).length, n = i => A.filter(x => x.p[i] != null).length, P = v => v == null ? '—' : `<span class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${v > 0 ? '+' : ''}${(v * 100).toFixed(2)}%</span>`;
  const rev = A.filter(x => x.p[1] != null && Math.sign(x.p[1]) !== Math.sign(x.c)).length;
  return `<div class="card tight ixc"><div class="ch"><b>大盤開盤方向準不準</b><span class="muted">加權 ${A.length} 天</span></div>
    <div class="ixs">${IXP.map((h, i) => `<div><span>${h} 的方向</span><b>${n(i) ? Math.round(same(i) / n(i) * 100) : '—'}%</b><small>和收盤一樣（${same(i)}/${n(i)}）</small></div>`).join('')}</div>
    <div class="muted">09:30 看到的方向，收盤反過來的有 ${rev} 天。早一點、晚一點看差不多準，但大約每 5 天就有 1 天收盤會翻過來，所以失效條件要寫好、照著出場</div>
    <div class="scroll"><table class="cmp"><tr><th>日期</th>${IXP.map(h => `<th>${h}</th>`).join('')}<th>收盤</th></tr>${A.slice(-10).reverse().map(x => `<tr><td>${sd(x.d)}</td>${x.p.map(P).map(s => `<td>${s}</td>`).join('')}<td><b>${P(x.c)}</b></td></tr>`).join('')}</table></div></div>`;
}
async function loadIntra() {
  const m = st.m, ts = [...new Set(m.dAct.fills.filter(f => !f.blocked).map(f => f.t))];
  if (!ts.length || st.intraLoading) return; st.intraLoading = true;
  try { const all = {}; for (const t of ts) { const r = await api({ action: 'intraday', t, from: m.runStart }, 60000); if (r.ok) for (const x of r.rows) all[x.t + '|' + x.date] = x; } st.intra = all; }
  catch (e) { toast('分時資料：' + e.message); }
  st.intraLoading = false; if (st.page === 'pdca') render();
}
function timeCard() {
  const m = st.m;
  if (!st.intra) { if (!st.intraLoading) setTimeout(loadIntra, 0); return `<div class="card tight"><b>進場時段與盤型</b><div class="muted">讀取 5 分鐘 K 線中…</div></div>`; }
  const E = TLA.entries(m.dAct.fills, { ...m.actx, intra: (t, d) => st.intra[t + '|' + d] || null }), S = TLA.timeStats(E);
  if (!S.n) return `<div class="card tight"><b>進場時段與盤型</b><div class="muted">還沒有進場紀錄</div></div>`;
  const P = x => x == null ? '—' : (x * 100).toFixed(0) + '%', row = g => `<tr><td>${esc(g.k)}</td><td>${g.n}${g.few ? '<small class="muted"> 不足</small>' : ''}</td><td>${P(g.win)}</td><td>${P(g.winNext)}</td><td class="${cls(g.avg)}">${g.avg == null ? '—' : pct(g.avg, 2)}</td></tr>`;
  const head = '<tr><th></th><th>筆</th><th>當天勝率</th><th>隔天勝率</th><th>當天平均</th></tr>';
  return `<div class="card tight"><b>進場時段與盤型（${S.n} 筆進場）</b>
  <table class="cmp">${head}${S.byBucket.map(row).join('')}</table>
  <details><summary>依盤型（開高走低＝誘多型、開低走高＝誘空型）</summary><table class="cmp">${head}${S.byType.map(row).join('')}</table></details>
  <div class="grid2"><div><span>10 點前被誘多／誘空</span><b>${S.trapped.n}</b></div><div><span>做多買在當天高檔（前 20%）</span><b>${S.highBuy.n}</b></div>
  <div><span>放空空在當天低檔（後 20%）</span><b>${S.lowShort.n}</b></div><div><span>漲停隔天追買</span><b>${S.chaseAfterLimit.n}</b></div>
  <div><span>買得比當日均價好</span><b>${S.vwap.n ? S.vwap.better + '／' + S.vwap.n : '—'}</b></div><div><span>進場後平均最大逆向</span><b class="ng">${S.mae.avg == null ? '—' : pct(S.mae.avg, 1)}</b></div></div>
  <div class="muted">勝率：進場價跟當天（隔天）收盤比，對你有利就算贏。均價、最大逆向用 5 分鐘 K 線（不含集合競價），只有近 60 天有資料。每組少於 10 筆時標「不足」。</div></div>`;
}
function monthReport() {
  const m = st.m, p = m.pdca, g = k => m.acc.find(a => a.k === k), mon = m.last.slice(0, 7), t = x => `${x.n} 筆、勝率 ${pct(x.win, 0)}、平均 ${money(x.avg)}`;
  return `【TradeLab 月報 ${mon}｜${m.phase}｜策略未通過驗證・模擬交易】
資料至 ${m.last}，起跑 ${m.runStart}；A～C 本金 ${money(m.capital)}，D 組本金不限（真實成交）
${m.acc.map(a => `${a.name}：淨值 ${money(a.nav)}，報酬 ${pct(a.ret)}，最大回撤 ${pct(a.mdd)}`).join('\n')}
D 開盤前計畫：損益 ${money(m.dPlan.pnl)}；D 真實成交：損益 ${money(m.dAct.pnl)}（已實現 ${money(m.dAct.realized)}），最大投入 ${money(m.dAct.maxInvested)}；真實−計畫 ${money(p.gap)}
計畫：做多 ${p.acts.open}、放空 ${p.acts.short}、出場 ${p.acts.close}、持有 ${p.acts.hold}、不交易 ${p.acts.none}、未填 ${p.acts.missed}、看過後想改 ${p.acts.modified}
交易：全部 ${t(p.trades)}；做多 ${t(p.long)}；放空 ${t(p.short)}；當沖 ${t(p.dayTrade)}
人性成本（真實−計畫 ${money(p.human.total)}）＝成交價差 ${money(p.human.parts.price)}＋張數與出場時機差 ${money(p.human.parts.size)}＋計畫外成交 ${money(p.human.parts.offplan)}＋費用差 ${money(p.human.parts.fees)}
違規成交 ${p.unplanned} 筆（照實計入）：${Object.entries(p.violBy).map(([k, n]) => `${VIOL_NAME[k] || k} ${n}`).join('、') || '無'}；計畫內進場 vs 開盤價平均 ${pct(p.chase.avg, 2)}（${p.chase.n} 筆）
行為標籤（主觀）：${Object.entries(p.tagBy).map(([k, v]) => `${k} ${v.n}次 ${money(v.pnl)}`).join('；') || '無'}
盤中出場：止損有效 ${p.exitGood}、不如抱到收盤 ${p.exitBad}、合計 ${money(p.exitEdge)}；目前跌破停損 ${p.breaches}
${m.loss.ready ? (() => { const S = TLX.summary(m.loss.rows(barsOf)); return `先賣後買（全部紀錄）：${S.n} 次，實際合計 ${money(S.total)}，${S.lose} 次賠錢；漲停買不回 ${S.forced.n} 次合計 ${money(S.forced.total)}；09:30 前 ${S.early.n} 次合計 ${money(S.early.total)}；虧損曾超過每日上限 ${money(m.loss.lim.limit)}：${S.over} 次`; })() : ''}
${TLD.monthly(judged()).slice(0, 1).map(x => `紀律（${x.m}）：遵守率 ${P0(x.keep)}、臨時下單 ${x.tmp} 次、違反紀律累計 ${money(x.V.p)}（${x.V.n} 筆）、守紀律累計 ${money(x.K.p)}（${x.K.n} 筆）、單筆最大虧損 ${x.worst ? money(x.worst.pnl) : '無'}`).join('')}
成本：B ${money(p.costs.B)}／C ${money(p.costs.C)}／D ${money(p.costs.D)}
理由：${Object.entries(p.byReason).map(([k, v]) => `${k} ${v.n}次 ${money(v.s)}`).join('；') || '—'}
C 組審查：${p.cReview.map(r => `${r.sigDay} ${N[r.t]} ${r.status}`).join('；') || '無'}
請依據以上數據做 PDCA 檢討；實驗期間不修改策略參數。`;
}

function cReviewTable() {
  const m = st.m, R = m.reviews; if (!R.length) return '<div class="card tight">C 組審查紀錄：尚無</div>';
  const fw = (t, day, k) => { const T = TLS.totalReturn(m.M, t), i = T.D.indexOf(day); return i > 0 && i + k < T.D.length ? T.TR[i + k] / T.AO[i] - 1 : null; };
  return `<details class="card tight"><summary>C 組審查紀錄（成交日開盤起算）</summary><div class="scroll"><table class="cmp"><tr><th>訊號日</th><th>股票</th><th>第一階段</th><th>最終</th><th>改變</th><th>5日</th><th>20日</th><th>60日</th></tr>${R.map(r => {
    const fill = m.M.nextTd(r.signal) || '';
    return `<tr><td>${r.signal.slice(5)}</td><td>${N[r.t]}</td><td>${esc(r.s1Verdict)}</td><td>${esc(r.verdict)}</td><td>${r.changed ? '是' : '—'}</td>${[5, 20, 60].map(k => { const v = fill ? fw(r.t, fill, k) : null; return `<td class="${cls(v)}">${pct(v)}</td>`; }).join('')}</tr>`;
  }).join('')}</table></div><div class="muted">「改變」＝第二階段推翻第一階段；報酬為該股本身表現。</div></details>`;
}
function samplesCard() {
  const m = st.m, B = m.R.B, nB = B.trades.length, nC = m.reviews.length, nCh = m.reviews.filter(r => r.changed).length, nD = m.dAct.trades.length;
  const flag = n => n < 10 ? '<span class="ng">不足</span>' : '可初步比較';
  return `<div class="card tight"><b>有效獨立樣本數</b>
    <div class="row"><span class="k">B 組完整交易</span><span class="v">${nB} 筆｜${flag(nB)}</span></div>
    <div class="row"><span class="k">C 組審查（改變決定）</span><span class="v">${nC} 次（${nCh}）｜${flag(nC)}</span></div>
    <div class="row"><span class="k">D 組完整交易</span><span class="v">${nD} 筆｜${flag(nD)}</span></div>
    <div class="muted">未滿 10 筆不下結論（回測 9 年只有 7 筆）</div></div>`;
}

// ---------- 季報輸入、設定 ----------
function epsBox() {
  modal(`<div class="big">輸入季報</div><div class="muted">國巨沿用估值管制圖算法：累計歸母淨利÷股數。分子÷股數與公告 EPS 差超過 0.5% 不能存檔。</div>
  <label>股票</label><select id="eT">${TL.STOCKS.map(t => `<option value="${t}">${N[t]} ${t}</option>`).join('')}</select>
  <label>財報期間</label><div class="stepper"><input id="eY" type="number" value="${new Date().getFullYear()}"><select id="eQ"><option value="1">Q1</option><option value="2">Q2（上半年）</option><option value="3">Q3（前三季）</option><option value="4">全年</option></select></div>
  <label>公告日期與時間（台灣）</label><div class="stepper"><input id="eAnn" type="date"><input id="eTime" type="time" value="14:30"></div>
  <label>累計歸母淨利（千元）</label><input id="eNi" type="number" inputmode="numeric">
  <label>當期加權股數（股）</label><input id="eSh" type="number" inputmode="numeric">
  <label>公告累計 EPS（元）</label><input id="eEps" type="number" step="0.01" inputmode="decimal">
  <label>資料來源網址</label><input id="eSrc" placeholder="公開資訊觀測站等">
  <button class="btn primary full" id="eSave">驗算並存檔</button><button class="btn full" data-close>取消</button>`);
  $('#eSave').onclick = async () => {
    const b = { action: 'eps', t: $('#eT').value, y: +$('#eY').value, q: +$('#eQ').value, ann: $('#eAnn').value, time: $('#eTime').value, ni: +$('#eNi').value, shares: +$('#eSh').value, eps: +$('#eEps').value, src: $('#eSrc').value };
    const r = await api({ method: 'POST', body: b });
    if (!r.ok) return toast(r.error);
    closeModal(); toast('季報已存檔'); load(false);
  };
}
function groupsHelp() {
  const g = [['A', '本金 99.5% 買 0053，之後不動', '大盤基準'], ["A'", '50% 0053＋50% 現金，不買個股', '低風險基準'],
    ['B', '固定紀律：近兩季 EPS 為正、本益比 ≤ P25（近 3 年分布）、收盤站上 5 日線才買；本益比到 P75 賣出，虧損 10% 停損，停損後冷卻 20 個交易日', '規則本身有沒有用'],
    ['C', '只審 B 的訊號，AI 兩階段審查後選採用、否決或延後；不能自己選股、不能改張數', 'AI 審查有沒有加分'],
    ['D 計畫', '開盤前（越 07:30–08:00）鎖定：標的、多或空、上限張數、停損；全部用開盤價成交', '冷靜決定的結果'],
    ['D 真實', '照券商成交回報輸入；盤中可分批（不超過上限）、可當沖或出場；計畫外、超過上限、反手也照實記錄並標紅色違規', '真實操作的結果']];
  return `<details class="help"><summary>各組說明（A／A'／B／C／D）</summary>
  <table class="cmp"><tr><th>組</th><th>怎麼做</th><th>看什麼</th></tr>${g.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>
  <div class="muted">A～C：本金 150 萬，起跑日先買 50% 0053（A 為 99.5%）；B／C 單一個股 ≤ 淨值 25%、同時一檔。D：本金不限，最多同時 2 檔，放空只限四檔個股（國巨、華新科、禾伸堂、信昌電）；費用照實際（手續費折扣、證交稅 0.3%、當沖 0.15%、0053 0.1%、融券 0.08%、融資利息）。</div>
  <div class="muted">比較：B−D＝紀律的價值｜C−B＝AI 的價值｜D 真實−D 計畫＝盤中操作的價值</div></details>`;
}
function showSettings(err) {
  const c = st.m ? st.m.dOpt : { disc0: 0.5, disc2: 0.4, feeFrom: '2027-01-01', rate: 0.065 };
  modal(`<div class="big">設定</div>${err ? `<p class="ng">${esc(err)}</p>` : ''}
  <label>後端網址（GAS 部署網址）</label><input id="sUrl" value="${esc(localStorage.getItem(LS.url) || '')}">
  <label>密碼（試算表 Config 的 apiKey）</label><input id="sKey" value="${esc(localStorage.getItem(LS.key) || '')}">
  ${st.m ? `<label>D 組手續費折扣（5 折＝0.5）</label><div class="grid-in"><label>原本<input id="sDisc" type="number" step="0.01" value="${c.disc0}"></label><label>新折扣<input id="sDisc2" type="number" step="0.01" value="${c.disc2}"></label></div><label>新折扣從哪天起（成交日）</label><input id="sFrom" type="date" value="${c.feeFrom}"><div class="muted">之前的成交照原本折扣算，不會重算</div>
  <label>D 組融資年利率（6.5%＝0.065）</label><input id="sRate" type="number" step="0.001" value="${c.rate}">
  <label>每日虧損上限（元）</label><input id="sLim" type="number" inputmode="numeric" step="1000" value="${st.m.loss.lim.limit}"><div class="muted">調低立即生效；調高要到下一個交易日才生效${st.m.loss.lim.next ? `（已排定 ${st.m.loss.lim.from} 起 ${money(st.m.loss.lim.next)}）` : ''}</div>` : ''}
  <button class="btn primary full" id="sSave">儲存</button>${st.m ? '<button class="btn full" data-close>取消</button>' : ''}
  ${groupsHelp()}`);
  $('#sSave').onclick = async () => {
    localStorage.setItem(LS.url, $('#sUrl').value.trim()); localStorage.setItem(LS.key, $('#sKey').value.trim());
    const d = $('#sDisc'), d2 = $('#sDisc2'), fr = $('#sFrom'), r = $('#sRate');
    if (d && (+d.value !== c.disc0 || +d2.value !== c.disc2 || fr.value !== c.feeFrom || +r.value !== c.rate)) { const x = await api({ method: 'POST', body: { action: 'setcfg', feeDiscount: +d.value, feeDiscount2: +d2.value, feeFrom: fr.value, marginRate: +r.value } }); if (!x.ok) toast(x.error); }
    const lm = $('#sLim'); if (lm && +lm.value !== st.m.loss.lim.limit) { const x = await api({ method: 'POST', body: { action: 'setcfg', dayLossLimit: +lm.value } }); toast(!x.ok ? x.error : x.from ? `新上限 ${x.from} 生效` : '每日上限已更新'); }
    closeModal(); load(true);
  };
}

// ---------- 事件 ----------
function bindPage() {
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const f = st.form, on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => { fn(b); render(); });
  const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  if (f) {
    const keepNote = () => { const n = $('#note'); if (n) f.note = n.value; document.querySelectorAll('[data-in]').forEach(el => { const [i, k] = el.dataset.in.split('|'); f.items[+i][k] = el.value; }); };
    saveDraft(); { const n = $('#note'); if (n) n.oninput = () => { keepNote(); saveDraft(); }; }
    document.querySelectorAll('[data-in]').forEach(el => el.oninput = () => { keepNote(); const i = +el.dataset.in.split('|')[0], fk = el.dataset.in.split('|')[1], it0 = f.items[i]; if ((fk === 'entry' || fk === 'stop') && it0.act === 'open') { if (fk === 'entry' && !it0.stopT) { it0.stop = autoStop(it0); const e = document.querySelector(`[data-stv="${i}"]`); if (e) e.innerHTML = stopView(it0); } const g = document.querySelector(`[data-stp="${i}"]`); if (g) g.innerHTML = stopTag(it0); } const z = document.querySelector(`[data-szn="${i}"]`); if (z) z.innerHTML = sizingNote(f.items[i]); const zn = document.querySelector(`[data-zn="${i}"]`), tn = document.querySelector(`[data-tgn="${i}"]`); if (zn && fk === 'entry') { zn.innerHTML = zonePlan(it0); bindWhy(); foldKeep(zn); } if (tn) tn.innerHTML = tgtNote(it0); const t = $('#sznTotal'); if (t) t.innerHTML = sizingTotalHtml(f); goalUp(st.m.fillFor(TLM.nowTW()), () => planGoalL(f)); saveDraft(); }); bindGoal(st.m.fillFor(TLM.nowTW()), () => planGoalL(f));
    on('[data-set]', b => { keepNote(); const [i, k, v] = b.dataset.set.split('|'), it = f.items[+i]; it[k] = v; if (k !== 'mode') it.ack = false; if (k === 'dir') it.inval = ''; if (k === 't' || k === 'dir') it.stopT = false; if (k === 't') it.entry = ''; if (k === 't' || k === 'dir') it.tgt = '';
      if (k === 'act' || k === 'dir') { if (it.act === 'open' && it.dir === 'short' && it.t === '0053') it.t = null; }
      if (k === 't') { const o = st.m.dAct.open.find(x => x.t === v); if (o) it.dir = o.dir; } });
    on('[data-sta]', b => { keepNote(); const [i, v] = b.dataset.sta.split('|'), it = f.items[+i]; it.stopT = v === 'm'; if (v === 'a') it.stop = autoStop(it); });
    on('[data-inv]', b => { keepNote(); const [i, v] = b.dataset.inv.split('|'); f.items[+i].inval = v; });
    on('[data-ack]', b => { keepNote(); const it = f.items[+b.dataset.ack]; it.ack = !it.ack; });
    on('[data-rm]', b => { keepNote(); f.items.splice(+b.dataset.rm, 1); });
    on('[data-step]', b => { keepNote(); const [i, d] = b.dataset.step.split('|'); f.items[+i].maxLots = Math.max(1, (+f.items[+i].maxLots || 1) + +d); });
    on('[data-r]', b => { keepNote(); const r = b.dataset.r; f.reasons = f.reasons.includes(r) ? f.reasons.filter(x => x !== r) : f.reasons.concat(r); });
    on('[data-conf]', b => { keepNote(); f.conf = b.dataset.conf; });
    bind('#pNone', () => { keepNote(); f.none = !f.none; if (f.none && wzStep(f)) return wzGo(3); render(); });
    bind('#wzNext', () => { keepNote(); if (planOk(f, wzStep(f))) wzGo(wzNext(f)); }); bind('#wzPrev', () => { keepNote(); wzGo(wzPrev(f)); }); document.querySelectorAll('[data-wz]').forEach(b => b.onclick = () => { keepNote(); wzGo(+b.dataset.wz); });
    bind('#pAdd', () => { keepNote(); f.items.push(newItem()); render(); });
    { const a = $('#pPick'), c = $('#pPickC'); if (a) a.onchange = () => { keepNote(); f.pick = a.checked; render(); }; if (c) c.oninput = () => { f.pickCond = c.value; saveDraft(); }; }
    const late = $('#pLate'); if (late) late.onchange = () => { keepNote(); f.late = late.checked; render(); };
    const ld = $('#pLateDate'); if (ld) ld.onchange = () => { keepNote(); f.lateDate = ld.value; render(); };
    bind('#submit', () => { keepNote(); submitPlan(); });
    bind('#cancelMod', () => { st.form = null; clearDraft(); render(); });
  }
  bind('#ayToday', () => { st.form = { items: [newItem()], none: false, reasons: [], conf: null, note: '', late: true, lateDate: TLM.nowTW().slice(0, 10), modify: false, step: 1 }; render(); }); bind('#ayNext', () => { st.form = { items: [newItem()], none: false, reasons: [], conf: null, note: '', late: false, lateDate: st.m.today, modify: false, step: 1 }; render(); }); bind('#ayCond', () => condModal(flowNow())); bind('#planVoid', voidPlan);
  bind('#drOk', () => { const x = draft(); if (x) st.form = x.f; render(); }); bind('#drNo', () => { clearDraft(); render(); });
  bindHist(); bindCalc(); bindKb(); bindFlow(); bindSig(); bindDisc(); bindDc();
  document.querySelectorAll('[data-loss]').forEach(d => d.ontoggle = () => { st.lossOpen = st.lossOpen || {}; st.lossOpen[d.dataset.loss] = d.open; });
  on('[data-acc]', b => { st.perfAcc = b.dataset.acc; st.tradesOpen = true; });
  on('[data-chart]', b => { st.chart = b.dataset.chart; });
  bind('#qAll', async () => { for (const t of st.m.M.all) { try { await fetchQuote(t); } catch (e) {} } render(); });
  bind('#modify', () => { st.sent = null; st.form = { items: [newItem()], none: false, reasons: [], conf: null, note: '', late: false, lateDate: st.m.today, modify: true }; render(); });
  bind('#fSave', saveFill);
  bindShot(); { const c = $('#clBtn'); if (c) c.onclick = claudeModal; }
  const of = $('#ocrFile'); if (of) of.onchange = () => { const fl = of.files; ocrPick(fl); of.value = ''; };
  document.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
    const id = b.dataset.tag, cur = (st.m.dAct.fills.find(f => f.id === id) || {}).tag || '';
    modal(`<div class="big">這筆的行為標籤</div><div class="muted">自己判斷，只用來檢討；可以事後再改。</div><div class="chips" style="margin:10px 0">${DL.TAGS.map(t => `<button class="chip ${cur === t ? 'sel' : ''}" data-tg="${t}">${t}</button>`).join('')}</div>
      ${cur ? '<button class="btn full" data-tg="">清除標籤</button>' : ''}<button class="btn full" data-close>取消</button>`);
    document.querySelectorAll('[data-tg]').forEach(x => x.onclick = async () => { closeModal(); const r = await api({ method: 'POST', body: { action: 'tagfill', id, tag: x.dataset.tg } }); toast(r.ok ? (x.dataset.tg ? '已標：' + x.dataset.tg : '已清除') : r.error); load(false); });
  });
  document.querySelectorAll('[data-void]').forEach(b => b.onclick = async () => {
    const reason = prompt('作廢原因（例：價格打錯）'); if (!reason) return;
    const r = await api({ method: 'POST', body: { action: 'voidfill', id: b.dataset.void, reason } }); toast(r.ok ? '已作廢（保留紀錄）' : r.error); load(false); });
  bindRecon();
  on('[data-hide]', b => flag('hide', JSON.stringify([...new Set(hidDays().concat(b.dataset.hide))]))); on('#unhide', () => flag('hide', '[]'));
  document.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { st.diaAll = true; go('pdca'); setTimeout(() => { const e = document.querySelector(`[data-dday="${b.dataset.dia}"]`); if (e) window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10)); }, 60); });
  bindWhy();
  bind('#vMore', () => { st.vAll = !st.vAll; render(); });
  bind('#diaMore', () => { st.diaAll = !st.diaAll; render(); });
  bind('#fUnit', () => { const ff = st.fillForm; Object.assign(ff, { date: $('#fDate').value, time: $('#fTime').value, t: $('#fT').value, kind: $('#fKind').value, price: $('#fPrice').value, odd: !ff.odd, shares: '' }); render(); });
  { const e = $('#fShares'); if (e) e.oninput = () => { $('#fHint').textContent = qtyHint({ shares: e.value, odd: st.fillForm.odd }); }; }
  document.querySelectorAll('[data-lday]').forEach(b => b.onclick = async () => { const d = b.dataset.lday, x = st.m.hist && st.m.hist.big.find(z => z.d === d); st.hOpen = { ...(st.hOpen || {}), [d]: true }; go('hist'); const to = () => { const e = document.querySelector(`[data-hday="${d}"]`); if (e) window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - $('#top').offsetHeight - 10)); }; setTimeout(to, 60); if (x && await ensureBars(x.parts.filter(g => !g.lots).map(g => g.t + '|' + g.d)) && st.page === 'hist') { render(); setTimeout(to, 60); } });
  document.querySelectorAll('[data-lgf]').forEach(e => e.ontoggle = () => { (st.lgf = st.lgf || {})[e.dataset.lgf] = e.open; });
  document.querySelectorAll('[data-lg]').forEach(e => { const s = e.querySelector('summary'); s.onclick = async ev => { ev.preventDefault(); const k = e.dataset.lg, on = st.lgOpen = st.lgOpen || {}; on[k] = !on[k]; const y = scrollY; render(); window.scrollTo(0, y); if (on[k]) { const [d, t] = k.split('|'); if (await ensureBars([t + '|' + d]) && st.page === 'loss') { const y2 = scrollY; render(); window.scrollTo(0, y2); } } }; });
  bind('#pause', async () => { if (await confirmBox('<div class="big">暫停 D 組？</div><p>暫停期間不能送出買賣，可隨時恢復。</p>')) { const r = await api({ method: 'POST', body: { action: 'pause', paused: true } }); toast(r.ok ? '已暫停' : r.error); load(false); } });
  bind('#unpause', async () => { const r = await api({ method: 'POST', body: { action: 'pause', paused: false } }); toast(r.ok ? '已恢復' : r.error); load(false); });
  bind('#copyReview', () => copy(reviewSheet()));
  bind('#mkRefresh', () => loadMarket(true));
  bind('#intlRefresh', async () => { try { const r = await api({ action: 'intl' }); if (!r.ok) throw new Error(r.error); st.data.intl = r.intl; toast('已更新國際行情'); render(); } catch (e) { toast(e.message); } });
  const nrv = st.m.cNeedReview;
  document.querySelectorAll('[data-s1]').forEach(b => b.onclick = async () => {
    const full = $('#revFull').value.trim(); if (!full) return toast('請貼上 AI 第一階段的完整回覆');
    if (!(await confirmBox(`<div class="big">第一階段：${b.dataset.s1}</div><p>送出後鎖定，不能修改。</p>`))) return;
    const r = await api({ method: 'POST', body: { action: 'review1', signal: nrv.signal, t: nrv.t, verdict: b.dataset.s1, full, sheet: reviewSheet() } });
    toast(r.ok ? '第一階段已鎖定 ' + r.at.slice(11, 16) : r.error); load(false);
  });
  bind('#copyEnvTpl', () => copy(envTemplate()));
  bind('#sendEnv', async () => {
    const env = $('#envText').value.trim(); if (!env) return toast('環境卡是空的');
    if (!(await confirmBox('<div class="big">送出環境卡？</div><p>送出後必須在期限內完成第二階段，否則這次不買。</p>'))) return;
    const r = await api({ method: 'POST', body: { action: 'env', signal: nrv.signal, t: nrv.t, env } });
    toast(r.ok ? '環境卡已送出' : r.error); load(false);
  });
  bind('#copyStage2', () => copy(stage2Prompt()));
  document.querySelectorAll('[data-s2]').forEach(b => b.onclick = async () => {
    const full = $('#revFull2').value.trim(), reason = $('#chgReason').value.trim();
    if (!full) return toast('請貼上 AI 第二階段的完整回覆');
    if (b.dataset.s2 !== nrv.done.s1Verdict && !reason) return toast('結論改變了，請填寫原因與證據');
    if (!(await confirmBox(`<div class="big">最終結論：${b.dataset.s2}</div><p>${b.dataset.s2 !== nrv.done.s1Verdict ? '與第一階段不同，' : ''}送出後不能修改。</p>`))) return;
    const r = await api({ method: 'POST', body: { action: 'review2', signal: nrv.signal, t: nrv.t, verdict: b.dataset.s2, full, reason } });
    toast(r.ok ? '最終結論已送出' : r.error); load(false);
  });
  bind('#copyReport', () => copy(monthReport()));
  bind('#epsForm', epsBox);
  bind('#settings', () => showSettings());
  bind('#homeSet', () => showSettings());
}
function modal(html) { const el = $('#modal'); el.innerHTML = `<div class="box">${html}</div>`; el.hidden = false; el.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal); histSync(); }
function closeModal() { $('#modal').hidden = true; histSync(); }
// v1.9.12 手機返回鍵：先關小視窗，再回首頁，在首頁再按一次才離開
try { history.scrollRestoration = 'manual'; } catch (e) {}   // 不然返回時會跳回舊位置
let hd = (history.state && history.state.d) || 0, hBusy = false, hTm;
const hDepth = () => (st.page !== 'home' ? 1 : 0) + wzDepth() + ($('#modal').hidden ? 0 : 1);
function histSync() { clearTimeout(hTm); hTm = setTimeout(() => { if (hBusy) return; const d = hDepth(); if (d > hd) while (hd < d) history.pushState({ d: ++hd }, ''); else if (d < hd) { hBusy = true; history.go(d - hd); } }, 0); }
window.addEventListener('popstate', e => {
  const k = (e.state && e.state.d) || 0; hd = k; if (hBusy) { hBusy = false; return histSync(); }
  if (k < hDepth() && !$('#modal').hidden) { const n = $('#cfNo'); if (n) n.click(); else closeModal(); } if (k < hDepth() && wzDepth()) { while (k < hDepth() && wzDepth()) st.form.step = wzPrev(st.form); if (k === hDepth()) wzGo(st.form.step); } if (k < hDepth() && st.page !== 'home') { if (st.m) go('home'); else st.page = 'home'; } histSync();
});
function confirmBox(html) { return new Promise(res => { modal(html + '<button class="btn primary full" id="cfYes">確定</button><button class="btn full" id="cfNo">取消</button>'); $('#cfYes').onclick = () => { closeModal(); res(true); }; $('#cfNo').onclick = () => { closeModal(); res(false); }; }); }
function copy(text) { navigator.clipboard.writeText(text).then(() => toast('已複製'), () => modal(`<pre>${esc(text)}</pre><button class="btn full" data-close>關閉</button>`)); }
let toastT; function toast(msg) { let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:96px;background:#000;color:#fff;padding:12px;border-radius:10px;font-weight:800;z-index:30;text-align:center'; document.body.appendChild(el); } el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 3500); }

document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => go(b.dataset.p));
$('#btnReload').onclick = reload;
$('#btnSet').onclick = () => showSettings();
setInterval(tick, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  let reloaded = false;   // 新版 service worker 接手後自動重新整理一次，換成最新檔案
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
try { localStorage.removeItem('tl_cache'); } catch (e) {}   // 舊版 localStorage 快取（太大），改用 Cache Storage
zwSet(flag('zw') || '60');
load(true).then(shotInit);
