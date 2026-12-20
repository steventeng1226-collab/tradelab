/* TradeLab 前端 v1.0.9 */
'use strict';
const APP_VERSION = '1.0.9';
const $ = s => document.querySelector(s);
const N = TL.NAMES;
const st = { page: 'home', data: null, m: null, form: null, quotes: {}, perfAcc: 'D', loading: false, err: null };
const LS = { url: 'tl_gas_url', key: 'tl_key', cache: 'tl_cache' };

// ---------- 格式 ----------
const money = v => v == null ? '—' : Math.round(v).toLocaleString('zh-TW');
const pct = (v, d = 1) => v == null || isNaN(v) ? '—' : (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
const cls = v => v == null || Math.abs(v) < 0.00005 ? '' : v > 0 ? 'pos' : 'neg';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tw2vn = hm => { const [h, m] = hm.split(':').map(Number); return String((h + 23) % 24).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };
// D 組參考價（只顯示，不會自動下單）：停損＝虧損 10%（同 B 組規則）；目標＝本益比回到 P75（同 B 組賣出點）
function refPx(t, cost, sh, inc) {
  const dg = st.m.diag.find(x => x.t === t);
  return { stop: sh ? (cost * 0.9 - (inc || 0)) / sh : null, target: dg && dg.eps > 0 && dg.p75 ? dg.eps * dg.p75 : null };
}
// D 組可用現金：最近一天淨值扣掉個股與 0053 的比重；起跑前＝本金一半（起跑日先買 50% 0053）
function dCash(D) {
  const L = D.series && D.series.length ? D.series[D.series.length - 1] : null;
  return L ? Math.max(0, D.nav * (1 - (L[2] || 0) - (L[3] || 0))) : st.m.capital * 0.5;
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
    st.m = TLM.build(st.data);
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
  $('#main').innerHTML = ({ home, decide, market, rules, perf, pdca })[st.page]();
  bindPage();
  window.scrollTo(0, 0);
}
function go(p) { st.page = p; render(); if (p === 'market') loadMarket(false); }

// ---------- ① 首頁 ----------
function home() {
  const m = st.m, D = m.acc.find(a => a.k === 'D'), md = d => d.slice(5).replace('-', '/');
  const add = (d, mo) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + mo, +d.slice(8, 10))).toISOString().slice(0, 10);
  const prevDay = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - 864e5).toISOString().slice(0, 10);
  const ms = [['試跑', `${md(m.cfg.trialStart || m.runStart)}–${md(prevDay(m.start))}`, m.cfg.trialStart || m.runStart], ['正式起跑', m.start.replace(/-/g, '/'), m.start],
    ['首次檢討', add(m.start, 3).replace(/-/g, '/'), add(m.start, 3)], ['半年檢討', add(m.start, 6).replace(/-/g, '/'), add(m.start, 6)]];
  const cur = ms.reduce((k, x, i) => m.today >= x[2] ? i : k, 0);
  const timeline = `<div class="card hero"><div class="tl">${ms.map((x, i) => `<div class="tl-i ${i < cur ? 'done' : i === cur ? 'cur' : ''}"><i></i><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div></div>`;
  const p = m.pdca, dayN = m.started ? m.tdays.length : 0;
  const tiles = [['交易日', dayN + ' 天'], ['AI 審查', m.reviews.length + ' 次'], ['實際交易', (D.trades || []).length + ' 筆'], ['看 AI 後改變', (p ? p.acts.modified : 0) + ' 次']];
  const disc = `<div class="card"><div class="ch"><b>◎ 紀律實驗進度</b><span class="muted">${m.phase === '試跑' ? '試跑' : '正式'}第 ${dayN} 天</span></div>
    <div class="tiles">${tiles.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    ${p ? `<div class="muted">主動不交易 ${p.acts.none}｜追價 ${p.chase}｜超過風控 ${p.heavy}｜未填 ${p.acts.missed}</div>` : ''}</div>`;
  const badge = { A: '#7b3fd6', Ap: '#9b6be0', B: '#1f5fbf', C: '#1b8a4b', D: '#e8780c', S: '#8a8f98' };
  const accts = `<div class="card"><div class="ch"><b>▤ 帳戶總覽</b><span class="muted">本金 ${money(m.capital / 10000)} 萬</span></div>
    ${m.acc.map(a => `<div class="acc"><span class="bd" style="background:${badge[a.k]}">${a.k === 'Ap' ? "A'" : a.k === 'S' ? 'D' : a.k}</span><span class="nm">${a.k === 'S' ? 'D 影子線（即時）' : a.name.split('　')[1]}</span><span class="nv">${money(a.nav)}</span><span class="rt ${cls(a.ret)}">${pct(a.ret)}</span></div>`).join('')}
    ${m.revealed ? '' : '<div class="muted">B、C 今天的訊號在你送出後才揭曉</div>'}</div>`;
  const nr = m.cNeedReview, tasks = [
    [m.revealed, '完成個人決定（D 組）', m.revealed ? '' : `<button class="btn small primary" data-go="decide">去填寫</button>`],
    [m.dataReady, `市場資料已更新（台股 ${md(m.last)}）`, ''],
    [!nr || !!(nr && nr.done && (nr.done.s2At || !nr.done.envAt)), nr ? `完成 AI 審查（C 組，期限 ${md(m.X)} 越 07:30）` : '今天沒有交易訊號，C 組不需審查', nr && !(nr.done) && m.revealed ? `<button class="btn small primary" data-go="rules">去審查</button>` : '']];
  for (const e of epsDue()) tasks.push([false, e, `<button class="btn small" data-go="pdca">輸入</button>`]);
  { const ps = D.pos, q = ps ? m.quotes[ps.t] : null, r = ps ? refPx(ps.t, ps.cost, ps.sh, ps.inc) : null;
    if (ps && q.close <= r.stop) tasks.unshift(['bad', `${N[ps.t]} 收盤 ${q.close} 已跌破停損參考價 ${r.stop.toFixed(1)}：請決定賣出，或寫下繼續持有的理由`, `<button class="btn small primary" data-go="decide">去決定</button>`]); }
  const task = `<div class="card"><div class="ch"><b>▦ 今日任務</b><span class="muted">成交日 ${md(m.X)}</span></div>
    ${tasks.map(([ok, t, b]) => `<div class="task ${ok === 'bad' ? 'bad' : ok ? 'ok' : ''}"><i>${ok === 'bad' ? '!' : ok ? '✔' : ''}</i><span>${t}</span>${b}</div>`).join('')}</div>`;
  const warns = [];
  m.acc.forEach(a => { if (a.dd <= -0.10) warns.push(`${a.name.split('　')[0]} 回撤 ${pct(a.dd)}`); });
  if (m.missStreak >= 3) warns.push(`D 組連續 ${m.missStreak} 天未填`);
  if (String(m.cfg.dPaused) === 'true') warns.push('D 組暫停中');
  if (st.data.offline) warns.push('顯示上次資料，正在更新');
  const ps = D.pos, q = ps ? m.quotes[ps.t] : null;
  const rp = ps ? refPx(ps.t, ps.cost, ps.sh, ps.inc) : null;
  const hold = ps ? `${N[ps.t]} ${(ps.sh / 1000).toFixed(2).replace(/\.00$/, '')} 張｜成本 ${(ps.cost / ps.sh).toFixed(1)}｜<span class="${cls((ps.sh * q.close + ps.inc) / ps.cost - 1)}">${pct((ps.sh * q.close + ps.inc) / ps.cost - 1)}</span>｜占 ${(ps.sh * q.close / D.nav * 100).toFixed(0)}%<div class="muted">停損參考 ${rp.stop.toFixed(1)}｜目標參考 ${rp.target ? rp.target.toFixed(1) : '—'}（只是參考，不會自動賣）</div>` : (!m.started ? '全現金，等待起跑' : '沒有個股（只有 0053 與現金）');
  return timeline + (warns.length ? `<div class="card warn"><b>⚠ ${warns.map(esc).join('｜')}</b></div>` : '') + disc + accts + task +
    `<div class="card"><b>我的持股</b>｜${hold}</div><div class="muted foot">App ${APP_VERSION}｜引擎 ${TL.ENGINE_VERSION}｜後端 ${esc(st.data.version || '—')}</div>`;
}
function discipline(m) {
  const add = (d, mo) => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + mo, +d.slice(8, 10))); return x.toISOString().slice(5, 10).replace('-', '/'); };
  const p = m.pdca, cells = p ? [['交易日', m.tdays.length], ['主動不交易', p.acts.none], ['追價', p.chase], ['看AI後改', p.acts.modified], ['超過風控', p.heavy], ['AI審查', m.reviews.length]] : null;
  return `<div class="card tight"><div class="foot"><b>紀律實驗進度</b><span class="muted">3 個月檢討 ${add(m.start, 3)}｜半年 ${add(m.start, 6)}</span></div>
    ${cells ? `<div class="grid2">${cells.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` : '<div class="muted">起跑後開始累計：交易日、主動不交易、追價、看 AI 後改變、超過風控、AI 審查次數</div>'}</div>`;
}
function holdCard(a, m) {
  if (!a.pos) return '<div class="card">目前沒有個股，只有 0053 與現金。</div>';
  const p = a.pos, q = m.quotes[p.t], val = p.sh * q.close, pnl = (val + p.inc) / p.cost - 1;
  return `<div class="card"><div class="big">${N[p.t]} ${p.t}　${(p.sh / 1000).toFixed(2).replace(/\.00$/, '')} 張</div>
  <div class="row"><span class="k">平均成本</span><span class="v">${(p.cost / p.sh).toFixed(2)}</span></div>
  <div class="row"><span class="k">收盤價（${q.day}）</span><span class="v">${q.close.toFixed(2)}</span></div>
  <div class="row"><span class="k">損益（含股利）</span><span class="v ${cls(pnl)}">${pct(pnl)}</span></div>
  <div class="row"><span class="k">部位占淨值</span><span class="v">${pct(val / a.nav).replace('+', '')}</span></div></div>`;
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
async function loadMarket(force) {
  if (!st.mk) { try { const c = await caches.open(DATA_CACHE), r = await c.match(MK_CACHE); if (r) { st.mk = { ...(await r.json()), old: true }; if (st.page === 'market') render(); } } catch (e) {} }
  if (!force && st.mk && !st.mk.old && Date.now() - st.mk.got < 10 * 60e3) return;
  if (st.mkLoading) return; st.mkLoading = true; if (st.page === 'market') render();
  try {
    const r = await api(force ? { action: 'market', force: '1' } : { action: 'market' }, 60000);
    if (!r.ok) throw new Error(r.error || '讀取失敗');
    st.mk = { ...r, got: Date.now() };
    try { const c = await caches.open(DATA_CACHE); await c.put(MK_CACHE, new Response(JSON.stringify(st.mk))); } catch (e) {}
    if (force) toast('市場行情已更新');
  } catch (e) { toast('市場行情：' + e.message + (st.mk ? '（顯示上次資料）' : '')); }
  st.mkLoading = false; if (st.page === 'market') render();
}
function spark(v) {
  if (!v || v.length < 2) return '<svg class="spk" viewBox="0 0 80 26"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v), W = 80, H = 26, k = hi > lo ? (H - 4) / (hi - lo) : 0;
  const pts = v.map((y, i) => (i * W / (v.length - 1)).toFixed(1) + ',' + (H - 2 - (y - lo) * k).toFixed(1)).join(' ');
  const c = v[v.length - 1] >= v[0] ? '#d23a3a' : '#1b8a4b';
  return `<svg class="spk" viewBox="0 0 80 26" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function mkRow(x, sub) {
  if (!x || x.error) return `<div class="mk"><div class="mn"><b>${esc(x ? x.name : '')}</b><span>${esc(sub || '')}</span></div><div class="mp muted">${x && x.error ? '抓取失敗' : '—'}</div></div>`;
  const d = x.prev ? x.close - x.prev : null;
  return `<div class="mk"><div class="mn"><b>${esc(x.name)}</b><span>${esc(sub)}・${twTime(x.time)}</span></div>${x.spark ? spark(x.spark) : '<span class="spk"></span>'}
    <div class="mp ${cls(x.chg)}">${fmtPx(x.close)}</div><div class="mc ${cls(x.chg)}">${pct(x.chg, 2)}<br>${d == null ? '' : (d >= 0 ? '+' : '') + fmtPx(Math.round(d * 100) / 100)}</div></div>`;
}
function market() {
  const k = st.mk;
  if (!k) return `<div class="card">${st.mkLoading ? '市場行情載入中…（第一次約 10–20 秒）' : '尚未取得市場行情'}</div><button class="btn full" id="mkRefresh">更新</button>`;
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
    <div class="card tight"><div class="ch"><b>台股</b><span class="muted">走勢＝近 20 日收盤</span></div>${tw}</div>
    <div class="card tight"><div class="ch"><b>國際</b><span class="muted">時間＝台灣時間</span></div>${intl}</div>
    <div class="foot"><span class="muted">${st.mkLoading ? '更新中…' : '抓取 ' + esc(twTime(k.fetched)) + (k.old ? '（上次資料）' : '')}｜公開行情、盤中不自動更新</span><button class="btn small" id="mkRefresh">更新</button></div>`;
}
function statsCard() {
  if (!st.stats) return '<div class="card tight">國際連動統計：尚未取得海外歷史資料</div>';
  return `<div class="card tight"><b>國際連動統計</b>（資料至 ${st.stats.cutoff.slice(5)}，每月重算）` + TL.STOCKS.concat('0053').map(t => `<details><summary>${t === '0053' ? '0053' : N[t]}</summary><pre>${esc(TLS.text(st.stats, t))}</pre></details>`).join('') + '</div>';
}

// ---------- ② 我的決定 ----------
function decide() {
  const m = st.m, D = m.acc.find(a => a.k === 'D'), paused = String(m.cfg.dPaused) === 'true';
  const mkt = `<div class="card tight"><b>行情</b>（收盤 ${m.last.slice(5)}）<table class="cmp"><tr><th>股票</th><th>收盤</th><th>漲跌</th><th>本益比</th><th>分位</th><th>即時</th></tr>${TL.TICKERS.map(t => {
    const q = m.quotes[t], dg = m.diag.find(x => x.t === t), lq = st.quotes[t];
    return `<tr><td>${t === '0053' ? '0053' : N[t]}</td><td>${q.close.toFixed(2)}</td><td class="${cls(q.close / q.prev - 1)}">${pct(q.close / q.prev - 1, 2)}</td><td>${dg && dg.pe ? dg.pe.toFixed(1) : '—'}</td><td>${dg && dg.pct != null ? 'P' + Math.round(dg.pct) : '—'}</td><td>${lq ? lq.price : '—'}</td></tr>`;
  }).join('')}</table><div class="foot"><span class="muted">只有公開數據；進場判定送出後揭曉</span><button class="btn small" id="qAll">抓即時</button></div></div>`;
  const intl = intlCard('國際參考行情', true);
  if (paused) return mkt + intl + `<div class="card warn"><div class="big">D 組暫停中</div><button class="btn primary" id="unpause">恢復 D 組</button></div>`;
  let body = '';
  if (m.revealed && !st.form) body = revealCard() + `<button class="btn full" id="modify">看過訊號後想改（另記一筆，不影響 D 組成交）</button>`;
  else body = formHtml(D);
  return mkt + intl + body + `<button class="btn danger full" id="pause" style="margin-top:18px">一鍵暫停 D 組</button>`;
}
function formHtml(D) {
  const m = st.m, f = st.form || (st.form = { act: null, t: D.pos ? D.pos.t : null, lots: 1, reasons: [], conf: null, note: '', impPrice: '', impAuto: null, impTime: '', modify: m.revealed });
  const acts = D.pos ? ['buy', 'sell', 'sellall', 'hold'] : ['buy', 'none'];
  const label = a => D.pos && a === 'buy' ? '加碼（攤平）' : actName[a];
  const needT = ['buy', 'sell', 'sellall'].includes(f.act), needLots = ['buy', 'sell'].includes(f.act);
  const fill = m.fillFor(TLM.nowTW());
  let est = '';
  if (needLots && f.t) {
    const price = +f.impPrice || m.quotes[f.t].close, v = f.lots * 1000 * price;
    const cash = dCash(D), unit = 1000 * price * (1 + TL.SLIP) * (1 + TL.FEE), maxL = Math.floor(cash / unit);
    est = `<div class="muted">約 ${money(v)} 元，占 D 組淨值 ${(v / D.nav * 100).toFixed(1)}%</div>`;
    if (f.act === 'buy' && v * (1 + TL.SLIP) * (1 + TL.FEE) > cash) est += `<div class="ng">現金不足：可用約 ${money(cash)} 元，成交時會自動減為約 ${maxL} 張${maxL ? '' : '（買不到）'}</div>`;
    if (f.act === 'buy') { const r = refPx(f.t, price, 1); est += `<div class="muted">以 ${price} 買進 → 停損參考 ${r.stop.toFixed(1)}（−10%）｜目標參考 ${r.target ? r.target.toFixed(1) + '（P75）' : '—'}｜只是參考，不會自動賣</div>`; }
  }
  return `<div class="card"><div class="ch"><b>✎ ${f.modify ? '修改（看過訊號後）' : 'D 組：我的決定'}</b></div>${f.modify ? '<div class="ng">這筆會記為「看過訊號後改變」，不會進 D 組成交。</div>' : ''}
  <div class="muted">預定成交日：<b>${fill}</b> 開盤（以後端判定為準）</div>
  <div class="acts">${acts.map(a => `<button class="act act-${a} ${f.act === a ? 'sel' : ''}" data-act="${a}"><b>${{ buy: '↑', sell: '↓', sellall: '⇊', hold: '■', none: 'Ⅱ' }[a]}</b>${label(a)}</button>`).join('')}</div>
  ${needT ? `<label>股票</label><div>${(D.pos ? [D.pos.t] : TL.STOCKS).map(t => `<button class="btn ${f.t === t ? 'sel' : ''}" data-t="${t}">${N[t]}</button>`).join('')}</div>` : ''}
  ${needLots ? `<label>張數</label><div class="stepper"><button data-step="-1">−</button><input id="lots" type="number" inputmode="numeric" min="1" value="${f.lots}"><button data-step="1">＋</button></div>${est}` : ''}
  ${needT ? `<label>衝動當下報價</label><div class="stepper"><input id="imp" type="number" inputmode="decimal" step="0.05" value="${f.impPrice}"><button id="qOne" style="width:auto;padding:0 10px;font-size:17px">抓報價</button></div>
  <div class="muted">${f.impAuto ? `自動抓取 ${f.impAuto}（${f.impTime.slice(11, 16)}，可能延遲數分鐘）` : '未抓取；可手動輸入看到的價格'}</div>` : ''}
  ${f.act ? `<label>${f.act === 'buy' ? '為什麼想買' : ['sell', 'sellall'].includes(f.act) ? '為什麼想賣' : '為什麼不動'}（可複選）</label><div class="chips">${(TLM.REASONS_BY[f.act] || TLM.REASONS).map(r => `<button class="chip ${f.reasons.includes(r) ? 'sel' : ''}" data-r="${r}">${r}</button>`).join('')}</div>
  <label>信心程度</label><div>${['低', '中', '高'].map(c => `<button class="btn ${f.conf === c ? 'sel' : ''}" data-conf="${c}">${c}信心</button>`).join('')}</div>
  <label>備註（選填）</label><input id="note" value="${esc(f.note)}">
  <button class="btn primary full" id="submit" style="margin-top:14px">送出</button>` : ''}
  ${f.modify ? '<button class="btn full" id="cancelMod">取消修改</button>' : ''}</div>`;
}
function revealCard() {
  const m = st.m, d = m.dForX[0], mod = m.dForX.slice(1);
  if (!m.dataReady) return `<div class="card">已送出：${actText(d)}<br>收盤資料更新後（約台灣 14:40）才揭曉 B、C 組判斷。</div>`;
  if (!m.bSignal) return `<div class="card">已送出：${actText(d)}<br>B、C 組在起跑前一個交易日收盤後才產生第一筆訊號。</div>`;
  const b = m.bSignal, c = m.cSignal, same = sameAs(d, b), D = m.acc.find(a => a.k === 'D');
  const row = (who, act, t, lots, basis) => {
    const q = t ? m.quotes[t] : null, v = q && lots ? lots * 1000 * q.close : 0, w = D.nav ? v / D.nav : 0;
    return `<tr><td>${who}</td><td>${act}</td><td>${t ? N[t] : '—'}</td><td>${lots || 0}</td><td>${pct(w, 0).replace('+', '')}</td><td class="${cls(-w * 0.1)}">${w ? pct(-w * 0.1, 1) : '0%'}</td><td>${basis}</td></tr>`;
  };
  const dLots = d.act === 'buy' ? d.lots : 0, bLots = b.act === 'buy' ? b.lots : 0, cLots = c.act === 'buy' ? c.lots : 0;
  return `<div class="card tight reveal"><b>成交日 ${m.X.slice(5)} 的三組決定</b>
  <table class="cmp nw"><tr><th></th><th>決定</th><th>標的</th><th>張</th><th>部位</th><th>跌10%</th><th>依據</th></tr>
  ${row('B', b.act === 'buy' ? '買進' : b.act === 'sell' ? '賣出' : '等待', b.t, bLots, '固定規則')}
  ${row('C', c.act === 'buy' ? '買進（待審）' : c.act === 'sell' ? '賣出' : '等待', c.t, cLots, '規則＋AI')}
  ${row('D 你', actName[d.act], d.t, dLots, '個人判斷')}</table>
  <div class="${same ? 'ok' : 'ng'}" style="margin-top:4px;font-weight:800">${!same ? '你和 B 組不同' : (b.act === 'buy' && d.lots !== b.lots ? `同方向，張數不同（你 ${d.lots}／B ${b.lots}）` : '你和 B 組相同')}</div>
  <div class="muted">部位與跌 10% 影響以 D 組淨值估算；C 組待 AI 審查</div>
  ${mod.length ? `<div class="muted">看過後修改 ${mod.length} 筆：${mod.map(actText).join('；')}</div>` : ''}</div>`;
}
const actText = d => !d ? '—' : actName[d.act] + (d.t ? ' ' + N[d.t] : '') + (d.lots && ['buy', 'sell'].includes(d.act) ? ' ' + d.lots + ' 張' : '');
const sameAs = (d, b) => { if (!d || !b) return false; const dAct = ['hold', 'none'].includes(d.act) ? 'wait' : d.act === 'sellall' ? 'sell' : d.act; return dAct === b.act && (dAct === 'wait' || d.t === b.t); };

async function fetchQuote(t) {
  const r = await api({ action: 'quote', t });
  if (!r.ok) throw new Error(r.error); st.quotes[t] = r; return r;
}
async function submitDecision() {
  const m = st.m, f = st.form, now = TLM.nowTW();
  if (!f.act) return toast('請選動作');
  if (['buy', 'sell', 'sellall'].includes(f.act) && !f.t) return toast('請選股票');
  if (!f.conf) return toast('請選信心程度');
  const fill = m.fillFor(now);
  const body = { action: 'decide', act: f.act, t: ['buy', 'sell', 'sellall'].includes(f.act) ? f.t : '', lots: ['buy', 'sell'].includes(f.act) ? +f.lots : 0,
    reasons: f.reasons, conf: f.conf, note: f.note, fill, impPrice: f.impPrice ? +f.impPrice : '', impAuto: f.impAuto || '',
    impSource: !f.impPrice ? '' : (f.impAuto && +f.impPrice === +f.impAuto ? '自動' : '手動'), impTime: f.impAuto && +f.impPrice === +f.impAuto ? f.impTime : now, impDay: now.slice(0, 10), device: 'pwa ' + APP_VERSION };
  const ok = await confirmBox(`<div class="big">確認送出？</div><p>${actText({ ...body })}<br>信心：${f.conf}<br>預定成交日：${fill} 開盤</p><p class="ng">送出後不可修改${f.modify ? '' : '，並立即揭曉 B、C 組判斷'}。</p>`);
  if (!ok) return;
  const r = await api({ method: 'POST', body });
  if (!r.ok) return toast(r.error);
  toast(r.afterReveal ? '已記錄（看過訊號後的修改）' : `已送出 ${r.at.slice(11, 16)}，成交日 ${r.fill}`);
  st.form = null; await load(false);
}

// ---------- ③ 紀律與 AI ----------
function rules() {
  const m = st.m;
  if (!m.revealed) return `<div class="card lock"><div class="big">🔒 先送出今天的決定</div><p>成交日 ${m.X} 的 B、C 組判斷，要等你在「我的決定」送出後才顯示，避免影響你的判斷。</p><button class="btn primary" data-go="decide">去填寫</button></div>` + diffTable();
  if (!m.dataReady) return `<div class="card lock">收盤資料尚未更新（約台灣 14:40）。</div>` + diffTable();
  if (!m.bSignal) return `<div class="card lock">B、C 組在起跑前一個交易日（${m.runStart} 的前一個交易日）收盤後才產生第一筆訊號。</div>`;
  const B = m.R.B, dg = m.diag;
  let h = `<h2>B 組：${m.bSignal.text}</h2>`;
  const ck = v => `<span class="${v ? 'ok' : 'ng'}">${v ? '✔' : '✘'}</span>`;
  h += `<div class="card tight"><table class="cmp nw"><tr><th>股票</th><th>收盤</th><th>PE</th><th>P25</th><th>P75</th><th>EPS</th><th>≤P25</th><th>5日線</th></tr>${dg.map(d => `<tr><td>${d.name}</td><td>${d.close.toFixed(1)}</td><td>${d.pe ? d.pe.toFixed(1) : '—'}</td><td>${d.p25 ? d.p25.toFixed(1) : '—'}</td><td>${d.p75 ? d.p75.toFixed(1) : '—'}</td><td>${ck(d.epsOk)}</td><td>${ck(d.peOk)}</td><td>${ck(d.above)}</td></tr>`).join('')}</table>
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
function diffTable() {
  const m = st.m; if (!m.started) return '';
  const days = m.M.cal.filter(d => d >= m.runStart).slice(-10).reverse();
  const f = (k, d) => (m.R[k].fills.filter(x => x.day === d && x.t !== '0053').map(x => (x.side === 'buy' ? '買' : '賣') + N[x.t] + x.lots).join('、')) || '—';
  const dd = d => { const x = m.decs.find(y => y.fill === d && y.original); return x ? actName[x.act] + (x.t ? N[x.t] : '') : '未填'; };
  return `<h2>近 10 個交易日：三組做了什麼</h2><div class="scroll"><table><tr><th>日期</th><th>B</th><th>C</th><th>D 決定</th><th>D 成交</th></tr>${days.map(d => `<tr><td>${d.slice(5)}</td><td>${f('B', d)}</td><td>${f('C', d)}</td><td>${dd(d)}</td><td>${f('D', d)}</td></tr>`).join('')}</table></div>`;
}

// ---------- ④ 績效 ----------
const COLORS = { A: '#7a7a7a', Ap: '#000000', B: '#0040b0', C: '#7b1fa2', D: '#c00000', S: '#e07000' };
function perf() {
  const m = st.m; if (!m.started) return `<div class="card tight">${m.runStart} 起跑後才有績效。</div>`;
  const acc = m.acc, g = k => acc.find(a => a.k === k), dd = st.chart === 'dd';
  const cmp = [['B', 'D', 'B−D 紀律−我'], ['C', 'D', 'C−D AI−我'], ['C', 'B', 'C−B AI 價值'], ['D', 'S', 'D−影子 延後成交'], ['B', 'Ap', "B−A'"], ['D', 'Ap', "D−A'"], ['D', 'A', 'D−A 全 0053']];
  const series = dd ? acc.filter(a => a.k !== 'S').map(a => { let pk = 0; return { k: a.k, pts: a.series.map(p => { pk = Math.max(pk, p[1]); return [p[0], p[1] / pk - 1]; }) }; })
    : acc.map(a => ({ k: a.k, pts: a.series.map(p => [p[0], p[1] / m.capital]) }));
  let h = `<div class="card tight"><div class="foot"><b>${dd ? '回撤' : '淨值'}</b><span><button class="btn small ${dd ? '' : 'sel'}" data-chart="nav">淨值</button><button class="btn small ${dd ? 'sel' : ''}" data-chart="dd">回撤</button></span></div>
    ${lineChart(series, dd ? v => (v * 100).toFixed(0) + '%' : v => (v * 100 - 100).toFixed(0) + '%')}
    <div class="legend">${acc.map(a => `<span><i style="background:${COLORS[a.k]}"></i>${a.k === 'S' ? '影子' : a.name.split('　')[0]}</span>`).join('')}</div></div>`;
  h += `<div class="card tight"><table class="cmp"><tr><th>帳戶</th><th>淨值</th><th>報酬</th><th>最大回撤</th><th>成本</th></tr>${acc.map(a => `<tr><td>${a.k === 'S' ? '影子' : a.name.split('　')[0]}</td><td>${money(a.nav)}</td><td class="${cls(a.ret)}">${pct(a.ret)}</td><td>${pct(a.mdd)}</td><td>${money(a.log ? a.log.costs : 0)}</td></tr>`).join('')}</table></div>`;
  h += `<div class="card tight"><b>風險與交易</b><table class="cmp"><tr><th>帳戶</th><th>完整交易</th><th>平均投入個股</th><th>最大單筆虧損</th><th>平均持有</th></tr>${acc.filter(a => ['B', 'C', 'D', 'S'].includes(a.k)).map(a => `<tr><td>${a.k === 'S' ? '影子' : a.k}</td><td>${a.risk.n}</td><td>${pct(a.risk.avgW, 0).replace('+', '')}</td><td class="${cls(a.risk.worst)}">${a.risk.worst == null ? '—' : money(a.risk.worst)}</td><td>${a.risk.avgDays == null ? '—' : Math.round(a.risk.avgDays) + ' 天'}</td></tr>`).join('')}</table></div>`;
  h += `<div class="card tight"><b>比較（金額｜報酬差）</b><table class="cmp">${cmp.map(([x, y, t]) => { const d = g(x).nav - g(y).nav; return `<tr><td>${t}</td><td class="${cls(d)}">${d >= 0 ? '+' : ''}${money(d)}</td><td class="${cls(d)}">${pct(g(x).ret - g(y).ret)}</td></tr>`; }).join('')}</table></div>`;
  const sel = g(st.perfAcc);
  h += `<details class="card tight" ${st.tradesOpen ? 'open' : ''} id="tradesBox"><summary>交易明細</summary><div>${['B', 'C', 'D', 'S'].map(k => `<button class="btn small ${st.perfAcc === k ? 'sel' : ''}" data-acc="${k}">${k === 'S' ? '影子' : k}</button>`).join('')}</div>
  <table class="cmp"><tr><th>日期</th><th>動作</th><th>股票</th><th>張</th><th>價格</th></tr>${sel.fills.slice().reverse().map(f => `<tr><td>${f.day.slice(2)}</td><td>${f.side === 'buy' ? (f.add ? '加碼' : '買') : '賣'}</td><td>${N[f.t]}</td><td>${+f.lots.toFixed(2)}</td><td>${f.price.toFixed(2)}</td></tr>`).join('')}</table>
  ${sel.trades.length ? `<table class="cmp"><tr><th>已實現 買→賣</th><th>股票</th><th>損益</th><th>報酬</th></tr>${sel.trades.slice().reverse().map(t => `<tr><td>${t.d0.slice(5)}→${t.d1.slice(5)}</td><td>${N[t.t]}</td><td class="${cls(t.pnl)}">${money(t.pnl)}</td><td class="${cls(t.ret)}">${pct(t.ret)}</td></tr>`).join('')}</table>` : ''}</details>`;
  return h;
}
function lineChart(series, fmt) {
  const W = 680, H = 230, L = 54, R = 10, T = 10, B = 28, all = series.flatMap(s => s.pts.map(p => p[1]));
  if (!all.length) return '';
  let lo = Math.min(...all), hi = Math.max(...all); if (hi - lo < 1e-6) { hi += 0.01; lo -= 0.01; }
  const n = Math.max(...series.map(s => s.pts.length)), x = i => L + (W - L - R) * (n <= 1 ? 0 : i / (n - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => lo + (hi - lo) * f);
  const days = series[0].pts.map(p => p[0]);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const t of ticks) s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#bbb"/><text x="${L - 6}" y="${y(t) + 5}" font-size="15" text-anchor="end" font-weight="700">${fmt(t)}</text>`;
  [0, Math.floor((n - 1) / 2), n - 1].forEach(i => { if (days[i]) s += `<text x="${x(i)}" y="${H - 6}" font-size="15" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" font-weight="700">${days[i].slice(2)}</text>`; });
  for (const se of series) s += `<polyline fill="none" stroke="${COLORS[se.k]}" stroke-width="${se.k === 'D' ? 3.5 : 2.5}" ${se.k === 'S' ? 'stroke-dasharray="6 4"' : ''} points="${se.pts.map((p, i) => x(i).toFixed(1) + ',' + y(p[1]).toFixed(1)).join(' ')}"/>`;
  return s + '</svg>';
}

// ---------- ⑤ 檢討 ----------
function pdca() {
  const m = st.m, p = m.pdca;
  let h = '';
  if (p) {
    const a = p.acts;
    const grid = items => `<div class="grid2">${items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
    h += `<div class="card tight"><b>行為統計（次）</b>${grid([['買進', a.buy], ['賣出', a.sell], ['繼續持有', a.hold], ['主動不交易', a.none], ['未填寫', a.missed], ['看過訊號後改變', a.modified]])}</div>`;
    h += `<div class="card tight"><b>人性行為（次）</b>${grid([['追價買進', p.chase], ['虧損中加碼', p.addsLoss], ['加碼總次數', p.adds], ['重押 >25%', p.heavy], ['虧損 >10% 仍持有', p.noStop], ['B 買我沒買', p.missedBuys.length]])}
    <div class="muted">交易成本 B／C／D：${money(p.costs.B)}／${money(p.costs.C)}／${money(p.costs.D)}</div></div>`;
    h += `<details class="card tight"><summary>衝動追蹤（成交後 1／5／20 日）</summary><div class="scroll"><table class="cmp"><tr><th>成交日</th><th>決定</th><th>信心</th><th>1日</th><th>5日</th><th>20日</th></tr>${p.fo.slice().reverse().map(x => x.pend ? `<tr><td>${x.d.fill.slice(5)}</td><td>${actText(x.d)}</td><td>${x.d.conf || ''}</td><td colspan="3">待成交</td></tr>` : `<tr><td>${x.d.fill.slice(5)}</td><td>${actText(x.d)}</td><td>${x.d.conf || ''}</td>${x.r.map(v => `<td class="${cls(v)}">${pct(v)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="6">還沒有買賣決定</td></tr>'}</table></div>
    <div class="muted">買進看漲跌；賣出後股價下跌＝避開損失，上漲＝錯過獲利。</div></details>`;
    const tbl = (o, title) => `<details class="card tight"><summary>${title}</summary><table class="cmp"><tr><th>項目</th><th>次數</th><th>20 日平均（對你有利為正）</th></tr>${Object.entries(o).map(([k, v]) => `<tr><td>${k}</td><td>${v.n}</td><td class="${cls(v.m ? v.s / v.m : null)}">${v.m ? pct(v.s / v.m) : '—'}</td></tr>`).join('')}</table></details>`;
    h += tbl(p.reasons, '心理原因排行') + tbl(p.conf, '信心程度：最有把握的最賺嗎？') + '<div class="muted">一筆決定可能有多個原因，各列損益不能相加。</div>';
    if (p.fm.length) h += `<details class="card tight"><summary>看過訊號後的修改（AI 干預）</summary><div class="scroll"><table class="cmp"><tr><th>成交日</th><th>修改</th><th>20 日</th></tr>${p.fm.map(x => `<tr><td>${x.d.fill.slice(5)}</td><td>${actText(x.d)}</td><td class="${cls(x.s20)}">${x.pend ? '待成交' : pct(x.s20)}</td></tr>`).join('')}</table></div></details>`;
    if (p.sizing.length) h += `<details class="card tight"><summary>D 組已實現：選股與部位大小</summary><div class="scroll"><table class="cmp"><tr><th>股票</th><th>報酬（選股）</th><th>實際損益</th><th>部位效果</th></tr>${p.sizing.map(t => `<tr><td>${N[t.t]}</td><td class="${cls(t.ret)}">${pct(t.ret)}</td><td class="${cls(t.pnl)}">${money(t.pnl)}</td><td class="${cls(t.sizeEff)}">${money(t.sizeEff)}</td></tr>`).join('')}</table></div><div class="muted">部位效果＝實際損益 − 以 25% 標準部位計算的損益。</div></details>`;
    h += cReviewTable() + samplesCard();
    h += `<button class="btn primary full" id="copyReport">複製本月報告（給 ChatGPT／Claude）</button>`;
  } else h += `<div class="card">${m.runStart} 起跑後才有檢討資料。</div>`;
  h += `<h2>資料維護</h2><div class="card"><button class="btn full" id="epsForm">輸入季報</button><button class="btn full" id="settings">設定</button><div class="muted">App ${APP_VERSION}｜引擎 ${TL.ENGINE_VERSION}｜後端 ${esc(st.data.version || '')}</div></div>`;
  return h;
}
function monthReport() {
  const m = st.m, p = m.pdca, g = k => m.acc.find(a => a.k === k), mon = m.last.slice(0, 7);
  return `【TradeLab 月報 ${mon}｜${m.phase}｜策略未通過驗證・模擬交易】
資料至 ${m.last}，起跑 ${m.runStart}，本金 ${money(m.capital)}
${m.acc.map(a => `${a.name}：淨值 ${money(a.nav)}，報酬 ${pct(a.ret)}，最大回撤 ${pct(a.mdd)}`).join('\n')}
B−D ${money(g('B').nav - g('D').nav)}；C−D ${money(g('C').nav - g('D').nav)}；C−B ${money(g('C').nav - g('B').nav)}；D−影子線 ${money(g('D').nav - g('S').nav)}
行為：買 ${p.acts.buy}、賣 ${p.acts.sell}、持有 ${p.acts.hold}、不交易 ${p.acts.none}、未填 ${p.acts.missed}、看過訊號後改變 ${p.acts.modified}
人性：追價 ${p.chase}、虧損中加碼 ${p.addsLoss}、重押 ${p.heavy}、虧損超過10%仍持有 ${p.noStop}、B買我沒買 ${p.missedBuys.length}
成本：B ${money(p.costs.B)}／C ${money(p.costs.C)}／D ${money(p.costs.D)}
心理原因（20日平均，對我有利為正）：${Object.entries(p.reasons).map(([k, v]) => `${k} ${v.n}次 ${v.m ? pct(v.s / v.m) : '—'}`).join('；')}
信心：${Object.entries(p.conf).map(([k, v]) => `${k} ${v.n}次 ${v.m ? pct(v.s / v.m) : '—'}`).join('；')}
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
  const m = st.m, B = m.R.B, D = m.R.D, nB = B.trades.length, nC = m.reviews.length, nCh = m.reviews.filter(r => r.changed).length, nD = D.trades.length;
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
    ['D', '你自己的決定：每個成交日第一筆算數，08:30 前鎖定，成交日開盤成交；沒有自動停損', '人的判斷與紀律'],
    ['影子', '跟 D 同一筆決定，但用你填的「衝動當下報價」立刻成交', '等開盤與馬上追的差別']];
  return `<details class="help"><summary>各組說明（A／A'／B／C／D／影子線）</summary>
  <table class="cmp"><tr><th>組</th><th>怎麼做</th><th>看什麼</th></tr>${g.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>
  <div class="muted">共同設定：每組本金相同，起跑日開盤先買 50% 0053（A 為 99.5%），個股用剩下的現金。B／C 另有風控：單一個股 ≤ 淨值 25%、停損時虧損 ≤ 淨值 2.5%、現金保留 ≥ 10%，同時只持有一檔。D 的張數超過現金時，成交會自動減到買得起的張數。</div>
  <div class="muted">比較：B−D＝紀律的價值｜C−B＝AI 的價值｜D−影子線＝等待的價值｜D−A＝選股的價值</div></details>`;
}
function showSettings(err) {
  modal(`<div class="big">設定</div>${err ? `<p class="ng">${esc(err)}</p>` : ''}
  <label>後端網址（GAS 部署網址）</label><input id="sUrl" value="${esc(localStorage.getItem(LS.url) || '')}">
  <label>密碼（試算表 Config 的 apiKey）</label><input id="sKey" value="${esc(localStorage.getItem(LS.key) || '')}">
  ${st.m && st.m.today < st.m.start ? `<label>模擬本金（起跑前可改，100～150 萬）</label><input id="sCap" type="number" step="50000" value="${st.m.capital}">` : ''}
  <button class="btn primary full" id="sSave">儲存</button>${st.m ? '<button class="btn full" data-close>取消</button>' : ''}
  ${groupsHelp()}`);
  $('#sSave').onclick = async () => {
    localStorage.setItem(LS.url, $('#sUrl').value.trim()); localStorage.setItem(LS.key, $('#sKey').value.trim());
    const cap = $('#sCap');
    if (cap && st.m && +cap.value !== st.m.capital) { const r = await api({ method: 'POST', body: { action: 'capital', capital: +cap.value } }); if (!r.ok) toast(r.error); }
    closeModal(); load(true);
  };
}

// ---------- 事件 ----------
function bindPage() {
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const f = st.form, on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => { fn(b); render(); });
  on('[data-act]', b => { if (f.act !== b.dataset.act) f.reasons = []; f.act = b.dataset.act; if (f.act === 'buy' && !f.t && st.m.acc.find(a => a.k === 'D').pos) f.t = st.m.acc.find(a => a.k === 'D').pos.t; });
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { f.t = b.dataset.t; render(); try { const q = await fetchQuote(f.t); f.impAuto = q.price; f.impPrice = q.price; f.impTime = q.time; } catch (e) { toast('抓報價失敗，可手動輸入'); } render(); });
  on('[data-r]', b => { const r = b.dataset.r; f.reasons = f.reasons.includes(r) ? f.reasons.filter(x => x !== r) : f.reasons.concat(r); });
  on('[data-conf]', b => { f.conf = b.dataset.conf; });
  on('[data-step]', b => { f.lots = Math.max(1, (+f.lots || 1) + +b.dataset.step); });
  on('[data-acc]', b => { st.perfAcc = b.dataset.acc; st.tradesOpen = true; });
  on('[data-chart]', b => { st.chart = b.dataset.chart; });
  const lots = $('#lots'); if (lots) lots.onchange = () => { f.lots = Math.max(1, Math.floor(+lots.value || 1)); render(); };
  const imp = $('#imp'); if (imp) imp.onchange = () => { f.impPrice = imp.value; };
  const note = $('#note'); if (note) note.oninput = () => { f.note = note.value; };
  const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  bind('#submit', () => { if (note) f.note = note.value; if (imp) f.impPrice = imp.value; submitDecision(); });
  bind('#qOne', async () => { try { const q = await fetchQuote(f.t); f.impAuto = q.price; f.impPrice = q.price; f.impTime = q.time; render(); } catch (e) { toast(e.message); } });
  bind('#qAll', async () => { for (const t of TL.TICKERS) { try { await fetchQuote(t); } catch (e) {} } render(); });
  bind('#modify', () => { st.form = { act: null, t: null, lots: 1, reasons: [], conf: null, note: '', impPrice: '', impAuto: null, impTime: '', modify: true }; const D = st.m.acc.find(a => a.k === 'D'); if (D.pos) st.form.t = D.pos.t; render(); });
  bind('#cancelMod', () => { st.form = null; render(); });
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
function modal(html) { const el = $('#modal'); el.innerHTML = `<div class="box">${html}</div>`; el.hidden = false; el.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal); }
function closeModal() { $('#modal').hidden = true; }
function confirmBox(html) { return new Promise(res => { modal(html + '<button class="btn primary full" id="cfYes">確定</button><button class="btn full" id="cfNo">取消</button>'); $('#cfYes').onclick = () => { closeModal(); res(true); }; $('#cfNo').onclick = () => { closeModal(); res(false); }; }); }
function copy(text) { navigator.clipboard.writeText(text).then(() => toast('已複製'), () => modal(`<pre>${esc(text)}</pre><button class="btn full" data-close>關閉</button>`)); }
let toastT; function toast(msg) { let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:96px;background:#000;color:#fff;padding:12px;border-radius:10px;font-weight:800;z-index:30;text-align:center'; document.body.appendChild(el); } el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 3500); }

document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => go(b.dataset.p));
$('#btnReload').onclick = () => load(true);
$('#btnSet').onclick = () => showSettings();
setInterval(() => { if (st.m) { const t = TLM.nowTW().slice(11, 16); $('#clock').textContent = `台 ${t}｜越 ${tw2vn(t)}`; } }, 30000);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  let reloaded = false;   // 新版 service worker 接手後自動重新整理一次，換成最新檔案
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
try { localStorage.removeItem('tl_cache'); } catch (e) {}   // 舊版 localStorage 快取（太大），改用 Cache Storage
load(true);
