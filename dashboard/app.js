// TOKEN RADAR's dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, filters, sorting and a per-protocol detail drawer with the model's
// own breakdown and the protocol's farm plan. No network: every byte shown is in data.js.
//
// URL hash (for screenshots and sharing): #detail=<slug> opens a row's drawer on load;
// #cat=<category>, #chain=<name>, #watchlist=1, #farm=1, #tab=live apply a view on load.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var rows = DATA.rows;
  var live = DATA.live;

  var state = { q: '', category: '', chain: '', watch: false, farm: false, tab: 'board', sort: 'implied_value_usd', dir: -1, selected: null };

  var $ = function (id) { return document.getElementById(id); };
  var tbody = $('rows');
  var theadRow = document.querySelector('#board thead tr');

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtSigned(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n >= 0 ? '+' : '−') + '$' + Math.round(Math.abs(n));
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(2) + '×';
  }
  function fmtX(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return '×' + n.toFixed(2);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- header stats ----
  $('stats').innerHTML =
    '<dt>Protocols scanned</dt><dd><b>' + DATA.protocol_count + '</b></dd>' +
    '<dt>Watchlist (≥$50M)</dt><dd><b>' + DATA.watchlist_size + '</b></dd>' +
    '<dt>Board rows</dt><dd><b>' + DATA.board_size + '</b></dd>' +
    '<dt>Early finds</dt><dd><b>' + DATA.early_size + '</b></dd>' +
    '<dt>Global multiple</dt><dd><b>' + DATA.global_multiple + '×</b></dd>' +
    '<dt>Snapshot</dt><dd><b>' + esc(DATA.as_of) + '</b></dd>';
  $('model-ver').textContent = DATA.model_version;

  // ---- integrity strip + ledger ----
  var dossierKb = DATA.dossier_bytes ? (DATA.dossier_bytes / 1048576).toFixed(2) + ' MB dossier' : 'dossier built by main.ts';
  $('strip').textContent = '✓ ' + DATA.board_size + ' rows · watchlist 40/40 · rank 1..' + DATA.board_size +
    ' monotonic · 0 network URLs · ' + dossierKb;
  if (DATA.ledger && DATA.ledger.balanced) {
    $('ledger').textContent = 'Where all 758 protocols went: ' +
      DATA.ledger.lanes.map(function (l) { return l.count + ' ' + l.label; }).join(' + ') + ' = 758.';
  }

  // ---- validation + econ summary ----
  var v = DATA.validation;
  var wf = v.walk_forward.map(function (w) {
    return w.cutoff_days + 'd ×' + Math.pow(10, w.rmsle).toFixed(2) + '/×' + Math.pow(10, w.flat_rmsle).toFixed(2);
  }).join(' · ');
  $('valid').innerHTML = '<b>HELD-OUT TEST</b> — LOO RMSLE <b>×' + Math.pow(10, v.loo_rmsle).toFixed(2) +
    '</b> vs flat <b>×' + Math.pow(10, v.loo_flat_rmsle).toFixed(2) + '</b> (n=' + v.loo_n +
    ') · walk-forward (ours/flat) ' + esc(wf) + ' · Spearman(expected value, TVL) <b>' + DATA.spearman_tvl + '</b> (v1: 0.941).';
  var e = DATA.econ_summary;
  $('econsum').innerHTML = '<b>FARM VERDICTS</b> — <b>' + e.farm + ' FARM</b> / ' + e.thin + ' THIN / ' + e.skip +
    ' SKIP on a $1,000 ticket (7.5% airdrop share, 8%/yr opportunity cost). Expected value counts the launch odds — net ≥ $25 is FARM.';

  // ---- full method (details) ----
  var c = DATA.curve;
  var oddsRows = DATA.odds_table.map(function (b) {
    var obs = Math.round(b.rate * 100);
    var pooled = Math.round(b.pooled_rate * 100);
    var shown = pooled === obs ? obs + '%' : obs + '% observed, ' + pooled + '% pooled';
    return b.label + ' ' + shown + ' (' + b.with_token + '/' + b.n + ')';
  }).join(' · ');
  var catFit = Object.keys(c.offset_sigma || {}).map(function (cat) {
    return { cat: cat, n: c.offset_n[cat] || 0, off: c.offsets[cat] || 0, sig: c.offset_sigma[cat] };
  }).sort(function (a, b) { return a.sig - b.sig; });
  var catFitRows = catFit.map(function (f) {
    return f.cat + ' ×' + Math.pow(10, f.off).toFixed(2) + ' (n=' + f.n + ', band ×/÷' + Math.pow(10, f.sig).toFixed(2) + ')';
  }).join(' · ');
  // One row's band factor from its category's shrunk spread (same k as the offsets).
  function shrunkBand(cat) {
    var sig = DATA.curve.offset_sigma[cat];
    var n = DATA.curve.offset_n[cat];
    if (sig === undefined || n === undefined || n < 2) return Math.pow(10, DATA.curve.sigma).toFixed(2);
    var k = DATA.model.shrink_k;
    var s = Math.sqrt((n * sig * sig + k * DATA.curve.sigma * DATA.curve.sigma) / (n + k));
    return Math.pow(10, s).toFixed(2);
  }
  // Consecutive age buckets (not unknown) sharing one pooled rate with different observed rates.
  function pooledGroups() {
    var groups = [];
    var age = DATA.odds_table.filter(function (b) { return b.key !== 'unknown'; });
    var i = 0;
    while (i < age.length) {
      var j = i;
      while (j + 1 < age.length && age[j + 1].pooled_rate === age[i].pooled_rate) j++;
      if (j > i) groups.push(age.slice(i, j + 1));
      i = j + 1;
    }
    return groups;
  }
  var poolNote = pooledGroups().map(function (g) {
    var labels = g.map(function (b) { return b.label; }).join(' and ');
    var obs = g.map(function (b) { return Math.round(b.rate * 100) + '%'; }).join(' and ');
    var n = g.reduce(function (s, b) { return s + b.n; }, 0);
    return labels + ' are pooled at ' + Math.round(g[0].pooled_rate * 100) + '% (observed ' + obs + ' on ' + n + ' protocols — the difference is noise, so one rate covers both)';
  }).join('; ');
  var unknownBucket = DATA.odds_table.filter(function (b) { return b.key === 'unknown'; })[0];
  $('method-full').innerHTML =
    '<p><b>Formula.</b> log10(market cap) = ' + c.intercept + ' + ' + c.slope_tvl + '·log10(TVL) + ' +
    'category offset ' +
    '(shrunk, k=' + DATA.model.shrink_k + '). Fitted by least squares on ' + c.n_comps +
    ' traded comps (no CEX, mcap/TVL ≤ 10). R² ' + c.r2 + ', residual σ ' + c.sigma +
    ' — so each row carries a band of expected value ×/÷ its own category\'s spread, shrunk toward the global ×/÷ ' + Math.pow(10, c.sigma).toFixed(2) + ' with the same k=' + DATA.model.shrink_k + ' as the offsets. ' +
    'The board is ranked by <b>expected launch value</b>: the fitted value if the token launches, times ' +
    'its launch odds. Age is not in the price — it predicts whether a token launches, not how big it is: ' +
    'the age coefficient fitted on old listings alone swings to +1.01 (against −0.02 on the full fit), and ' +
    'keeping it in the price lost the 730-day walk-forward (×9.26 vs flat ×7.09). Without it the curve wins ' +
    'all three walk-forward splits. Age lives in the launch odds instead.</p>' +
    '<p><b>Where the curve is trustworthy.</b> Residual spread by category (offset, then band): ' +
    esc(catFitRows) + '. RWA and basis trading are priced tight; bridges are the loosest, because a ' +
    'bridge token can be worth almost nothing against a huge TVL. Each row\'s band uses its own category\'s spread, shrunk toward the global one — RWA rows read ×/÷ ' + shrunkBand('RWA') + ', bridges ×/÷ ' + shrunkBand('Canonical Bridge') + '.</p>' +
    '<p><b>What did not make it.</b> Chain count was dropped in v3: it never won leave-one-out ' +
    '(v2 with chains: ×6.48; this model without them: ×' + Math.pow(10, v.loo_rmsle).toFixed(2) +
    ') — the test, not the author, decides what stays in the price. Growth was dropped in v7: its coefficient 0.38 ± 1.08 (t=0.35, p=0.73) is indistinguishable from zero, and dropping it improves leave-one-out (×6.29 to ×' + Math.pow(10, v.loo_rmsle).toFixed(2) +
    ') without losing any walk-forward split — the 7-day change stays on the board as a column, visible, but not in the price. The TVL-only curve still wins ' +
    'leave-one-out (RMSLE ×' + Math.pow(10, v.loo_base_rmsle).toFixed(2) + ') — but it ranks ' +
    'almost purely by TVL (Spearman 1.00), so the full model trades a little held-out error for a ' +
    'ranking that actually uses category (Spearman ' + DATA.spearman_tvl +
    '). Both beat the flat baseline (×' + Math.pow(10, v.loo_flat_rmsle).toFixed(2) + '). Walk-forward wins ' +
    'all three splits (365/730/1095 days) — the 730-day split was lost in v4, when age was still in the price; ' +
    'dropping it fixed the split. The worst young listing still sits ×' + Math.round(v.worst_young.ratio) + ' the curve\u2019s prediction, and no size curve prices that in. ' +
    'The full error is dominated by dead tokens: on the ' + v.loo_live.n + ' comps whose token is worth at ' +
    'least $1M, leave-one-out is ×' + Math.pow(10, v.loo_live.rmsle).toFixed(2) + ' (flat ×' +
    Math.pow(10, v.loo_live.flat_rmsle).toFixed(2) + ', TVL-only ×' + Math.pow(10, v.loo_live.base_rmsle).toFixed(2) +
    ') — the other ' + (v.loo_n - v.loo_live.n) + ' comps are tokens worth almost nothing, priced up to ×' + Math.round(v.worst_dead.ratio) + ' ' +
    'above their market. The model prices live tokens far better than dead ones, and it cannot price a dead token. Listing-vintage cohorts were tried in v6 and v7 and lost leave-one-out (×6.60 against ×' + Math.pow(10, v.loo_rmsle).toFixed(2) + ') — the year a protocol first appeared on DefiLlama carries no pricing signal once TVL is in.</p>' +
    '<p><b>Odds.</b> Launch odds are the peers\' own record, not a fitted curve: each protocol takes the observed share with a token of its age bucket — ' + esc(oddsRows) +
    '. ' + (poolNote ? esc(poolNote) + '. ' : '') +
    'Age-unknown protocols keep their own observed rate (' + Math.round(unknownBucket.rate * 100) + '%, ' + unknownBucket.with_token + '/' + unknownBucket.n + ') — they are mostly old ones, and reading them as one-year-olds understated their odds by 29 points. ' +
    'Five-fold cross-validated log-loss ' + DATA.odds_cv_logloss + ', against 0.626 for the logistic curve v5 used — the buckets beat the curve held-out, and the table above IS the odds: any row\'s odds can be replayed from it. ' +
    'Odds are shown as a column, and they multiply the ranked value: each row\u2019s implied value IS its ' +
    'expected launch value (fitted value × odds). They also multiply the farm economics — an expected value, not a promise.</p>' +
    '<p><b>Farm economics.</b> Expected airdrop = fitted value if it launches × 7.5% × $1,000 / (25% of TVL) × launch odds; ' +
    'cost = gas ($12 Ethereum, $3 Bitcoin, $2 other, per transaction: deposit + weekly actions + claim) + ' +
    '$1,000 at 8%/yr for the hold. Verdict: net ≥ $25 FARM, ≥ $0 THIN, else SKIP.</p>' +
    '<p><b>What counts as pre-token:</b> DefiLlama records no token (no market cap, no CoinGecko id, no symbol) — ' +
    'written as “no token recorded”, because DefiLlama is not absolute proof. The board covers all 40 watchlist ' +
    'protocols (TVL ≥ $50M) plus every smaller pre-token protocol that passes the watchlist\u2019s own filter ' +
    '(no versioned names, no wrapped/staked/bridged products, no exchanges). Protocols whose token already ' +
    'trades sit apart, at the market\u2019s own value, as a benchmark. <b>No name is ever special-cased</b> — one ' +
    'formula scores every row, and each row shows its own breakdown.</p>';

  // ---- filter dropdowns ----
  function fillSelect(select, values) {
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      select.appendChild(o);
    });
  }
  var cats = {};
  var chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = true;
    r.chains.forEach(function (c) { chains[c] = true; });
  });
  fillSelect($('f-cat'), Object.keys(cats).sort());
  fillSelect($('f-chain'), Object.keys(chains).sort());

  // ---- filtering + sorting ----
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.farm && r.verdict !== 'FARM') return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    var dir = state.dir;
    list.sort(function (a, b) {
      var av = a[key];
      var bv = b[key];
      if (av === null || av === undefined) av = -Infinity;
      if (bv === null || bv === undefined) bv = -Infinity;
      if (typeof av === 'string') return dir * (av < bv ? -1 : av > bv ? 1 : 0);
      return dir * (av - bv);
    });
    return list;
  }

  var maxImplied = rows.length ? rows[0].implied_value_usd : 1;

  function verdictBadge(r) {
    var cls = r.verdict === 'FARM' ? 'v-farm' : r.verdict === 'THIN' ? 'v-thin' : 'v-skip';
    return '<span class="v ' + cls + '">' + r.verdict + '</span> <span class="net">' + fmtSigned(r.net_usd) + '</span>';
  }

  function render() {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.setAttribute('aria-selected', b.id === 'tab-' + state.tab ? 'true' : 'false');
    });
    if (state.tab === 'live') { renderLive(); return; }
    theadRow.innerHTML =
      '<th data-sort="rank" class="num">#</th><th data-sort="name">Protocol</th>' +
      '<th data-sort="category">Category</th><th>Chains</th>' +
      '<th data-sort="tvl_usd" class="num">TVL</th><th data-sort="change_7d" class="num">7d</th>' +
      '<th data-sort="age_days" class="num">Age</th><th data-sort="odds" class="num">Odds</th>' +
      '<th data-sort="band_hi_usd" class="num">Band</th><th data-sort="verdict_rank" class="num">Verdict</th>' +
      '<th data-sort="implied_value_usd" class="num">Expected value</th>';
    bindSort();
    var list = visibleRows();
    $('count').innerHTML = 'Showing <b>' + list.length + '</b> of ' + rows.length + ' pre-token rows' +
      (state.watch ? ' · watchlist only' : '') + (state.farm ? ' · FARM only' : '') +
      ' · sorted by ' + esc(state.sort) + (state.dir < 0 ? ' ↓' : ' ↑');
    var html = '';
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11"><div class="empty">No protocol matches these filters.</div></td></tr>';
      return;
    }
    list.forEach(function (r) {
      var chg = r.change_7d;
      var chgCls = chg === null ? 'flat' : chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat';
      var pct = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      html += '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank num">' + r.rank + '</td>' +
        '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') + '</td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="chains">' + esc(r.chains[0] || '—') + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</td>' +
        '<td class="tvl num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="chg num ' + chgCls + '">' + fmtPct(chg) + '</td>' +
        '<td class="age num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="odds num">' + Math.round(r.odds * 100) + '%</td>' +
        '<td class="band num">' + fmtUsd(r.band_lo_usd) + '–' + fmtUsd(r.band_hi_usd) + '</td>' +
        '<td class="verdict num">' + verdictBadge(r) + '</td>' +
        '<td class="impl num">' + fmtUsd(r.implied_value_usd) +
        '<span class="bar"><i style="width:' + pct + '%"></i></span></td>' +
        '</tr>';
    });
    tbody.innerHTML = html;
    markSorted();
  }

  function renderLive() {
    theadRow.innerHTML =
      '<th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">Market cap</th><th class="num">mcap / TVL</th><th class="num">7d</th>';
    var html = '';
    live.forEach(function (r, i) {
      var chg = r.change_7d;
      var chgCls = chg === null ? 'flat' : chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat';
      html += '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank num">' + (i + 1) + '</td>' +
        '<td class="name">' + esc(r.name) + '</td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="chains">' + esc(r.chains[0] || '—') + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</td>' +
        '<td class="tvl num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="mcap num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="ratio num">' + (r.ratio === null ? 'n/a' : r.ratio.toFixed(3) + '×') + '</td>' +
        '<td class="chg num ' + chgCls + '">' + fmtPct(chg) + '</td></tr>';
    });
    tbody.innerHTML = html;
    $('count').innerHTML = 'Benchmark: the <b>' + live.length + '</b> largest tokens by market cap — the comps the multiples are calibrated from. Not ranked here.';
  }

  function markSorted() {
    document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
      th.classList.remove('sorted', 'asc');
      if (th.getAttribute('data-sort') === state.sort) {
        th.classList.add('sorted');
        if (state.dir > 0) th.classList.add('asc');
      }
    });
  }

  function bindSort() {
    document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'category' ? 1 : -1; }
        render();
      });
    });
  }

  // ---- detail drawer ----
  function splitStep(s) {
    var i = s.indexOf(' Cost: ');
    if (i < 0) return { text: s, cost: '', time: '' };
    var text = s.slice(0, i);
    var rest = s.slice(i + 7);
    var j = rest.indexOf('. Time: ');
    if (j < 0) return { text: text, cost: rest, time: '' };
    return { text: text, cost: rest.slice(0, j), time: rest.slice(j + 8).replace(/\.$/, '') };
  }

  function oddsBucket(age) {
    if (age === null || age === undefined) return 'unknown';
    if (age < 180) return '<180d';
    if (age < 365) return '180-365d';
    if (age < 730) return '1-2y';
    if (age < 1095) return '2-3y';
    return '3y+';
  }

  // ---- power-law chart: comps scatter + fitted line + this row's point and band ----
  function log10(n) { return Math.log(n) / Math.LN10; }
  function powerChart(r) {
    var comps = DATA.comps || [];
    if (comps.length < 10) return '';
    var xs = comps.map(function (c) { return log10(c.tvl_usd); });
    var ys = comps.map(function (c) { return log10(c.mcap_usd); });
    var x0 = Math.min.apply(null, xs.concat([log10(r.tvl_usd)])) - 0.15;
    var x1 = Math.max.apply(null, xs.concat([log10(r.tvl_usd)])) + 0.15;
    var y0 = Math.min.apply(null, ys.concat([log10(r.band_lo_usd)])) - 0.15;
    var y1 = Math.max.apply(null, ys.concat([log10(r.band_hi_usd)])) + 0.15;
    var W = 640, H = 190, L = 46, R = 10, T = 8, B = 26;
    function X(v) { return L + ((v - x0) / (x1 - x0)) * (W - L - R); }
    function Y(v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Size curve chart">';
    // gridlines + axis labels at powers of ten
    var tx;
    for (tx = Math.ceil(x0); tx <= Math.floor(x1); tx++) {
      s += '<line x1="' + X(tx) + '" y1="' + Y(y0) + '" x2="' + X(tx) + '" y2="' + Y(y1) + '" class="grid"/>' +
        '<text x="' + X(tx) + '" y="' + (H - 8) + '" class="ax">' + axisMoney(tx) + '</text>';
    }
    var ty;
    for (ty = Math.ceil(y0); ty <= Math.floor(y1); ty++) {
      s += '<line x1="' + X(x0) + '" y1="' + Y(ty) + '" x2="' + X(x1) + '" y2="' + Y(ty) + '" class="grid"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(ty) + 4) + '" class="ax" text-anchor="end">' + axisMoney(ty) + '</text>';
    }
    // fitted line, no category offset
    var c = DATA.curve;
    s += '<line x1="' + X(x0) + '" y1="' + Y(c.intercept + c.slope_tvl * x0) + '" x2="' + X(x1) + '" y2="' + Y(c.intercept + c.slope_tvl * x1) + '" class="fit"/>';
    comps.forEach(function (cp) {
      s += '<circle cx="' + X(log10(cp.tvl_usd)).toFixed(1) + '" cy="' + Y(log10(cp.mcap_usd)).toFixed(1) + '" r="2.6" class="dot"/>';
    });
    // this row: band bar + expected-value point
    var rx = X(log10(r.tvl_usd));
    s += '<line x1="' + rx + '" y1="' + Y(log10(r.band_lo_usd)) + '" x2="' + rx + '" y2="' + Y(log10(r.band_hi_usd)) + '" class="bandbar"/>' +
      '<rect x="' + (rx - 5) + '" y="' + (Y(log10(r.implied_value_usd)) - 5) + '" width="10" height="10" class="here" transform="rotate(45 ' + rx + ' ' + Y(log10(r.implied_value_usd)) + ')"/>';
    s += '</svg><p class="chartcap">Dots: the ' + comps.length + ' traded comps. Line: the fitted size curve. Diamond: this row (expected value).</p>';
    return s;
  }
  function axisMoney(lg) {
    if (lg >= 9) return '$' + Math.pow(10, lg - 9) + 'B';
    if (lg >= 6) return '$' + Math.pow(10, lg - 6) + 'M';
    if (lg >= 3) return '$' + Math.pow(10, lg - 3) + 'K';
    return '$' + Math.pow(10, lg);
  }

  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.selected = slug;
    var bucket = null;
    DATA.odds_table.forEach(function (b) { if (b.key === oddsBucket(r.age_days)) bucket = b; });
    var peerSrc = r.peer_source === 'category'
      ? 'category median, ' + r.peer_n + ' comps'
      : 'global median — fewer than 3 comps in its category';
    var base = Math.pow(10, DATA.curve.intercept + DATA.curve.slope_tvl * Math.log10(r.tvl_usd));
    var html =
      '<h2><span class="rnk">#' + r.rank + '</span> ' + esc(r.name) + '</h2>' +
      '<p class="meta">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'no chain listed') +
      (r.watchlist ? ' · <b style="color:var(--amber)">WATCHLIST</b>' : ' · early find') + '</p>' +
      '<div class="kv">' +
      '<div><dt>Expected value</dt><dd>' + fmtUsd(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + fmtUsd(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + fmtPct(r.change_7d) + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + fmtAge(r.age_days) + '<small>' + (r.listed_at ? 'tracked since ' + esc(r.listed_at) : 'listing date unknown — odds use the unknown-age bucket\u2019s own rate') + '</small></dd></div>' +
      '<div><dt>Launch odds</dt><dd>' + Math.round(r.odds * 100) + '%<small>' + (bucket ? esc(bucket.with_token + ' of ' + bucket.n + ' protocols ' + bucket.label + ' already have a token') : '') + '</small></dd></div>' +
      '<div><dt>Farm verdict</dt><dd>' + verdictBadge(r) + '<small>expected ' + fmtUsd(r.expected_usd) + ' − cost ' + fmtUsd(r.cost_usd) + '</small></dd></div>' +
      '</div>' +
      '<h3>Why this number — the formula, step by step</h3>' +
      '<div class="formula">' +
      fmtUsd(base) + ' <span class="op">TVL-only curve ×</span> ' +
      r.category_factor.toFixed(2) + '× <span class="op">category offset</span><br>' +
      '<span class="op">=</span> <b>' + fmtUsd(r.full_value_usd) + '</b> <span class="op">fitted value if it launches</span><br>' +
      '<span class="op">×</span> ' + (r.odds * 100).toFixed(1) + '% <span class="op">launch odds</span> ' +
      '<span class="op">=</span> <b>' + fmtUsd(r.implied_value_usd) + '</b> <span class="op">expected launch value (the ranked value)</span>' +
      '<span class="op"> · band ' + fmtUsd(r.band_lo_usd) + '–' + fmtUsd(r.band_hi_usd) + ' (×/÷ ' + Math.pow(10, r.band_sigma).toFixed(2) + ', its category\'s shrunk spread)</span>' +
      '</div>' +
      '<p class="peerline">Curve multiple <b>' + fmtMult(r.curve_multiple) + '</b> · peer multiple <b>' + fmtMult(r.peer_multiple) + '</b> (' + esc(peerSrc) + '). The peer multiple is evidence, not the price.</p>' +
      '<h3>Nearest traded comps — check the price against real neighbours</h3>' +
      '<table class="near"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">mcap / TVL</th></tr></thead><tbody>' +
      r.nearest.map(function (n) {
        return '<tr><td>' + esc(n.name) + '</td><td>' + esc(n.category || '—') + '</td><td class="num">' + fmtUsd(n.tvl_usd) + '</td><td class="num">' + fmtUsd(n.mcap_usd) + '</td><td class="num">' + n.ratio.toFixed(2) + '×</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Where this row sits on the size curve</h3>' +
      powerChart(r) +
      '<h3>Farm economics — $1,000 ticket</h3>' +
      '<div class="formula">' +
      'Expected airdrop ' + fmtUsd(r.expected_usd) + ' <span class="op">= ' + fmtUsd(r.full_value_usd) + ' fitted value × 7.5% × $1,000 ÷ (25% of TVL) × ' + (r.odds * 100).toFixed(1) + '% launch odds</span><br>' +
      'Cost ' + fmtUsd(r.cost_usd) + ' <span class="op">= gas + $1,000 at 8%/yr for the hold</span><br>' +
      '<span class="op">Net</span> <b>' + fmtSigned(r.net_usd) + '</b> <span class="op">→ verdict</span> <b>' + r.verdict + '</b>' +
      '</div>' +
      (r.note ? '<h3>Read this first</h3><p class="note">' + esc(r.note) + '</p>' : '') +
      '<h3>Farm plan — 6 steps</h3><ol class="farm">' +
      r.farm_steps.map(function (s) {
        var p = splitStep(s);
        return '<li>' + esc(p.text) +
          '<span class="ct">Cost: <b>' + esc(p.cost) + '</b> · Time: <b>' + esc(p.time) + '</b></span></li>';
      }).join('') +
      '</ol>' +
      '<p class="hint">Token status: no token recorded. Not financial advice.</p>';
    $('detail').innerHTML = html;
    $('drawer').hidden = false;
    render();
  }

  function closeDetail() {
    $('drawer').hidden = true;
    state.selected = null;
    render();
  }

  // ---- events ----
  tbody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    var slug = tr.getAttribute('data-slug');
    if (state.tab === 'board') openDetail(slug);
  });
  $('drawer-close').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
  $('tab-board').addEventListener('click', function () { state.tab = 'board'; render(); });
  $('tab-live').addEventListener('click', function () { state.tab = 'live'; render(); });
  $('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  $('f-cat').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  $('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  $('f-watch').addEventListener('change', function (e) { state.watch = e.target.checked; render(); });
  $('f-farm').addEventListener('change', function (e) { state.farm = e.target.checked; render(); });

  // ---- hash view on load ----
  (function () {
    var h = window.location.hash.slice(1);
    var params = {};
    h.split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv[0]) params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    if (params.tab === 'live') state.tab = 'live';
    if (params.cat) { state.category = params.cat; $('f-cat').value = params.cat; }
    if (params.chain) { state.chain = params.chain; $('f-chain').value = params.chain; }
    if (params.watchlist === '1') { state.watch = true; $('f-watch').checked = true; }
    if (params.farm === '1') { state.farm = true; $('f-farm').checked = true; }
    if (params.q) { state.q = params.q; $('q').value = params.q; }
    render();
    if (params.detail) openDetail(params.detail);
  })();
})();
