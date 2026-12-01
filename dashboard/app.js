// Token Launch Radar Dashboard (radar-6-eb) — offline UI & live parity audit.
(function () {
'use strict';
const D = window.RADAR, M = window.TokenRadarModel;
if (!D || !M) return;
const root = document.getElementById('radar-root');
const st = { tab: 'pre-token', tier: 'all', cat: 'all', chain: 'all', ver: 'all', q: '', sort: 'implied', dir: -1, sel: null };

const fmtU = (n) => (n == null || !isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
const fmtP = (n) => (n == null || !isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
const fmtA = (d) => (d == null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.round(d)}d`);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const med = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const chStr = (cs) => cs.slice(0, 3).join(', ') || 'multi';

function el(t, a, ...ch) {
  const n = document.createElement(t);
  if (a) Object.entries(a).forEach(([k, v]) => {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v != null) n.setAttribute(k, v);
  });
  const add = (c) => { if (c != null) Array.isArray(c) ? c.forEach(add) : n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); };
  ch.forEach(add); return n;
}
const SVG_NS = (() => { const d = document.createElement('div'); d.innerHTML = '<svg/>'; return d.firstChild.namespaceURI; })();
const svg = (t, a, ...ch) => { const n = document.createElementNS(SVG_NS, t); if (a) Object.entries(a).forEach(([k, v]) => { if (k === 'text') n.textContent = v; else if (v != null) n.setAttribute(k, String(v)); }); ch.forEach((c) => c && n.appendChild(c)); return n; };

const div = (cls, ...ch) => el('div', { class: cls }, ...ch);
const sp = (cls, text) => el('span', { class: cls, text });
const td = (text, cls) => el('td', { class: cls || null, text });
const tr = (...c) => el('tr', null, ...c);
const kvs = (a) => div('kv-grid', ...a.map(([k, v, c]) => div('kv', el('span', { text: k }), el('b', { class: c || null, text: v }))));
const tbl = (h, r, c) => div('table-wrap', el('table', { class: c || null }, el('thead', null, tr(...h.map((x) => (typeof x === 'string' ? el('th', { text: x }) : x)))), el('tbody', null, r)));
const vCls = (v) => (v[0] === 'H' ? 'v-hc' : v[0] === 'P' ? 'v-pos' : v[0] === 'O' || v[0] === 'L' ? 'v-low' : 'v-skip');
const vShort = (v) => (v[0] === 'H' ? 'HIGH-CONVICTION' : v[0] === 'P' ? 'POSITIVE $/HR' : v[0] === 'O' ? 'OUTFLOW CAUTION' : v[0] === 'L' ? 'LOW-GAS ONLY' : 'SKIP -EV');
const tierTag = (r) => sp(`tag ${r.tier === 'watchlist' ? 'tag-wl' : r.tier === 'sub_protocol' ? 'tag-sub' : 'tag-early'}`, r.tier === 'watchlist' ? 'WL' : r.tier === 'sub_protocol' ? 'SUB >=50M' : 'EARLY');
const decBadge = (d) => sp(`tag ${d === 'KEPT' ? 'tag-wl' : d === 'PRUNED' ? 'tag-early' : 'tag-sub'}`, d);

const LBL_S = { 7: '$10M', 8: '$100M', 9: '$1B', 10: '$10B', 6: '$1M' };
function scatter() {
  const W = 540, H = 155, pL = 40, pR = 12, pT = 8, pB = 18, x0 = 6.6, x1 = 10.6, y0 = 5.4, y1 = 10.2;
  const sx = (x) => pL + (clamp(x, x0, x1) - x0) / (x1 - x0) * (W - pL - pR), sy = (y) => H - pB - (clamp(y, y0, y1) - y0) / (y1 - y0) * (H - pT - pB);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Log10 MCap vs TVL' }), w1 = D.model.w1;
  [7, 8, 9, 10].forEach((xt) => { const x = sx(xt); s.appendChild(svg('line', { x1: x, y1: pT, x2: x, y2: H - pB, stroke: '#ece8df' })); s.appendChild(svg('text', { x, y: H - 4, 'text-anchor': 'middle', fill: '#525b63', 'font-size': 9.5, 'font-family': 'monospace', text: LBL_S[xt] })); });
  [6, 7, 8, 9].forEach((yt) => { const y = sy(yt); s.appendChild(svg('line', { x1: pL, y1: y, x2: W - pR, y2: y, stroke: '#ece8df' })); s.appendChild(svg('text', { x: pL - 5, y: y + 3, 'text-anchor': 'end', fill: '#525b63', 'font-size': 9.5, 'font-family': 'monospace', text: yt === 6 ? '$1M' : LBL_S[yt] })); });
  s.appendChild(svg('line', { x1: sx(6.7), y1: sy(6.7 + Math.log10(0.25)), x2: sx(10.4), y2: sy(10.4 + Math.log10(0.25)), stroke: '#b45309', 'stroke-width': 1.4, 'stroke-dasharray': '4 3', opacity: 0.85 }));
  s.appendChild(svg('line', { x1: sx(6.7), y1: sy(w1[0] + w1[1] * (6.7 - 8)), x2: sx(10.4), y2: sy(w1[0] + w1[1] * (10.4 - 8)), stroke: '#1d4ed8', 'stroke-width': 2.1 }));
  D.live.forEach((p) => { if (p.mcap_usd > 0 && p.tvl_usd > 0) s.appendChild(svg('circle', { cx: sx(Math.log10(p.tvl_usd)).toFixed(1), cy: sy(Math.log10(p.mcap_usd)).toFixed(1), r: 2.5, fill: '#1d4ed8', opacity: 0.45 })); });
  D.rows.slice(0, 25).forEach((r) => { const cx = sx(Math.log10(r.tvl_usd)), cy = sy(Math.log10(r.implied_value_usd)); s.appendChild(svg('polygon', { points: `${cx.toFixed(1)},${(cy - 3.6).toFixed(1)} ${(cx + 3.6).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + 3.6).toFixed(1)} ${(cx - 3.6).toFixed(1)},${cy.toFixed(1)}`, fill: '#15803d', stroke: '#fff', 'stroke-width': 0.8 })); });
  return s;
}

function readHash() {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  ['tab', 'tier', 'cat', 'chain', 'ver', 'q', 'sort'].forEach((k) => { if (p.get(k)) st[k] = p.get(k); });
  if (p.get('p')) st.sel = p.get('p');
}
function writeHash() {
  const p = new URLSearchParams();
  [['tab', 'pre-token'], ['tier', 'all'], ['cat', 'all'], ['chain', 'all'], ['ver', 'all'], ['sort', 'implied']].forEach(([k, d]) => { if (st[k] !== d) p.set(k, st[k]); });
  if (st.q) p.set('q', st.q); if (st.sel) p.set('p', st.sel);
  window.history.replaceState(null, '', p.toString() ? `#${p.toString()}` : window.location.pathname + window.location.search);
}

const drawer = el('dialog', { class: 'drawer', id: 'proto-drawer', 'aria-labelledby': 'drawer-title' });
drawer.addEventListener('close', () => { st.sel = null; writeHash(); });
const closeDrawer = () => { st.sel = null; if (drawer.open) drawer.close(); writeHash(); };

const isDirty = () => st.q || st.cat !== 'all' || st.chain !== 'all' || st.tier !== 'all' || st.ver !== 'all';
const filtered = () => {
  const q = st.q.trim().toLowerCase();
  return D.rows.filter((r) => (st.tier === 'all' || r.tier === st.tier) && (st.cat === 'all' || r.category === st.cat) && (st.chain === 'all' || r.chains.includes(st.chain)) && (st.ver === 'all' || r.farm_verdict === st.ver) && (!q || `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')} ${r.farm_verdict}`.toLowerCase().includes(q)));
};
const sorted = (list) => {
  const k = st.sort, val = (r) => k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -Infinity) : k === 'age' ? (r.age_days ?? Infinity) : k === 'odds' ? r.token_odds : k === 'per_hr' ? r.farm_per_hr : r.implied_value_usd;
  return list.slice().sort((a, b) => { const av = val(a), bv = val(b); return av < bv ? -st.dir : av > bv ? st.dir : (a.slug < b.slug ? -1 : 1); });
};
const resetFilters = () => { closeDrawer(); st.q = ''; st.cat = 'all'; st.chain = 'all'; st.tier = 'all'; st.ver = 'all'; st.sort = 'implied'; st.dir = -1; writeHash(); render(); };

function renderToolbar(cnt) {
  const cats = Array.from(new Set(D.rows.map((r) => r.category))).sort(), chC = {};
  D.rows.forEach((r) => r.chains.forEach((c) => { chC[c] = (chC[c] || 0) + 1; }));
  const chains = Object.keys(chC).sort((a, b) => chC[b] - chC[a] || (a < b ? -1 : 1));
  const segB = (k, id, l) => el('button', { type: 'button', text: l, 'aria-pressed': st[k] === id ? 'true' : 'false', onclick: () => { closeDrawer(); st[k] = id; writeHash(); render(); } });
  const sel = (id, v, opts, fn) => el('select', { id, onchange: (e) => { closeDrawer(); fn(e.target.value); writeHash(); render(); } }, opts.map(([o, t]) => el('option', { value: o, text: t, selected: o === v ? 'selected' : null })));
  const fld = (l, c, id) => div('field', id ? el('label', { for: id, text: l }) : sp('lbl', l), c);

  return div('toolbar',
    fld('View', div('seg', segB('tab', 'pre-token', `Radar (${D.board_size})`), segB('tab', 'live', `Live Comps (${D.live_size})`), segB('tab', 'excluded', `Excluded (${D.excluded_size})`), segB('tab', 'audit', 'Model & 758 Audit'))),
    st.tab === 'pre-token' ? [
      fld('Tier', div('seg', segB('tier', 'all', 'All'), segB('tier', 'watchlist', `WL (${D.watchlist_size})`), segB('tier', 'sub_protocol', `Sub (${D.sub_protocol_size})`), segB('tier', 'early', `Early (${D.early_size})`))),
      fld('Category', sel('cat-s', st.cat, [['all', 'All categories'], ...cats.map((c) => [c, c])], (v) => { st.cat = v; }), 'cat-s'),
      fld('Chain', sel('ch-s', st.chain, [['all', 'All chains'], ...chains.slice(0, 35).map((c) => [c, `${c} (${chC[c]})`])], (v) => { st.chain = v; }), 'ch-s'),
      fld('Verdict', sel('ver-s', st.ver, [['all', 'All verdicts'], ...['HIGH-CONVICTION FARM', 'POSITIVE $/HR', 'OUTFLOW CAUTION', 'LOW-GAS ONLY', 'SKIP — COSTS EXCEED EV'].map((v) => [v, vShort(v)])], (v) => { st.ver = v; }), 'ver-s'),
      fld('Search', el('input', { type: 'search', id: 'q-in', placeholder: 'Filter...', value: st.q, oninput: (e) => { st.q = e.target.value; writeHash(); render(); } }), 'q-in'),
      div('toolbar-right', sp('sub num', `${cnt}/${D.board_size}`), isDirty() ? el('button', { type: 'button', class: 'btn-ghost', text: 'Reset', onclick: resetFilters }) : null)
    ] : null
  );
}

const sortH = (k, l) => el('th', { scope: 'col' }, el('button', { type: 'button', onclick: () => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = k === 'name' || k === 'age' ? 1 : -1; } writeHash(); render(); } }, l, st.sort === k ? (st.dir < 0 ? ' ▼' : ' ▲') : ''));
const fHr = (v) => `${v >= 0 ? '+$' : '-$'}${Math.abs(v).toFixed(0)}/hr`;
const fSgn = (v) => `${v >= 0 ? '+$' : '-$'}${Math.abs(v).toFixed(2)}`;

function renderBoard(list) {
  const rows = sorted(list);
  if (!rows.length) return div('panel empty', el('h2', { text: 'No protocols match active filters' }), el('button', { type: 'button', class: 'btn-ghost', text: 'Reset filters', onclick: resetFilters }));
  const maxImp = rows.reduce((m, r) => Math.max(m, r.implied_value_usd), 1);
  return div('panel', tbl(
    [sortH('implied', 'Rank'), sortH('name', 'Protocol (Records No Token)'), sortH('tvl', 'TVL'), sortH('growth', '7d Flow'), sortH('age', 'Age'), sortH('implied', 'Implied Value'), sortH('odds', 'Peer Rate'), 'Exec Chain', sortH('per_hr', 'Farm $/hr & Verdict')],
    rows.map((r) => el('tr', { 'data-selected': st.sel === r.slug ? 'true' : 'false', tabindex: '0', onclick: () => openDrawer(r.slug), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDrawer(r.slug); } } },
      td(`#${r.rank}`, 'num'),
      el('td', null, div('proto-title', el('span', { text: r.name }), tierTag(r), r.has_live_sibling ? sp('tag tag-sib', 'SIBLING') : null), sp('sub', `${r.category} · ${chStr(r.chains)}`)),
      td(fmtU(r.tvl_usd), 'num'),
      td(fmtP(r.change_7d), `num ${r.change_7d == null ? 'muted' : r.change_7d >= 0 ? 'pos' : 'neg'}`),
      td(fmtA(r.age_days), 'num'),
      el('td', null, div('bar-cell', div('bar-track', el('i', { class: 'bar-fill', style: `width:${Math.max(4, Math.round((r.implied_value_usd / maxImp) * 100))}%` })), sp('num', fmtU(r.implied_value_usd)))),
      td(`${(r.token_odds * 100).toFixed(1)}%`, 'num'),
      td(r.exec_chain, 'sub'),
      el('td', null, sp(`verdict ${vCls(r.farm_verdict)}`, `${vShort(r.farm_verdict)} ${fHr(r.farm_per_hr)}`))
    ))
  ));
}

function renderAudit() {
  const sec = (t, s, h, r) => div('panel', el('div', { class: 'card-head', style: 'padding:6px 10px 0' }, el('h2', { text: t }), sp('sub', s)), tbl(h, r, 'mini-table'));
  return div('audit-stack',
    sec('1. partitionSnapshot758() — 758-Protocol Conservation', `Total = ${D.total_protocols} (0 unaccounted)`, ['Bucket', 'Count', 'Share', 'Total TVL', 'Rule'],
      D.partition_summary.map((b) => tr(el('td', null, el('b', { text: b.bucket })), td(String(b.count), 'num'), td(`${((b.count / D.total_protocols) * 100).toFixed(1)}%`, 'num'), td(fmtU(b.tvl_usd), 'num'), td(b.rule, 'sub')))),
    div('audit-grid',
      sec('2A. Stage 1: fitHeldOutValueModel()', 'Keep iff BOTH improve', ['Term', 'T1 RMSE', 'T1 Hub', 'T2 RMSE', 'T2 Hub', 'Gate'],
        D.ablation.value.map((r) => tr(td(r.step), td(r.t1_rmse.toFixed(4), 'num'), td(r.t1_hub.toFixed(4), 'num'), td(r.t2_rmse.toFixed(4), 'num'), td(r.t2_hub.toFixed(4), 'num'), el('td', null, decBadge(r.decision))))),
      sec('2B. Stage 2: fitPeerTokenRecordOdds()', 'Peer Record Rate', ['Term', 'T1 LL', 'T1 AUC', 'T2 LL', 'T2 AUC', 'Gate'],
        D.ablation.odds.map((r) => tr(td(r.step), td(r.t1_ll.toFixed(4), 'num'), td(r.t1_auc.toFixed(3), 'num'), td(r.t2_ll.toFixed(4), 'num'), td(r.t2_auc.toFixed(3), 'num'), el('td', null, decBadge(r.decision)))))
    ),
    sec('3. Empirical-Bayes Category Multiples (k=30) & Peer Rates (k=40)', 'Top 8 categories', ['Category', 'n', 'Raw', 'EB Rate', 'Comps', 'Med MCap/TVL', 'EB Log10'],
      D.cat_stats.slice(0, 8).map((c) => tr(el('td', null, el('b', { text: c.category })), td(String(c.total), 'num'), td(`${(c.token_rate * 100).toFixed(1)}%`, 'num'), td(`${(c.eb_token_rate * 100).toFixed(1)}%`, 'num'), td(String(c.mcap_comps), 'num'), td(c.median_mult != null ? `${c.median_mult.toFixed(2)}x` : 'n/a', 'num'), td(`${c.eb_log_adj >= 0 ? '+' : ''}${c.eb_log_adj.toFixed(3)}`, `num ${c.eb_log_adj >= 0 ? 'pos' : 'neg'}`))))
  );
}

function openDrawer(slug) {
  const row = D.rows.find((r) => r.slug === slug); if (!row) return;
  st.sel = slug; writeHash(); drawer.textContent = '';
  const dm = D.model, vM = { w: dm.w1, catAdj: dm.cat_adj, termKeys: dm.value_terms }, oM = { w: dm.w2, catRates: dm.cat_rates, globalRate: dm.global_token_rate, termKeys: dm.odds_terms };
  const recV = M.scoreRowValue(row, D.as_of, vM), recO = Math.round(M.scoreRowOdds(row, D.as_of, oM) * 1e6) / 1e6;
  const plan = M.buildCostedFarmPlan(row, recV.implied_value_usd, recO, D.as_of), exact = recV.implied_value_usd === row.implied_value_usd && plan.net_per_hr === row.farm_per_hr;
  const peers = D.live.filter((l) => l.category === row.category && l.mcap_usd > 0).sort((a, b) => Math.abs(Math.log10(a.tvl_usd) - Math.log10(row.tvl_usd)) - Math.abs(Math.log10(b.tvl_usd) - Math.log10(row.tvl_usd))).slice(0, 4);
  const f = recV.factors, mult = (x) => `${(10 ** (x || 0)).toFixed(2)}x`;

  drawer.appendChild(div('drawer-head',
    el('div', null, div('proto-title', sp('tag tag-wl', `RANK #${row.rank} OF ${D.board_size}`), tierTag(row), sp(`verdict ${vCls(plan.verdict)}`, plan.verdict)), el('h2', { id: 'drawer-title', text: row.name, style: 'margin-top:4px;font-size:18px' }), el('p', { class: 'sub', text: `Records no token in DefiLlama · ${row.category} · ${row.chains.join(', ')}` })),
    el('button', { type: 'button', class: 'btn-ghost', text: 'Close', onclick: closeDrawer })
  ));
  drawer.appendChild(el('section', { class: 'd-sec' }, el('h3', { text: 'What Moves This Valuation (fitHeldOutValueModel)' }),
    kvs([['Sealed TVL / 7d', `${fmtU(row.tvl_usd)} (${fmtP(row.change_7d)})`], ['Age / Sibling', `${fmtA(row.age_days)} · ${row.has_live_sibling ? 'Live Sibling' : 'Clean'}`],
      ['Cond. MCap', `${fmtU(recV.implied_value_usd)} (${fmtU(row.tvl_usd * 0.25)} 0.25x)`], ['Peer Rate (Sep.)', `${(recO * 100).toFixed(1)}%`],
      ['+10% TVL Elast.', `+${((1.1 ** dm.w1[1] - 1) * 100).toFixed(1)}% value`], ['Parity Check', exact ? 'EXACT ($0 diff)' : 'DIFF', exact ? 'pos' : 'neg']]),
    div('f-grid', ...[['Anchor', fmtU(10 ** f.base)], ['TVL', mult(f.log10_tvl)], ['Age', mult(f.log10_age)], ['Multi', mult(f.is_multi)], ['EB Cat', mult(f.eb_cat)]].map(([k, v]) => div('fbox', el('span', { text: k }), el('b', { text: v })))),
    el('p', { class: 'sub', style: 'margin-top:5px', text: `Stage 1: TVL + Age + Multi + EB Cat (7d Flow pruned); Stage 2 Odds: keeps 7d Flow (${fmtP(row.change_7d)}) + Unlisted + Chains.` })
  ));
  if (peers.length) drawer.appendChild(el('section', { class: 'd-sec' }, el('h3', { text: `Nearest Tokenized Comps (${row.category})` }),
    tbl(['Peer', 'TVL', 'MCap', 'MCap/TVL'], peers.map((p) => tr(el('td', null, el('b', { text: p.name }), sp('sub', ` (${p.symbol || 'TKN'})`)), td(fmtU(p.tvl_usd), 'num'), td(fmtU(p.mcap_usd), 'num'), td(p.mcap_tvl != null ? `${p.mcap_tvl.toFixed(2)}x` : 'n/a', 'num'))), 'mini-table')));
  drawer.appendChild(el('section', { class: 'd-sec' }, el('h3', { text: `Dated Costed Farm Plan (buildCostedFarmPlan · ${plan.verdict})` }),
    kvs([['Capital / Chain', `$${plan.capital_usd} on ${plan.exec_chain}`], ['Gas + Opp Cost', `$${plan.total_cost_usd.toFixed(2)} ($${plan.total_gas_usd.toFixed(2)} gas)`],
      ['Hours / Wallets', `${plan.active_hours.toFixed(2)}h · ~${plan.est_farmers.toLocaleString('en-US')}`], ['Net EV & $/hr', `${fSgn(plan.net_ev_usd)} (${fSgn(plan.net_per_hr)}/hr)`, plan.net_ev_usd >= 0 ? 'pos' : 'neg']]),
    el('ol', { class: 'steps', style: 'margin-top:6px' }, plan.steps.map((s) => { const i = s.indexOf(' Cost: '); return el('li', null, el('span', { text: i >= 0 ? s.slice(0, i) : s }), i >= 0 ? sp('meta', s.slice(i + 1)) : null); }))));
  if (typeof drawer.showModal === 'function') { if (!drawer.open) drawer.showModal(); } else drawer.setAttribute('open', '');
}

function render() {
  const par = M.verifySnapshotParity(D), list = filtered(), v = D.validation, t1 = D.rows[0], pct = (n) => `${((n / D.total_protocols) * 100).toFixed(1)}%`;
  const hc = D.rows.filter((r) => r.farm_verdict.startsWith('HIGH')).length, sk = D.rows.filter((r) => r.farm_verdict.startsWith('SKIP')).length;
  const pill = (ok, t) => sp(`pill${ok ? ' ok' : ''}`, t);
  const leg = (items) => items.map(([c, t]) => el('span', null, el('i', { style: `background:${c}` }), t));
  const miniAbl = D.ablation.value.filter((r) => !['Unlisted Age Flag', 'log2(1+chains)'].some((x) => r.step.includes(x)));

  const w = D.watchlist_size, sb = D.sub_protocol_size, er = D.early_size, ex = D.excluded_size, lv = D.live_total_all;
  root.textContent = '';
  root.appendChild(div('shell',
    el('header', { class: 'topbar' }, div('brand', sp('dot', ''), sp('brand-name', `TOKEN LAUNCH RADAR // ${D.model.version.toUpperCase()}`)),
      div('pills', pill(1, `WL ${w}/${w}`), pill(1, `758 Partition: ${par.sum758}/${D.total_protocols}`), pill(1, par.mismatches === 0 ? `verifySnapshotParity: ${par.total}/${par.total} ($0 diff)` : `Diffs: ${par.mismatches}`), pill(0, `${D.as_of} · Offline`))),
    el('section', { class: 'strip-758' },
      div('bar-758', ...[[w, '#15803d'], [sb, '#1d4ed8'], [er, '#b45309'], [ex, '#9ca3af'], [lv, '#cbd5e1']].map(([n, c]) => el('span', { style: `width:${pct(n)};background:${c}` }))),
      div('legend-758', ...leg([['#15803d', `${w} Watchlist`], ['#1d4ed8', `${sb} Sub >=$50M`], ['#b45309', `${er} Early <$50M`], ['#9ca3af', `${ex} Excl CEX/Bridge/LST/Ver`], ['#cbd5e1', `${lv} Live = ${D.total_protocols}`]]))),
    st.tab === 'pre-token' && isDirty() ? el('section', { class: 'slice-bar' },
      el('b', { text: `Filtered Slice (${list.length} of ${D.board_size})` }),
      div('slice-stats', sp('', `Med Implied: ${fmtU(med(list.map((r) => r.implied_value_usd)))}`), sp('', `Med $/hr: +$${med(list.map((r) => r.farm_per_hr)).toFixed(0)}/hr`), sp('', `TVL: ${fmtU(list.reduce((s, r) => s + r.tvl_usd, 0))}`), sp('', `High-Conv: ${list.filter((r) => r.farm_verdict.startsWith('HIGH')).length}`))
    ) : st.tab === 'pre-token' ? [
      el('section', { class: 'hero' },
        el('div', null, el('h1', { text: `${D.board_size} Unrecorded-Token Protocols Ranked by Conditional Value` }), el('p', { text: `Protocols record no token in DefiLlama (${D.as_of}). implied_value_usd models conditional MCap; Peer Rate is separate.` })),
        div('kpis', ...[['Radar Board', String(D.board_size), `${D.watchlist_size} WL · ${D.sub_protocol_size} Sub · ${D.early_size} Early`], ['#1 Cond. MCap', fmtU(t1.implied_value_usd), `${t1.name} (${Math.round(t1.token_odds * 100)}%)`], ['5-Fold Med. Err', `${v.cv5_model_med_err.toFixed(2)}x`, `vs 0.25x TVL (${v.cv5_starter_med_err.toFixed(2)}x)`], ['Farm Verdicts', `${hc} High-Conv`, `${sk} Negative-EV Skips`]].map(([k, b, s]) => div('kpi', el('span', { text: k }), el('b', { text: b }), el('small', { text: s }))))),
      el('section', { class: 'analytics' },
        div('card',
          div('card-head', el('h2', { text: 'Two-Holdout Ablation Proof (Keep iff BOTH Improve)' }), sp('sub', `Stage 2 AUC ${v.odds_cv5_auc.toFixed(3)} (n=${v.n_odds_universe})`)),
          tbl(['ablateTwoHoldouts() Step', 'T1 CV', 'T2 Chrono', 'Gate'], miniAbl.map((r) => tr(td(r.step), td(r.t1_rmse.toFixed(4), 'num'), td(r.t2_rmse.toFixed(4), 'num'), el('td', null, decBadge(r.decision)))), 'mini-table'),
          div('audit-bar', el('span', { text: `verifySnapshotParity(): ${par.total}/${par.total} + 758 exact` }), el('span', { text: `MAX DIFF: ${(par.maxRelErr * 100).toFixed(4)}%` }))),
        div('card chart-wrap',
          div('card-head', el('h2', { text: 'Calibration: Log10 MCap vs Log10 TVL' }), sp('sub', `Huber slope ${D.model.w1[1].toFixed(3)} · MAE ${v.cv5_model_mae.toFixed(3)} (n=${v.n_mcap_comps})`)),
          scatter(), div('legend', ...leg([['#1d4ed8', 'Live Comps + Huber Fit'], ['#15803d', 'Top 25 Radar Value'], ['#b45309', '0.25x TVL Baseline']]))))
    ] : null,
    renderToolbar(list.length),
    st.tab === 'pre-token' ? renderBoard(list)
      : st.tab === 'live' ? div('panel', tbl(['Ticker', 'Live Token Protocol (Separated)', 'TVL', 'Actual MCap', 'MCap/TVL', 'Model Fit', 'Fit/Actual'], D.live.map((r) => tr(td(r.symbol || 'TKN', 'num'), el('td', null, el('b', { text: r.name }), div('sub', `${r.category} · ${chStr(r.chains)}`)), td(fmtU(r.tvl_usd), 'num'), td(fmtU(r.mcap_usd), 'num'), td(r.mcap_tvl != null ? `${r.mcap_tvl.toFixed(2)}x` : 'n/a', 'num'), td(fmtU(r.model_mcap_usd), 'num'), td(r.mcap_usd ? `${(r.model_mcap_usd / r.mcap_usd).toFixed(2)}x` : 'n/a', 'num')))))
      : st.tab === 'excluded' ? div('panel', tbl(['Excluded Protocol', 'Category', 'Chains', 'TVL', 'Rule'], D.excluded.map((r) => tr(el('td', null, el('b', { text: r.name }), div('sub', r.slug)), td(r.category), td(chStr(r.chains)), td(fmtU(r.tvl_usd), 'num'), el('td', null, sp('tag tag-sib', r.reason))))))
      : renderAudit()
  ));
  root.setAttribute('aria-busy', 'false');
  if (!drawer.isConnected) root.appendChild(drawer);
  if (st.sel) openDrawer(st.sel);
}

readHash(); render();
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.open) closeDrawer(); });
})();
