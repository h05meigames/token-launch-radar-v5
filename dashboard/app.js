// Token Launch Radar v5 — the dashboard. Static, no network: it reads the
// sealed snapshot's board from ../data.js (window.RADAR) and renders it.
//
// Views: the board (default), a detail view per protocol (#/p/<slug>), and
// shot modes for screenshots: ?shot=detail opens the top protocol's detail,
// ?shot=filtered filters to the largest category on the board.

(function () {
  'use strict';
  var D = window.RADAR;
  if (!D || !Array.isArray(D.rows)) {
    document.body.innerHTML = '<p class="empty">No radar data loaded.</p>';
    return;
  }

  var rows = D.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var watchSet = {};
  rows.forEach(function (r) { if (r.watchlist) watchSet[r.slug] = true; });

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    var abs = Math.abs(n);
    var sign = n < 0 ? '−' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(abs >= 1e10 ? 0 : 2) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(abs >= 1e8 ? 0 : 1) + 'M';
    if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    return sign + '$' + Math.round(abs);
  }
  function pct(n) {
    if (n == null || !isFinite(n)) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function mult(n) { return '×' + n.toFixed(2); }
  function fmtDate(s) { return s || '—'; }

  // ---- header stats -------------------------------------------------------
  var top = rows[0];
  $('stats').innerHTML =
    '<div class="stat"><b>' + rows.length + '</b><span>protocols ranked</span></div>' +
    '<div class="stat"><b>' + D.watchlist_size + '</b><span>on the watchlist</span></div>' +
    '<div class="stat"><b>' + money(top ? top.implied_value_usd : 0) + '</b><span>top implied value</span></div>' +
    '<div class="stat"><b>' + esc(D.model_version) + '</b><span>model · snapshot ' + esc(D.as_of) + '</span></div>';
  $('asof').textContent = D.as_of + ' (' + esc(D.source) + ')';

  // ---- filter controls ----------------------------------------------------
  var cats = [];
  var chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort();
  chains.sort();
  cats.forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o);
  });
  chains.forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o);
  });

  var state = { q: '', cat: '', chain: '', sort: 'implied', watch: false };

  function windowOrder(w) {
    return { 'Next 3 months': 0, '3–6 months': 1, '6–12 months': 2, '12+ months': 3 }[w] ?? 4;
  }
  function visibleRows() {
    var out = rows.filter(function (r) {
      if (state.watch && !watchSet[r.slug]) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if ((r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
    var s = state.sort;
    out.sort(function (a, b) {
      if (s === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (s === 'change') return (b.change_7d ?? -Infinity) - (a.change_7d ?? -Infinity);
      if (s === 'age') return (b.age_days ?? -1) - (a.age_days ?? -1);
      if (s === 'window') return windowOrder(a.launch_window) - windowOrder(b.launch_window) || a.rank - b.rank;
      return a.rank - b.rank;
    });
    return out;
  }

  function renderBoard() {
    var list = visibleRows();
    var html = list.map(function (r) {
      var chg = r.change_7d == null ? '<span class="num">—</span>'
        : '<span class="' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</span>';
      var soon = r.launch_window === 'Next 3 months' ? ' soon' : '';
      return '<tr class="' + (r.rank <= 3 ? 'top3' : '') + '">' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td class="name"><a href="#/p/' + esc(r.slug) + '">' + esc(r.name) + '</a>' +
        (watchSet[r.slug] ? '<span class="watch" title="On the watchlist">WATCH</span>' : '') + '</td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="chains">' + esc((r.chains || []).slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num tvl">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + chg + '</td>' +
        '<td class="num implied">' + money(r.implied_value_usd) + '</td>' +
        '<td class="win' + soon + '">' + esc(r.launch_window) + '</td>' +
        '<td><button class="btn" data-farm="' + esc(r.slug) + '">Farm plan</button></td>' +
        '</tr>';
    }).join('');
    $('rows').innerHTML = html || '<tr><td colspan="9" class="empty">No protocols match these filters.</td></tr>';
    $('count').textContent = list.length + ' of ' + rows.length + ' shown';
    $('board-note').textContent = 'Implied value is this entry\u2019s own claim, priced from live-token peers in the same category. “Records no token” is what the snapshot says.';
  }

  function factorCard(label, value, widthPct, sub) {
    return '<div class="factor"><div class="lbl">' + label + '</div>' +
      '<div class="val">' + value + '</div>' +
      '<div class="bar"><i style="width:' + Math.max(4, Math.min(100, Math.round(widthPct))) + '%"></i></div>' +
      '<div class="sub">' + sub + '</div></div>';
  }

  function renderDetail(slug) {
    var r = bySlug[slug];
    var box = $('detail');
    if (!r) { box.hidden = true; box.innerHTML = ''; return; }
    var catMult = r.category_multiple;
    var steps = (r.farm_steps || []).map(function (s) {
      var m = s.match(/^(.*?) Cost: (.*?) Time: (.*?)\.?$/);
      if (m) return '<li>' + esc(m[1]) + ' <span class="cost">Cost: ' + esc(m[2]) + '. Time: ' + esc(m[3]) + '.</span></li>';
      return '<li>' + esc(s) + '</li>';
    }).join('');
    var clampNote = r.multiple_clamped
      ? ' Held to the 2%–200% of TVL sanity band against its comparables.'
      : '';
    box.innerHTML =
      '<button class="btn close" id="close-detail">Close ×</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + '</h2>' +
      '<p class="meta">' + esc(r.category || 'Uncategorized') + ' · ' + esc((r.chains || []).join(', ') || '—') +
      ' · TVL ' + money(r.tvl_usd) + ' · 7d ' + pct(r.change_7d) +
      ' · tracked since ' + fmtDate(r.listed_at) + ' (' + (r.age_days == null ? 'age unknown' : r.age_days + ' days') + ')' +
      (watchSet[r.slug] ? ' · <span class="watch">ON THE WATCHLIST</span>' : '') + '</p>' +
      '<div class="factors">' +
      factorCard('Category multiple', mult(catMult), (catMult / 1.5) * 100, r.category_comps + ' trading peer' + (r.category_comps === 1 ? '' : 's') + ' in ' + esc(r.category || 'this category') + (r.category_comps < 3 ? ' — global median used' : '')) +
      factorCard('Growth (7d)', mult(r.growth_multiplier), ((r.growth_multiplier - 0.7) / 0.9) * 100, pct(r.change_7d) + ' this week, clamped to −50%…+100%') +
      factorCard('Inflow momentum', mult(r.inflow_multiplier), ((r.inflow_multiplier - 0.7) / 0.8) * 100, money(r.inflow_usd) + ' flowed in this week') +
      factorCard('Launch timing', mult(r.timing_multiplier), ((r.timing_multiplier - 0.65) / 0.35) * 100, 'tokenless age ' + (r.age_days == null ? 'unknown' : r.age_days + ' days') + ', peak near 2 years') +
      factorCard('Chain breadth', mult(r.breadth_multiplier), ((r.breadth_multiplier - 0.95) / 0.1) * 100, (r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's')) +
      factorCard('Implied value', money(r.implied_value_usd), 85, 'estimated launch window: ' + esc(r.launch_window) + '.' + clampNote) +
      '</div>' +
      '<div class="math">implied = ' + money(r.tvl_usd) + ' × ' + mult(catMult) + ' × ' + mult(r.growth_multiplier) +
      ' × ' + mult(r.inflow_multiplier) + ' × ' + mult(r.timing_multiplier) + ' × ' + mult(r.breadth_multiplier) +
      ' = <b>' + money(r.implied_value_usd) + '</b></div>' +
      '<h2 style="margin-top:16px">Farm plan — ' + esc(r.launch_window) + '</h2>' +
      '<ol class="steps">' + steps + '</ol>';
    box.hidden = false;
    $('close-detail').addEventListener('click', function () {
      history.replaceState(null, '', location.pathname + location.search);
      box.hidden = true;
    });
    box.scrollIntoView({ block: 'start' });
  }

  // ---- comparables + live tables ------------------------------------------
  $('comp-rows').innerHTML = (D.multiples || []).map(function (m) {
    return '<tr><td>' + esc(m.category) + '</td><td class="num">' + m.comps + '</td><td class="num">' + mult(m.median_multiple) + '</td></tr>';
  }).join('') + '<tr><td><strong>Global median</strong></td><td class="num">' + D.live_size + ' live</td><td class="num">' + mult(D.global_multiple) + '</td></tr>';

  $('live-rows').innerHTML = (D.live || []).slice(0, 12).map(function (p) {
    return '<tr><td>' + esc(p.name) + '</td><td class="num">' + money(p.mcap_usd) + '</td><td class="num">' + money(p.tvl_usd) +
      '</td><td class="num">' + (p.mcap_tvl == null ? '—' : mult(p.mcap_tvl)) + '</td></tr>';
  }).join('');

  // ---- events ---------------------------------------------------------------
  $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  $('watch').addEventListener('change', function (e) { state.watch = e.target.checked; renderBoard(); });
  $('rows').addEventListener('click', function (e) {
    var b = e.target.closest('[data-farm]');
    if (b) { location.hash = '#/p/' + b.getAttribute('data-farm'); }
  });
  window.addEventListener('hashchange', route);

  function route() {
    var m = location.hash.match(/^#\/p\/([A-Za-z0-9._-]+)$/);
    if (m) renderDetail(m[1]);
    else { $('detail').hidden = true; $('detail').innerHTML = ''; }
  }

  // ---- shot modes -----------------------------------------------------------
  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');
  if (shot === 'filtered') {
    // Largest category on the board.
    var counts = {};
    rows.forEach(function (r) { var c = r.category || 'Uncategorized'; counts[c] = (counts[c] || 0) + 1; });
    var biggest = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    state.cat = biggest;
    $('cat').value = biggest;
  }
  renderBoard();
  if (shot === 'detail' && rows[0]) {
    location.hash = '#/p/' + rows[0].slug;
    renderDetail(rows[0].slug);
  } else {
    route();
  }
})();
