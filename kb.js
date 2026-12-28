/* TradeLab 知識庫 v1.9.15（純計算，前端與 node 測試共用；個人數字只從試算表資料算出來，不寫在程式裡） */
(function (root) {
'use strict';
const CATS = { market: '市場統計', mine: '我的紀錄', none: '驗證過沒用', note: '我的心得' };
const TRIG = [['', '不跳出'], ['any', '每次下單'], ['short', '放空時'], ['long', '買進時'], ['day', '當沖時'], ['over', '留倉時'], ['margin', '用融資時'], ['dome2', '兩天倒U時'], ['bowl2', '兩天碗狀時'], ['soxdn', '費半大跌時'], ['touchup', '當天碰過漲停時'], ['touchdn', '當天碰過跌停時']];
const M = v => (v < 0 ? '−' : '+') + Math.abs(Math.round(v)).toLocaleString('zh-TW'), P = x => Math.round(x * 100) + '%';
// 從對帳單自動算的卡片：匯入新對帳單就會跟著更新
function live(h, forced) {
  const o = [], at = h ? h.to : '', add = (id, title, prob, basis, todo, trig, limits, t) => o.push({ id: 'live-' + id, cat: 'mine', live: true, at, title, prob, basis, limits: limits || '次數不多，只當提醒', todo, t: t || '', trig: trig || '', status: /推算/.test((limits || '') + basis) ? '推算' : '對帳單直接算' });
  if (forced && forced.n) add('forced', '快漲停時放空，買不回來', forced.n + ' 次賠 ' + M(forced.total).slice(1), '你的紀錄：當天漲停買不回，隔天開盤被強制買回', '離漲停 3% 以內、當天碰過漲停，都不放空', 'short');
  if (!h) return o; const span = h.span || `對帳單 ${h.from}～${h.to}`, C = h.cmp;
  if (h.afterWin && h.afterWin.n) add('afterwin', '剛賺錢，隔天再做同一檔', '勝率 ' + P(h.afterWin.rate), `${h.afterWin.n} 次，合計 ${M(h.afterWin.total)}｜${span}`, '賺錢後隔天，先休息或換少一點', 'afterwin');
  if (C) { add('over', '留倉守 3% 停損', (C.overGain >= 0 ? '少賠 ' : '多賠 ') + M(Math.abs(C.overGain)).slice(1), `用 5 分 K 回頭推算｜${C.from} 起`, '留倉一定先掛好條件單', 'over', '進場時間是推算的');
    add('day', '當沖守 3% 停損', (C.dayGain >= 0 ? '多賺 ' : '少賺 ') + M(Math.abs(C.dayGain)).slice(1), `用 5 分 K 回頭推算｜${C.from} 起`, C.dayGain < 0 ? '當成保險費：總數少賺，但能擋住最慘的那一筆' : '照做', '', '進場時間是推算的'); }
  const mg = (h.byCat || []).find(x => x.k === '融資'); if (mg && mg.n) add('margin', '用融資留倉', '勝率 ' + P(mg.rate), `${mg.n} 次，合計 ${M(mg.total)}｜${span}`, mg.total < 0 ? '賠的時候放大很多，非必要不用融資' : '張數要更小', 'margin');
  const S = (h.byDir || []).find(x => x.k === 'S'), L = (h.byDir || []).find(x => x.k === 'L'); if (S && L) add('dir', '先賣後買 vs 先買後賣', `${M(S.total)} vs ${M(L.total)}`, `先賣 ${S.n} 次、先買 ${L.n} 次，含留倉｜${span}`, '放空和買進都要同樣守停損', '', '順序是推算的，有些看不出來');
  if (h.groups && h.rows) profile(h, add, span);
  return o;
}
const sum = a => a.reduce((x, y) => x + y, 0), wan = v => (v < 0 ? '−' : '+') + (Math.abs(v) / 1e4).toFixed(1) + ' 萬', st = A => ({ n: A.length, r: A.length ? A.filter(x => x.p > 0).length / A.length : 0, s: sum(A.map(x => x.p)) }), line = (k, z) => `${k} ${z.n} 次、勝率 ${P(z.r)}、${wan(z.s)}`;
// 交易習慣：一組＝同一天、同一檔、同一種方式
function profile(h, add, span) {
  const G = h.groups, B = h.base || G, sp0 = h.span0 || span, NMX = {}; G.forEach(g => { NMX[g.t] = g.n; }); const q = g => { const r = h.rows.filter(x => x.d === g.d && x.t === g.t && (x.forced ? g.cat === '漲停買不回' : g.cat !== '漲停買不回') && (g.cat === '當沖') === /現沖/.test(x.k) && (g.cat !== '融資' || /融資/.test(x.k)) && (g.cat !== '融券' || /融券/.test(x.k)) && (g.cat !== '現股' || /普通/.test(x.k))); return Math.max(sum(r.filter(x => /買/.test(x.k)).map(x => x.q)), sum(r.filter(x => !/買/.test(x.k)).map(x => x.q))) / 1000; };
  const win = G.filter(g => g.p > 0), los = G.filter(g => g.p < 0), W = sum(win.map(g => g.p)), L = -sum(los.map(g => g.p)); if (!win.length || !los.length) return;
  const aw = W / win.length, al = L / los.length; add('all', '整體勝率和盈虧比', `勝率 ${P(win.length / G.length)}、盈虧比 ${(aw / al).toFixed(2)}`, `${G.length} 組，平均賺 ${wan(aw)}、平均賠 ${wan(-al)}｜${span}`, aw < al ? '賠的平均比賺的大，先把賠的縮小' : '保持賺大賠小', '', '一組＝同一天、同一檔、同一種方式');
  const w5 = los.slice().sort((a, b) => a.p - b.p).slice(0, 5); add('top5', '最大 5 筆虧損', `${wan(sum(w5.map(g => g.p)))}，佔全部虧損 ${P(-sum(w5.map(g => g.p)) / L)}`, w5.map(g => `${g.d.slice(5).replace('-', '/')} ${g.n}${g.cat} ${wan(g.p)}`).join('、'), '少賠這幾筆，比多做幾次更有用', '', '依對帳單逐筆');
  if (h.big && h.big.length) add('bigday', '單日賠超過 5 萬', `${h.big.length} 天，共 ${wan(h.bigSum)}`, `交易 ${h.bigDays || h.tdays} 天｜${span}`, '每天賠到 5 萬就停手', '', '依對帳單逐日');
  add('cost', '手續費和稅', `${wan(h.cost).slice(1)}，每個交易日約 ${M(h.cost / h.tdays).slice(1)} 元`, `佔扣費用前獲利的 ${h.total + h.cost > 0 ? P(h.cost / (h.total + h.cost)) : '—'}｜${sp0}`, '每少做一次沒有把握的單，就省一次費用', '', '依對帳單');
  const cat = ['當沖', '現股', '融券', '融資', '漲停買不回'].map(k => [k, st(G.filter(g => g.cat === k))]).filter(x => x[1].n).sort((a, b) => b[1].s - a[1].s); add('cat', '哪種方式賺、哪種賠', `最好 ${cat[0][0]}、最差 ${cat[cat.length - 1][0]}`, cat.map(x => line(...x)).join('；'), '賠最多的方式先停或減量', '');
  const tk = Object.keys(NMX).map(t => [t, st(G.filter(g => g.t === t))]).filter(x => x[1].n >= 5).sort((a, b) => b[1].s - a[1].s); tk.forEach(([t, z]) => add('t' + t, `${NMX[t]}：你的成績`, `勝率 ${P(z.r)}、${wan(z.s)}`, `${z.n} 組，含漲停買不回｜${span}`, z.s < 0 ? '這檔過去賠錢，進場要更嚴格' : '照紀律做', z.s < 0 ? 'any' : '', '', t));
  const HD = [['當天結束', g => g.cat !== '漲停買不回' && !g.lots], ['隔 1 天', g => g.cat === '漲停買不回' || (g.lots && days(g) <= 1)], ['2～7 天', g => g.lots && days(g) > 1 && days(g) <= 7], ['超過 7 天', g => g.lots && days(g) > 7]].map(([k, f]) => [k, st(B.filter(f))]).filter(x => x[1].n), sh = st(B.filter(g => g.cat === '漲停買不回' || (g.lots && days(g) <= 7)));
  add('hold', '抱多久最容易賠', sh.n ? `隔 1～7 天賣：${wan(sh.s)}` : '—', HD.map(x => line(...x)).join('；'), '留倉前先想好：看錯幾天內要走', '', '超過 7 天的次數很少');
  const S = [['1 張', 0, 1], ['2～3 張', 2, 3], ['4～5 張', 4, 5], ['6 張以上', 6, 1e9]], Q = B.map(g => ({ p: g.p, q: q(g) })), sz = S.map(([k, a, b]) => [k, st(Q.filter(x => x.q >= a && x.q <= b))]).filter(x => x[1].n); const sw = sz.slice().sort((x, y) => x[1].s - y[1].s); add('size', '張數大小和輸贏', `最差 ${sw[0][0]}、最好 ${sw[sw.length - 1][0]}`, sz.map(x => line(...x)).join('；'), '張數照停損金額算，不靠感覺', '');
  const amt = {}; h.rows.forEach(r => { amt[r.d] = (amt[r.d] || 0) + r.p * r.q; }); const D = h.daily, a = [], b = [], av = x => sum(x) / x.length; for (let i = 1; i < D.length; i++) (D[i - 1].p <= -50000 ? a : b).push(amt[D[i].d] || 0); if (a.length >= 5 && b.length) { const k = av(a) / av(b) - 1; add('chase', '大賠隔天，下單金額有沒有變大', `${k >= 0 ? '多' : '少'} ${P(Math.abs(k))}`, `賠超過 5 萬的隔天 ${a.length} 天，買賣合計平均 ${Math.round(av(a) / 1e4)} 萬；其他 ${b.length} 天 ${Math.round(av(b) / 1e4)} 萬`, k > 0.1 ? '可能是急著賺回來，隔天先照平常張數' : '維持', '', '只算有賣出結算的日子；原因只有你自己知道'); }
  if (h.afterLoss && h.afterLoss.n) add('afterloss', '賠錢隔天再做同一檔', '勝率 ' + P(h.afterLoss.rate), `${h.afterLoss.n} 次，合計 ${M(h.afterLoss.total)}｜${span}`, '不代表可以加碼攤平', '');
}
const days = g => Math.round((Date.parse(g.d) - Math.min(...g.lots.map(l => Date.parse(l.d)))) / 864e5);
// 下單前要跳哪幾張：條件全部符合才跳，越具體的越前面，最多 max 張
function pick(cards, ctx, max) {
  return cards.filter(c => c.trig && (!c.t || c.t === ctx.t)).map(c => ({ c, k: c.trig.split(' ') })).filter(x => x.k.every(k => k === 'any' || ctx.on.includes(k)))
    .map(x => ({ c: x.c, s: x.k.reduce((a, k) => a + ({ any: 0, long: 1, short: 1, day: 1, over: 2, margin: 3 }[k] ?? 4), 0) + (x.c.t ? 1 : 0) + (x.c.live ? 0.5 : x.c.cat === 'market' ? 0.3 : 0) }))
    .sort((a, b) => b.s - a.s).slice(0, max || 2).map(x => x.c);
}
// v1.9.0 從股價自動算的卡片：每天收盤後更新
function sigCards(sg, tot, at, nm) {
  const o = []; if (!sg || !tot) return o; const add = c => o.push({ live: true, auto: 'px', at, limits: '', todo: '', t: '', trig: '', status: '日線直接算', ...c }), by = k => Object.keys(sg.pat).map(t => { const z = sg.pat[t].all[k]; return `${nm[t]} ${z.n} 次中 ${z.hit}`; }).join('、'), yr = k => Object.values(sg.pat).reduce((a, x) => a + x.year[k].n, 0);
  const d = tot.dome, b = tot.bowl; if (d.n) add({ id: 'live-dome2', cat: d.rate - d.base >= 0.05 ? 'market' : 'none', title: '連兩天倒 U，第三天開盤後往下', prob: `${P(d.rate)}（平常 ${P(d.base)}）`, basis: `2015/6 起 ${d.n} 次：${by('dome')}`, limits: `倒 U＝上影 2% 以上、收在當天最低 40%；今年 ${yr('dome')} 次；其中 ${d.lim} 次反而收漲停`, todo: '只當參考；要做仍然守 3% 停損、每日最多賠 5 萬', trig: 'dome2 short' });
  if (b.n) add({ id: 'live-bowl2', cat: b.rate - b.base >= 0.05 ? 'market' : 'none', title: '連兩天碗狀，第三天開高', prob: `${P(b.rate)}（平常 ${P(b.base)}）`, basis: `2015/6 起 ${b.n} 次：${by('bowl')}`, limits: `碗狀＝下影 2% 以上、收在當天上半部；今年 ${yr('bowl')} 次`, todo: b.rate - b.base >= 0.05 ? '只當參考，仍然守 3% 停損' : '和平常差不多，不能當成買進的理由', trig: sg.u ? '' : 'bowl2 long' });
  const u = sg.u; if (u && u.all.n) {   // v1.9.15 連兩天 U 要搭配大盤看；放空常先被彈上去
    const lim = `三檔合計 ${u.all.n} 次、${u.days} 天；大盤用 0053 開盤代替，開高、開低是差 0.3% 以上`;
    add({ id: 'live-u-long', cat: 'market', title: '連兩天碗狀，要看大盤：開高才比較會漲', prob: `大盤開高 ${P(u.up.cc)}、開低 ${P(u.dn.cc)} 收漲`, basis: `2015/6 起：開高 ${u.up.n} 次、開低 ${u.dn.n} 次；不分大盤 ${P(u.all.cc)}（平常 ${P(u.base.cc)}）`, limits: lim, todo: `開盤後再漲只有 ${P(u.all.oc)}，不要開盤追高`, trig: 'bowl2 long' });
    add({ id: 'live-u-short', cat: 'market', title: '連兩天碗狀，第三天放空常先碰到停損', prob: `${P(u.all.stop)} 碰到 3% 停損`, basis: `2015/6 起 ${u.all.n} 次，用開盤價放空算${u.ctl == null ? '' : `；波動差不多的日子 ${P(u.ctl)}`}`, limits: lim, todo: '不放空；要做一定先掛 3% 停損', trig: 'bowl2 short' }); }
  const s = sg.sox && sg.sox.dn; if (s && s.n) add({ id: 'live-soxdn', cat: 'market', title: '費半大跌，隔天三檔多半開低', prob: Object.keys(s.by).map(t => `${nm[t]} ${P(s.by[t].open)}`).join('、'), basis: `過去 250 個交易日，費半跌 ${(-sg.th.sox.lo * 100).toFixed(0)}% 以上 ${s.n} 次；收盤也跌：${Object.keys(s.by).map(t => `${nm[t]} ${P(s.by[t].close)}`).join('、')}`, limits: '開盤已經反映一部分，開低後不一定再跌', todo: '手上有持股，開盤前先想好賣出價', trig: 'soxdn' });
  return o;
}
// 重複檢查：結論去掉標點和空白後一樣＝重複；很像＝提醒
const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function like(a, b) { const g = s => { const m = {}; for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m[k] = (m[k] || 0) + 1; } return m; }, A = g(a), B = g(b); let n = 0; Object.keys(A).forEach(k => { n += Math.min(A[k], B[k] || 0); }); return a.length + b.length > 2 ? 2 * n / (a.length + b.length - 2) : 0; }
function match(cards, have) {
  // 更新舊卡：貼上的文字沒寫的欄位，保留舊的
  const seen = {}, H = have.filter(x => !x.live && !x.th); return cards.map(c => { const k = norm(c.title), t = c.t || ''; if (seen[k + t]) return { c, kind: 'twice', old: null, act: 'skip' }; seen[k + t] = 1; const s = H.find(x => norm(x.title) === k && (x.t || '') === t); if (s) return { c, kind: 'same', old: s, act: 'update' };
    const l = H.map(x => ({ x, v: like(norm(x.title), k) })).filter(z => (z.x.t || '') === t).sort((p, q) => q.v - p.v)[0]; return l && l.v >= 0.6 ? { c, kind: 'like', old: l.x, act: 'new' } : { c, kind: '', old: null, act: 'new' }; });
}
function merge(c, old) { const o = { ...old }; ['title', 'prob', 'basis', 'limits', 'todo', 't', 'trig', 'status'].forEach(k => { if (c[k]) o[k] = c[k]; }); if (!c.nocat) o.cat = c.cat; return o; }
function repeats(have) { const m = {}; have.filter(x => !x.live && !x.th).forEach(x => { const k = norm(x.title) + (x.t || ''); (m[k] = m[k] || []).push(x); }); return Object.values(m).filter(a => a.length > 1).map(a => a.slice().sort((p, q) => p.at < q.at ? 1 : -1)); }
// 貼上文字變卡片：每行「欄位：內容」，卡片之間空一行或用 ---
const KEY = { '類別': 'cat', '結論': 'title', '機率': 'prob', '數字': 'prob', '依據': 'basis', '限制': 'limits', '怎麼做': 'todo', '股票': 't', '跳出': 'trig', '狀態': 'status' }, NM = { '國巨': '2327', '華新科': '2492', '禾伸堂': '3026', '0053': '0053' };
function parse(text) {
  const out = [], bad = []; String(text || '').replace(/\r/g, '').split(/\n\s*(?:-{3,}\s*)?\n|^-{3,}$/m).forEach(b => { if (!b.trim() || /^-+$/.test(b.trim())) return; const o = { cat: 'note', title: '', prob: '', basis: '', limits: '', todo: '', t: '', trig: '', status: '' };
    b.split('\n').forEach(l => { const m = l.replace(/[*＊#>|]/g, '').trim().match(/^(\S{2,3})\s*[：:]\s*(.*)$/); if (!m || !KEY[m[1]]) return; const k = KEY[m[1]], v = m[2].trim();
      if (k === 'cat') o.cat = Object.keys(CATS).find(x => v.includes(CATS[x])) || (/沒用|證據不足/.test(v) ? 'none' : /市場/.test(v) ? 'market' : /紀錄/.test(v) ? 'mine' : 'note'); else if (k === 't') o.t = NM[v] || (Object.values(NM).includes(v) ? v : ''); else if (k === 'trig') { const g = TRIG.find(x => x[1] === v || x[1].replace(/時$/, '') === v); o.trig = g ? g[0] : ''; } else o[k] = v; });
    if (!/^[\s*＊#>|]*類別\s*[：:]/m.test(b)) o.nocat = true;
    if (o.title) out.push(o); else bad.push(b.trim().slice(0, 30)); });
  return { cards: out, bad };
}
const STATUS = [['', '未標示'], ['算過', '算過，還沒有第二方核對'], ['兩邊核對過', '兩邊核對過'], ['證據不足', '證據不足'], ['持續觀察', '持續觀察']];
// 複製給 AI：同樣格式可以再貼回來
const text = (A, nm) => A.map((c, i) => [`編號：${c.no || i + 1}`, `類別：${CATS[c.cat]}`, `結論：${c.title}`, c.prob && `機率：${c.prob}`, c.basis && `依據：${c.basis}`, c.limits && `限制：${c.limits}`, c.todo && `怎麼做：${c.todo}`, c.t && `股票：${nm[c.t] || c.t}`, c.status && `狀態：${c.status}`].filter(Boolean).join('\n')).join('\n\n');
// 編號：市場 M、個人 P、沒用 S、心得 N
function number(A) { const n = {}, L = { market: 'M', mine: 'P', none: 'S', note: 'N' }; return A.map(c => { n[c.cat] = (n[c.cat] || 0) + 1; return { ...c, no: L[c.cat] + String(n[c.cat]).padStart(2, '0') }; }); }
const api = { sigCards, norm, match, merge, repeats, STATUS, text, number, CATS, TRIG, live, pick, parse };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLK = api;
})(this);
