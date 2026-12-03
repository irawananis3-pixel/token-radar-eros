// TOKEN RADAR's dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, filters, sorting and a per-protocol detail drawer with the model's
// own breakdown and the protocol's farm plan. No network: every byte shown is in data.js.
//
// URL hash (for screenshots and sharing): #detail=<slug> opens a row's drawer on load;
// #cat=<category>, #chain=<name>, #watchlist=1, #tab=live apply a view on load.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var rows = DATA.rows;
  var live = DATA.live;

  var state = { q: '', category: '', chain: '', watch: false, tab: 'board', sort: 'implied_value_usd', dir: -1, selected: null };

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
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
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

  function render() {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.setAttribute('aria-selected', b.id === 'tab-' + state.tab ? 'true' : 'false');
    });
    if (state.tab === 'live') { renderLive(); return; }
    theadRow.innerHTML =
      '<th data-sort="rank" class="num">#</th><th data-sort="name">Protocol</th>' +
      '<th data-sort="category">Category</th><th>Chains</th>' +
      '<th data-sort="tvl_usd" class="num">TVL</th><th data-sort="change_7d" class="num">7d</th>' +
      '<th data-sort="age_days" class="num">Age</th><th data-sort="implied_value_usd" class="num">Implied value</th>';
    bindSort();
    var list = visibleRows();
    $('count').innerHTML = 'Showing <b>' + list.length + '</b> of ' + rows.length + ' pre-token rows' +
      (state.watch ? ' · watchlist only' : '') + ' · sorted by ' + esc(state.sort) + (state.dir < 0 ? ' ↓' : ' ↑');
    var html = '';
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8"><div class="empty">No protocol matches these filters.</div></td></tr>';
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
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ') || '—') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="tvl num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="chg num ' + chgCls + '">' + fmtPct(chg) + '</td>' +
        '<td class="age num">' + fmtAge(r.age_days) + '</td>' +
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
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</td>' +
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

  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.selected = slug;
    var multSrc = r.multiple_source === 'category'
      ? 'median of its category’s comps'
      : 'global median (fewer than 3 comps in its category)';
    var html =
      '<h2><span class="rnk">#' + r.rank + '</span> ' + esc(r.name) + '</h2>' +
      '<p class="meta">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'no chain listed') +
      (r.watchlist ? ' · <b style="color:var(--amber)">WATCHLIST</b>' : ' · early find') + '</p>' +
      '<div class="kv">' +
      '<div><dt>Implied value</dt><dd>' + fmtUsd(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + fmtUsd(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + fmtPct(r.change_7d) + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + fmtAge(r.age_days) + '<small>' + (r.listed_at ? 'tracked since ' + esc(r.listed_at) : 'listing date unknown — 365d assumed') + '</small></dd></div>' +
      '</div>' +
      '<h3>Why this number — the formula, step by step</h3>' +
      '<div class="formula">' +
      fmtUsd(r.tvl_usd) + ' <span class="op">TVL ×</span> ' + r.category_multiple + '× <span class="op">multiple (' + multSrc + ') ×</span><br>' +
      r.growth_multiplier + '× <span class="op">growth ×</span> ' +
      r.maturity_multiplier + '× <span class="op">maturity ×</span> ' +
      r.breadth_multiplier + '× <span class="op">breadth (' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ')</span><br>' +
      '<span class="op">=</span> <b>' + fmtUsd(r.implied_value_usd) + '</b>' +
      '</div>' +
      (r.note ? '<h3>Read this first</h3><p class="note">' + esc(r.note) + '</p>' : '') +
      '<h3>Farm plan — 6 steps</h3><ol class="farm">' +
      r.farm_steps.map(function (s) {
        var p = splitStep(s);
        return '<li>' + esc(p.text) +
          '<span class="ct">Cost: <b>' + esc(p.cost) + '</b> · Time: <b>' + esc(p.time) + '</b></span></li>';
      }).join('') +
      '</ol>' +
      '<p class="hint">Token status: no token recorded (no market cap, no CoinGecko id, no symbol in the snapshot). Not financial advice.</p>';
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
    if (params.q) { state.q = params.q; $('q').value = params.q; }
    render();
    if (params.detail) openDetail(params.detail);
  })();
})();
