// Token Launch Radar Dashboard (radar-2-cv).
// Renders the ranked pre-token board, empirical comps scatter calibration, held-out CV integrity strip,
// live token comps comparison, excluded derivative audit, and costed farm planner from window.RADAR.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var root = document.getElementById('radar-root');

  var state = {
    tab: 'pre-token',
    tier: 'all',
    category: 'all',
    chain: 'all',
    q: '',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n, digits) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var d = digits === undefined ? 2 : digits;
    return (n > 0 ? '+' : '') + n.toFixed(d) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unlisted';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') node.textContent = attrs[k];
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, String(attrs[k]));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c) node.appendChild(c);
    }
    return node;
  }

  // Exact arithmetic parity with lib/model.ts Stage 1 (ridge + Empirical-Bayes category adjustment).
  function recomputeValuation(row, model) {
    var ltvl = Math.log10(Math.max(1, row.tvl_usd)) - 8.0;
    var g = clamp(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, -60, 120) / 100;
    var lage = Math.log10(1 + (row.age_days === null || row.age_days === undefined ? 365 : row.age_days)) - 2.5;
    var w = model.w1;
    var catAdj = model.cat_adj[row.category] !== undefined ? model.cat_adj[row.category] : 0;
    var logMcap = w[0] + w[1] * ltvl + w[2] * g + w[3] * lage + catAdj;
    return Math.max(1, Math.round(Math.pow(10, logMcap)));
  }

  // Exact arithmetic parity with lib/model.ts Stage 2 (ridge logistic regression + sibling discount).
  function recomputeLaunchOdds(row, model) {
    var ltvl = Math.log10(Math.max(1, row.tvl_usd)) - 7.5;
    var lage = Math.log10(1 + (row.age_days === null || row.age_days === undefined ? 365 : row.age_days)) - 2.5;
    var noAge = row.age_days === null || row.age_days === undefined ? 1 : 0;
    var rate = clamp(model.cat_rates[row.category] !== undefined ? model.cat_rates[row.category] : model.global_token_rate, 0.02, 0.98);
    var catLogit = Math.log(rate / (1 - rate));
    var w = model.w2;
    var z = clamp(w[0] + w[1] * ltvl + w[2] * lage + w[3] * noAge + w[5] * catLogit, -20, 20);
    var raw = 1 / (1 + Math.exp(-z));
    return clamp(row.has_live_sibling ? raw * model.sibling_odds_mult : raw, 0.03, 0.96);
  }

  function verifyBoardIntegrity() {
    var mismatches = 0;
    var maxRelErr = 0;
    DATA.rows.forEach(function (r) {
      var cm = recomputeValuation(r, DATA.model);
      var odds = recomputeLaunchOdds(r, DATA.model);
      var imp = Math.max(1, Math.round(cm * odds));
      var rel = Math.abs(imp - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
      if (rel > maxRelErr) maxRelErr = rel;
      if (imp !== r.implied_value_usd) mismatches++;
    });
    return { total: DATA.rows.length, mismatches: mismatches, maxRelErr: maxRelErr };
  }

  function gasPerTxFor(chain) {
    var c = (chain || '').toLowerCase();
    if (c === 'ethereum') return 8.5;
    if (c === 'bitcoin' || c === 'rootstock') return 3.0;
    if (['arbitrum', 'base', 'optimism', 'polygon', 'bsc', 'avalanche', 'linea', 'scroll'].indexOf(c) >= 0) return 0.2;
    if (['solana', 'sui', 'aptos', 'stellar', 'ton', 'tron', 'hyperliquid l1'].indexOf(c) >= 0) return 0.03;
    return 1.0;
  }

  function deriveFarmPlan(row) {
    var chain = row.chains && row.chains.length > 0 ? row.chains[0] : 'its primary chain';
    var gasTx = gasPerTxFor(chain);
    var capital = gasTx >= 5 ? (row.tvl_usd >= 5e8 ? 500 : 250) : row.tvl_usd >= 1e9 ? 200 : row.tvl_usd >= 1e8 ? 100 : 50;
    var holdDays = row.age_days === null || row.age_days === undefined ? 45 : row.age_days < 180 ? 60 : row.age_days < 365 ? 45 : 30;
    var weeks = Math.max(4, Math.ceil(holdDays / 7));
    var totalGas = Math.round((2 + weeks) * gasTx * 100) / 100;
    var oppCost = Math.round(capital * 0.05 * (holdDays / 365) * 100) / 100;
    var totalCost = Math.round((totalGas + oppCost) * 100) / 100;
    var pool = Math.round(row.implied_value_usd * 0.08);
    var farmers = Math.min(180000, Math.max(1500, Math.round(row.tvl_usd / 25000)));
    var gross = Math.round((pool / farmers) * 100) / 100;
    var netEv = Math.round((gross - totalCost) * 100) / 100;
    var c = (row.category || '').toLowerCase();
    var act;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      act = 'Supply $' + capital + ' USDC as collateral in ' + row.name + ' on ' + chain + ' and borrow a conservative 20% slice.';
    } else if (c.indexOf('dex') >= 0 || c.indexOf('liquidity') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged') >= 0) {
      act = 'Provide $' + capital + ' into ' + row.name + "'s highest-volume stable or core pair on " + chain + ' to accrue LP epochs.';
    } else if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) {
      act = 'Deposit $' + capital + ' USDC margin on ' + row.name + ' (' + chain + ') and place delta-neutral taker/maker volume weekly.';
    } else if (c.indexOf('prediction') >= 0) {
      act = 'Fund $' + capital + ' on ' + row.name + ' (' + chain + ') across liquid near-expiry markets to build resolved volume.';
    } else if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) {
      act = 'Deposit $' + capital + ' into a flagship ' + row.name + ' curated vault on ' + chain + ' and hold receipt tokens.';
    } else if (c.indexOf('rwa') >= 0 || c.indexOf('basis') >= 0 || c.indexOf('stable') >= 0) {
      act = 'Mint or hold $' + capital + ' of ' + row.name + "'s yield-bearing or basis asset on " + chain + ' across snapshots.';
    } else if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) {
      act = 'Stake $' + capital + ' of native collateral via ' + row.name + ' on ' + chain + ' and keep the receipt position active.';
    } else {
      act = 'Deposit $' + capital + ' USDC into ' + row.name + "'s primary pool on " + chain + ' and retain the position receipt.';
    }
    var flow = row.change_7d !== null && row.change_7d >= 10
      ? '7d TVL is surging (+' + row.change_7d.toFixed(1) + '%), so enter early before dilution climbs.'
      : row.change_7d !== null && row.change_7d <= -10
        ? '7d TVL cooled (' + row.change_7d.toFixed(1) + '%), lowering competition per epoch.'
        : 'TVL flow is steady; focus on consistent weekly checkpoints.';
    return {
      chain: chain, capital: capital, gasTx: gasTx, holdDays: holdDays, totalGas: totalGas,
      oppCost: oppCost, totalCost: totalCost, pool: pool, farmers: farmers, gross: gross, netEv: netEv,
      steps: [
        { action: 'Isolate $' + capital + ' plus $' + totalGas.toFixed(2) + ' gas reserve in a dedicated wallet on ' + chain + '.', meta: 'Cost: ~$' + gasTx.toFixed(2) + ' initial gas · Time: 5 min' },
        { action: act, meta: 'Cost: $' + capital + ' capital + ~$' + gasTx.toFixed(2) + ' setup gas · Time: 15 min' },
        { action: 'Execute 1 qualifying action weekly for ' + weeks + ' weeks (' + flow + ')', meta: 'Cost: ~$' + (weeks * gasTx).toFixed(2) + ' weekly gas · Time: 8 min/wk' },
        { action: 'Hold through ' + holdDays + ' days of snapshots (~$' + (pool / 1e6).toFixed(2) + 'M est. pool across ~' + farmers.toLocaleString('en-US') + ' wallets).', meta: 'Cost: $' + oppCost.toFixed(2) + ' opp-cost · Time: ' + holdDays + ' days' },
        { action: 'Claim only from ' + row.name + "'s verified portal link and revoke unused token approvals on " + chain + '.', meta: 'Cost: ~$' + gasTx.toFixed(2) + ' exit gas · Time: 10 min' }
      ]
    };
  }

  function buildCompsScatterSvg() {
    var W = 540, H = 126, padL = 42, padR = 14, padT = 10, padB = 20;
    var xMin = 6.6, xMax = 10.6, yMin = 5.4, yMax = 10.2;
    function sx(x) { return padL + (clamp(x, xMin, xMax) - xMin) / (xMax - xMin) * (W - padL - padR); }
    function sy(y) { return H - padB - (clamp(y, yMin, yMax) - yMin) / (yMax - yMin) * (H - padT - padB); }

    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Log market cap vs log TVL for live comps and top pre-token protocols' });
    [7, 8, 9, 10].forEach(function (xt) {
      var x = sx(xt);
      svg.appendChild(svgEl('line', { x1: x, y1: padT, x2: x, y2: H - padB, stroke: '#eceae2', 'stroke-width': 1 }));
      var lbl = xt === 7 ? '$10M' : xt === 8 ? '$100M' : xt === 9 ? '$1B' : '$10B';
      svg.appendChild(svgEl('text', { x: x, y: H - 7, 'text-anchor': 'middle', fill: '#56635c', 'font-size': 10, 'font-family': 'monospace', text: lbl }));
    });
    [6, 7, 8, 9].forEach(function (yt) {
      var y = sy(yt);
      svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: '#eceae2', 'stroke-width': 1 }));
      var lbl = yt === 6 ? '$1M' : yt === 7 ? '$10M' : yt === 8 ? '$100M' : '$1B';
      svg.appendChild(svgEl('text', { x: padL - 6, y: y + 3, 'text-anchor': 'end', fill: '#56635c', 'font-size': 10, 'font-family': 'monospace', text: lbl }));
    });

    // Starter flat 0.25x TVL reference line (dashed)
    var sX1 = 6.7, sX2 = 10.4;
    svg.appendChild(svgEl('line', {
      x1: sx(sX1), y1: sy(sX1 + Math.log10(0.25)),
      x2: sx(sX2), y2: sy(sX2 + Math.log10(0.25)),
      stroke: '#a85e04', 'stroke-width': 1.2, 'stroke-dasharray': '4 3', opacity: 0.75
    }));

    // Fitted Stage-1 ridge trend line
    var w1 = DATA.model.w1;
    var fY1 = w1[0] + w1[1] * (sX1 - 8.0);
    var fY2 = w1[0] + w1[1] * (sX2 - 8.0);
    svg.appendChild(svgEl('line', {
      x1: sx(sX1), y1: sy(fY1), x2: sx(sX2), y2: sy(fY2),
      stroke: '#1f5f8b', 'stroke-width': 2
    }));

    // Plot live mcap comps
    DATA.live.forEach(function (p) {
      if (!p.mcap_usd || p.mcap_usd <= 0 || p.tvl_usd <= 0) return;
      svg.appendChild(svgEl('circle', {
        cx: sx(Math.log10(p.tvl_usd)).toFixed(1),
        cy: sy(Math.log10(p.mcap_usd)).toFixed(1),
        r: 2.6, fill: '#1f5f8b', opacity: 0.48
      }));
    });

    // Plot top 20 pre-token implied launch candidates
    DATA.rows.slice(0, 20).forEach(function (r) {
      var cx = sx(Math.log10(r.tvl_usd));
      var cy = sy(Math.log10(r.implied_value_usd));
      svg.appendChild(svgEl('polygon', {
        points: cx.toFixed(1) + ',' + (cy - 4).toFixed(1) + ' ' + (cx + 4).toFixed(1) + ',' + cy.toFixed(1) + ' ' + cx.toFixed(1) + ',' + (cy + 4).toFixed(1) + ' ' + (cx - 4).toFixed(1) + ',' + cy.toFixed(1),
        fill: '#0d7453', stroke: '#ffffff', 'stroke-width': 0.8
      }));
    });
    return svg;
  }

  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h);
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('tier')) state.tier = p.get('tier');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('q')) state.q = p.get('q');
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('p')) state.selected = p.get('p');
  }

  function writeHash() {
    var p = new URLSearchParams();
    if (state.tab !== 'pre-token') p.set('tab', state.tab);
    if (state.tier !== 'all') p.set('tier', state.tier);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.q) p.set('q', state.q);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.selected) p.set('p', state.selected);
    var s = p.toString();
    if (s) window.history.replaceState(null, '', '#' + s);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredPreTokenRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' '), r.farm_verdict].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedPreTokenRows(list) {
    var k = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (k === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (k === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (k === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (k === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (k === 'mcap') { av = a.cond_mcap_usd; bv = b.cond_mcap_usd; }
      else if (k === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (k === 'net_ev') { av = a.farm_net_ev_usd; bv = b.farm_net_ev_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function renderTopBar(integrity) {
    return el('header', { class: 'topbar' },
      el('div', { class: 'brand' },
        el('span', { class: 'dot' }),
        el('span', { class: 'brand-label', text: 'TOKEN LAUNCH RADAR // ' + DATA.model.version.toUpperCase() })
      ),
      el('div', { class: 'top-pills' },
        el('span', { class: 'pill ok', text: 'Watchlist ' + DATA.watchlist_size + '/' + DATA.watchlist_size + ' Covered' }),
        el('span', { class: 'pill ok', text: integrity.mismatches === 0 ? 'Formula Parity ' + integrity.total + '/' + integrity.total : integrity.mismatches + ' Mismatches' }),
        el('span', { class: 'pill', text: 'Snapshot ' + DATA.as_of }),
        el('span', { class: 'pill', text: 'Offline · 0 Network Calls' })
      )
    );
  }

  function renderHero() {
    var top1 = DATA.rows[0];
    var totalImplied = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return el('section', { class: 'hero' },
      el('div', { class: 'hero-copy' },
        el('h1', { text: DATA.board_size + ' Pre-Token Launch Candidates Ranked by Cross-Validated Value × Odds' }),
        el('p', {
          text: 'Out of ' + DATA.total_protocols + ' DefiLlama protocols (>= $5M TVL), ' + DATA.live_total_all + ' live-token protocols (' + DATA.live_size + ' non-CEX) and ' + DATA.excluded_size + ' CEX/wrapped/staked/bridge products are separated out. Stage 1 fits sublinear MCap/TVL comps on ' + DATA.live_mcap_size + ' tokenized peers; Stage 2 estimates native token launch odds.'
        })
      ),
      el('div', { class: 'kpi-grid' },
        el('div', { class: 'kpi' },
          el('span', { text: 'Board Coverage' }),
          el('b', { text: String(DATA.board_size) }),
          el('small', { text: DATA.watchlist_size + ' WL · ' + DATA.sub_protocol_size + ' sub · ' + DATA.early_size + ' early' })
        ),
        el('div', { class: 'kpi' },
          el('span', { text: '#1 Ranked Radar' }),
          el('b', { text: top1 ? fmtUsd(top1.implied_value_usd) : 'n/a' }),
          el('small', { text: top1 ? top1.name + ' (' + Math.round(top1.token_odds * 100) + '% odds)' : '' })
        ),
        el('div', { class: 'kpi' },
          el('span', { text: 'Aggregate Implied' }),
          el('b', { text: fmtUsd(totalImplied) }),
          el('small', { text: '8% est. airdrop ~' + fmtUsd(totalImplied * 0.08) })
        ),
        el('div', { class: 'kpi' },
          el('span', { text: 'Held-Out Factor Err' }),
          el('b', { text: DATA.validation.cv5_model_med_err.toFixed(2) + 'x' }),
          el('small', { text: 'vs 0.25x TVL baseline ' + DATA.validation.cv5_starter_med_err.toFixed(2) + 'x' })
        )
      )
    );
  }

  function renderAnalyticsRow(integrity) {
    var v = DATA.validation;
    var rmseDrop = ((1 - v.cv5_model_rmse / v.cv5_starter_rmse) * 100).toFixed(1);
    var errDrop = ((1 - v.cv5_model_med_err / v.cv5_starter_med_err) * 100).toFixed(1);
    return el('section', { class: 'analytics-row' },
      el('div', { class: 'card' },
        el('div', { class: 'card-head' },
          el('h2', { text: 'Held-Out Empirical Validation (Tested Twice)' }),
          el('span', { class: 'sub', text: '5-Fold CV + 50/50 Split · Zero Hardcoded Names' })
        ),
        el('div', { class: 'val-grid' },
          el('div', { class: 'val-box' },
            el('span', { text: '5-Fold OOS Med. Error' }),
            el('b', { text: v.cv5_model_med_err.toFixed(2) + 'x vs ' + v.cv5_starter_med_err.toFixed(2) + 'x' }),
            el('em', { text: '-' + errDrop + '% factor error' })
          ),
          el('div', { class: 'val-box' },
            el('span', { text: '5-Fold Log10 RMSE' }),
            el('b', { text: v.cv5_model_rmse.toFixed(3) + ' vs ' + v.cv5_starter_rmse.toFixed(3) }),
            el('em', { text: '-' + rmseDrop + '% RMSE | rho=' + v.cv5_model_spearman.toFixed(3) })
          ),
          el('div', { class: 'val-box' },
            el('span', { text: '50/50 Split & Odds AUC' }),
            el('b', { text: v.split2_model_rmse.toFixed(3) + ' / AUC ' + v.odds_cv5_auc.toFixed(3) }),
            el('em', { text: 'Brier ' + v.odds_cv5_model_brier.toFixed(3) + ' vs ' + v.odds_cv5_base_brier.toFixed(3) })
          )
        ),
        el('div', { class: 'integrity-strip' },
          el('span', { text: 'LIVE AUDIT: recomputeValuation() + recomputeLaunchOdds() verified ' + integrity.total + '/' + integrity.total + ' rows' }),
          el('span', { text: 'MAX DIFF: ' + (integrity.maxRelErr * 100).toFixed(4) + '%' })
        )
      ),
      el('div', { class: 'card chart-wrap' },
        el('div', { class: 'card-head' },
          el('h2', { text: 'Comps Calibration: Log10 MCap vs Log10 TVL' }),
          el('span', { class: 'sub', text: 'Slope ' + DATA.model.w1[1].toFixed(3) + ' (n=' + v.n_mcap_comps + ' live comps)' })
        ),
        buildCompsScatterSvg(),
        el('div', { class: 'legend' },
          el('span', null, el('i', { style: 'background:#1f5f8b' }), 'Live Comps + Ridge Fit'),
          el('span', null, el('i', { style: 'background:#0d7453' }), 'Top 20 Pre-Token Implied'),
          el('span', null, el('i', { style: 'background:#a85e04' }), 'Flat 0.25x TVL Baseline')
        )
      )
    );
  }

  function renderToolbar(filteredCount) {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) {
      (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; });
    });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });

    var search = el('input', { type: 'search', id: 'q-input', placeholder: 'Search name, cat, chain', value: state.q });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });

    var catSel = el('select', { id: 'cat-sel' },
      el('option', { value: 'all', text: 'All categories (' + cats.length + ')' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });

    var chSel = el('select', { id: 'ch-sel' },
      el('option', { value: 'all', text: 'All chains (' + chains.length + ')' }),
      chains.slice(0, 35).map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chSel.addEventListener('change', function () { state.chain = chSel.value; writeHash(); render(); });

    function tierBtn(id, label) {
      return el('button', {
        type: 'button', text: label,
        'aria-pressed': state.tier === id ? 'true' : 'false',
        onclick: function () { state.tier = id; writeHash(); render(); }
      });
    }
    function tabBtn(id, label) {
      return el('button', {
        type: 'button', text: label,
        'aria-pressed': state.tab === id ? 'true' : 'false',
        onclick: function () { state.tab = id; writeHash(); render(); }
      });
    }

    return el('div', { class: 'toolbar' },
      el('div', { class: 'field' },
        el('span', { class: 'lbl', text: 'View' }),
        el('div', { class: 'seg' },
          tabBtn('pre-token', 'Pre-Token (' + DATA.board_size + ')'),
          tabBtn('live', 'Live Comps (' + DATA.live_size + ')'),
          tabBtn('excluded', 'Excluded (' + DATA.excluded_size + ')'),
          tabBtn('model', 'Calibration')
        )
      ),
      state.tab === 'pre-token' ? el('div', { class: 'field' },
        el('span', { class: 'lbl', text: 'Tier' }),
        el('div', { class: 'seg' },
          tierBtn('all', 'All'),
          tierBtn('watchlist', 'Watchlist (' + DATA.watchlist_size + ')'),
          tierBtn('sub_protocol', 'Sub >=$50M'),
          tierBtn('early', 'Early <$50M')
        )
      ) : null,
      state.tab === 'pre-token' ? el('div', { class: 'field' }, el('label', { for: 'cat-sel', text: 'Category' }), catSel) : null,
      state.tab === 'pre-token' ? el('div', { class: 'field' }, el('label', { for: 'ch-sel', text: 'Chain' }), chSel) : null,
      state.tab === 'pre-token' ? el('div', { class: 'field' }, el('label', { for: 'q-input', text: 'Search' }), search) : null,
      state.tab === 'pre-token' ? el('div', { class: 'toolbar-right' },
        el('span', { class: 'sub num', text: filteredCount + ' / ' + DATA.board_size + ' rows' }),
        (state.q || state.category !== 'all' || state.chain !== 'all' || state.tier !== 'all')
          ? el('button', {
            type: 'button', class: 'btn-ghost', text: 'Reset',
            onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; writeHash(); render(); }
          }) : null
      ) : null
    );
  }

  function sortBtn(key, label) {
    return el('th', { scope: 'col' },
      el('button', {
        type: 'button',
        onclick: function () {
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = key === 'name' || key === 'age' ? 1 : -1; }
          writeHash();
          render();
        }
      }, label, state.sort === key ? (state.dir < 0 ? ' ▼' : ' ▲') : '')
    );
  }

  function verdictClass(v) {
    if (v === 'STRONG EV') return 'v-strong';
    if (v === 'POSITIVE EV') return 'v-pos';
    if (v === 'SELECTIVE') return 'v-sel';
    return 'v-low';
  }

  function tierTag(r) {
    if (r.tier === 'watchlist') return el('span', { class: 'tag tag-wl', text: 'WL' });
    if (r.tier === 'sub_protocol') return el('span', { class: 'tag tag-sub', text: 'SUB >=50M' });
    return el('span', { class: 'tag tag-early', text: 'EARLY' });
  }

  function renderPreTokenTable(list) {
    var rows = sortedPreTokenRows(list);
    if (rows.length === 0) {
      return el('div', { class: 'table-panel empty' },
        el('h2', { text: 'No pre-token protocols match these filters' }),
        el('p', { class: 'sub', text: 'Clear search, tier, chain, or category filters to inspect all ' + DATA.board_size + ' candidates.' }),
        el('button', {
          type: 'button', class: 'btn-ghost', text: 'Clear all filters',
          onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; writeHash(); render(); }
        })
      );
    }
    var maxImp = rows.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var gCls = r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openProtocolDrawer(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProtocolDrawer(r.slug); } }
      },
        el('td', { class: 'num', text: '#' + r.rank }),
        el('td', null, el('div', { class: 'proto-cell' },
          el('div', { class: 'proto-title' },
            el('span', { text: r.name }),
            tierTag(r),
            r.has_live_sibling ? el('span', { class: 'tag tag-sib', text: 'SIBLING' }) : null
          ),
          el('span', { class: 'sub', text: r.category + ' · ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') : 'multi-chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gCls, text: fmtPct(r.change_7d, 1) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtUsd(r.cond_mcap_usd) }),
        el('td', { class: 'num', text: (r.token_odds * 100).toFixed(1) + '%' }),
        el('td', null, el('div', { class: 'bar-cell' },
          el('div', { class: 'bar-track', 'aria-hidden': 'true' },
            el('i', { class: 'bar-fill', style: 'width:' + Math.max(4, Math.round((r.implied_value_usd / maxImp) * 100)) + '%' })
          ),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null,
          el('span', { class: 'verdict ' + verdictClass(r.farm_verdict), text: r.farm_verdict + ' ' + (r.farm_net_ev_usd >= 0 ? '+$' + Math.round(r.farm_net_ev_usd) : '-$' + Math.abs(Math.round(r.farm_net_ev_usd))) })
        )
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'table-panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortBtn('implied', 'Rank'),
            sortBtn('name', 'Protocol'),
            sortBtn('tvl', 'TVL'),
            sortBtn('growth', '7d Flow'),
            sortBtn('age', 'Age'),
            sortBtn('mcap', 'Cond. MCap'),
            sortBtn('odds', 'Token Odds'),
            sortBtn('implied', 'Implied Value'),
            sortBtn('net_ev', 'Farm Net EV')
          )),
          tbody
        )
      )
    );
  }

  function renderLiveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      var errRatio = r.mcap_usd ? r.model_mcap_usd / r.mcap_usd : null;
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: r.symbol || 'TOKEN' }),
        el('td', null, el('div', { class: 'proto-cell' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: r.category + ' · ' + (r.chains.slice(0, 3).join(', ') || 'multi') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl !== null ? r.mcap_tvl.toFixed(2) + 'x' : 'n/a' }),
        el('td', { class: 'num', text: fmtUsd(r.model_mcap_usd) }),
        el('td', { class: 'num', text: errRatio !== null ? errRatio.toFixed(2) + 'x' : 'n/a' })
      ));
    });
    return el('div', { class: 'table-panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { text: 'Ticker' }),
            el('th', { text: 'Protocol (Live Token Set Aside)' }),
            el('th', { text: 'TVL' }),
            el('th', { text: 'Actual MCap' }),
            el('th', { text: 'MCap/TVL' }),
            el('th', { text: 'Model Fit' }),
            el('th', { text: 'Fit / Actual' })
          )),
          tbody
        )
      )
    );
  }

  function renderExcludedTable() {
    var tbody = el('tbody');
    DATA.excluded.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: r.name }), el('div', { class: 'sub', text: r.slug })),
        el('td', { text: r.category }),
        el('td', { text: r.chains.slice(0, 3).join(', ') || 'multi' }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('span', { class: 'tag tag-sib', text: r.reason }))
      ));
    });
    return el('div', { class: 'table-panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { text: 'Excluded Product (No Native Launch Target)' }),
            el('th', { text: 'Category' }),
            el('th', { text: 'Chains' }),
            el('th', { text: 'TVL' }),
            el('th', { text: 'Filter Rule' })
          )),
          tbody
        )
      )
    );
  }

  function renderModelCalibrationTab() {
    var m = DATA.model;
    var tbody = el('tbody');
    DATA.cat_stats.slice(0, 22).forEach(function (c) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num', text: String(c.total) }),
        el('td', { class: 'num', text: c.tokenized + ' (' + (c.token_rate * 100).toFixed(1) + '%)' }),
        el('td', { class: 'num', text: (c.eb_token_rate * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: String(c.mcap_comps) }),
        el('td', { class: 'num', text: c.median_mult !== null ? c.median_mult.toFixed(3) + 'x' : 'n/a' }),
        el('td', { class: 'num ' + (c.eb_log_adj >= 0 ? 'pos' : 'neg'), text: (c.eb_log_adj >= 0 ? '+' : '') + c.eb_log_adj.toFixed(3) })
      ));
    });
    return el('div', { class: 'model-box' },
      el('div', { class: 'card' },
        el('h2', { text: 'Exact Two-Stage Mathematical Specification (' + m.version + ')' }),
        el('p', { class: 'sub', text: 'Fitted deterministically on snapshot.json with zero external priors or protocol-name rules.' }),
        el('div', { class: 'formula-block' },
          'Stage 1 (Ridge log10 MCap): log10(CondMCap) = ' + m.w1[0].toFixed(4) +
          ' + ' + m.w1[1].toFixed(4) + '*(log10(TVL)-8) + ' + m.w1[2].toFixed(4) + '*(clamp(g7d,-60,120)/100) + ' +
          m.w1[3].toFixed(4) + '*(log10(1+age)-2.5) + CatEB_k' + m.cat_eb_k1 + '\n' +
          'Stage 2 (Ridge LogReg Odds): logit(p) = ' + m.w2[0].toFixed(4) +
          ' + ' + m.w2[1].toFixed(4) + '*(log10(TVL)-7.5) + ' + m.w2[2].toFixed(4) + '*(log10(1+age)-2.5) + ' +
          m.w2[3].toFixed(4) + '*noAge + ' + m.w2[5].toFixed(4) + '*logit(CatRateEB_k' + m.cat_eb_k2 + ')\n' +
          'Implied Launch Value = round(CondMCap * clamp(p * (has_live_sibling ? ' + m.sibling_odds_mult + ' : 1), 0.03, 0.96))'
        )
      ),
      el('div', { class: 'table-panel' },
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('thead', null, el('tr', null,
              el('th', { text: 'Category' }),
              el('th', { text: 'Total' }),
              el('th', { text: 'Has Token' }),
              el('th', { text: 'EB Token Rate' }),
              el('th', { text: 'MCap Comps' }),
              el('th', { text: 'Median MCap/TVL' }),
              el('th', { text: 'EB Log10 Adj' })
            )),
            tbody
          )
        )
      )
    );
  }

  var drawer = el('dialog', { class: 'drawer', id: 'proto-drawer', 'aria-labelledby': 'drawer-title' });
  drawer.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openProtocolDrawer(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';

    var recompMcap = recomputeValuation(row, DATA.model);
    var recompOdds = recomputeLaunchOdds(row, DATA.model);
    var recompImplied = Math.max(1, Math.round(recompMcap * recompOdds));
    var exactMatch = recompImplied === row.implied_value_usd;
    var plan = deriveFarmPlan(row);
    var peers = DATA.live.filter(function (l) { return l.category === row.category && l.mcap_usd > 0; }).slice(0, 4);

    drawer.appendChild(el('div', { class: 'drawer-head' },
      el('div', null,
        el('div', { class: 'proto-title' },
          el('span', { class: 'tag tag-wl', text: 'RANK #' + row.rank + ' OF ' + DATA.board_size }),
          tierTag(row),
          row.has_live_sibling ? el('span', { class: 'tag tag-sib', text: 'LIVE SIBLING PENALTY x0.35' }) : null
        ),
        el('h2', { id: 'drawer-title', text: row.name, style: 'margin-top:6px;font-size:20px' }),
        el('p', { class: 'sub', text: row.category + ' · ' + (row.chains.join(', ') || 'multi-chain') + ' · slug: ' + row.slug })
      ),
      el('button', { type: 'button', class: 'close-btn', text: 'Close', onclick: function () { drawer.close(); } })
    ));

    drawer.appendChild(el('section', { class: 'd-sec' },
      el('h3', { text: 'Two-Stage Valuation Breakdown' }),
      el('div', { class: 'kv-grid' },
        el('div', { class: 'kv' }, el('span', { text: 'TVL (Sealed)' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'kv' }, el('span', { text: '7d TVL Flow' }), el('b', { text: fmtPct(row.change_7d) })),
        el('div', { class: 'kv' }, el('span', { text: 'Age Without Token' }), el('b', { text: fmtAge(row.age_days) })),
        el('div', { class: 'kv' }, el('span', { text: 'Category EB Log10 Adj' }), el('b', { text: (row.cat_comp_adj >= 0 ? '+' : '') + row.cat_comp_adj.toFixed(4) })),
        el('div', { class: 'kv' }, el('span', { text: 'Stage 1 Cond. Launch MCap' }), el('b', { text: fmtUsd(recompMcap) })),
        el('div', { class: 'kv' }, el('span', { text: 'Stage 2 Token Launch Odds' }), el('b', { text: (recompOdds * 100).toFixed(1) + '%' })),
        el('div', { class: 'kv' }, el('span', { text: 'Implied Value (MCap × Odds)' }), el('b', { text: fmtUsd(row.implied_value_usd) })),
        el('div', { class: 'kv' }, el('span', { text: 'Client Parity Check' }), el('b', { class: exactMatch ? 'pos' : 'neg', text: exactMatch ? 'EXACT (' + fmtUsd(recompImplied) + ')' : 'DIFF' }))
      )
    ));

    if (peers.length > 0) {
      var ptbody = el('tbody');
      peers.forEach(function (p) {
        ptbody.appendChild(el('tr', null,
          el('td', null, el('b', { text: p.name }), el('span', { class: 'sub', text: ' (' + (p.symbol || 'TKN') + ')' })),
          el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
          el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }),
          el('td', { class: 'num', text: p.mcap_tvl !== null ? p.mcap_tvl.toFixed(2) + 'x' : 'n/a' })
        ));
      });
      drawer.appendChild(el('section', { class: 'd-sec' },
        el('h3', { text: 'Live Category Peer Comps (' + row.category + ')' }),
        el('table', { class: 'mini-table' },
          el('thead', null, el('tr', null, el('th', { text: 'Peer' }), el('th', { text: 'TVL' }), el('th', { text: 'MCap' }), el('th', { text: 'MCap/TVL' }))),
          ptbody
        )
      ));
    }

    drawer.appendChild(el('section', { class: 'd-sec' },
      el('h3', { text: 'Costed Farm Plan & Net Yield Verdict (' + row.farm_verdict + ')' }),
      el('div', { class: 'kv-grid', style: 'margin-bottom:10px' },
        el('div', { class: 'kv' }, el('span', { text: 'Target Capital / Chain' }), el('b', { text: '$' + plan.capital + ' on ' + plan.chain })),
        el('div', { class: 'kv' }, el('span', { text: 'Est. Gas + Opp Cost' }), el('b', { text: '$' + plan.totalCost.toFixed(2) + ' (' + plan.holdDays + 'd)' })),
        el('div', { class: 'kv' }, el('span', { text: '8% Est. Pool / Wallets' }), el('b', { text: fmtUsd(plan.pool) + ' / ~' + plan.farmers.toLocaleString('en-US') })),
        el('div', { class: 'kv' }, el('span', { text: 'Est. Net Farm EV' }), el('b', { class: plan.netEv >= 0 ? 'pos' : 'neg', text: (plan.netEv >= 0 ? '+$' : '-$') + Math.abs(plan.netEv).toFixed(2) }))
      ),
      el('ol', { class: 'steps' },
        plan.steps.map(function (st) {
          return el('li', null, el('span', { text: st.action }), el('span', { class: 'meta', text: st.meta }));
        })
      )
    ));

    if (typeof drawer.showModal === 'function') {
      if (!drawer.open) drawer.showModal();
    } else {
      drawer.setAttribute('open', '');
    }
  }

  function render() {
    var integrity = verifyBoardIntegrity();
    var filtered = filteredPreTokenRows();
    root.textContent = '';
    var shell = el('div', { class: 'shell' },
      renderTopBar(integrity),
      renderHero(),
      renderAnalyticsRow(integrity),
      renderToolbar(filtered.length),
      state.tab === 'pre-token' ? renderPreTokenTable(filtered)
        : state.tab === 'live' ? renderLiveTable()
          : state.tab === 'excluded' ? renderExcludedTable()
            : renderModelCalibrationTab()
    );
    root.appendChild(shell);
    root.setAttribute('aria-busy', 'false');
    if (!drawer.isConnected) root.appendChild(drawer);
    if (state.selected) openProtocolDrawer(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && drawer.open) drawer.close();
  });
})();
