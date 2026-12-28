/* Global Travels: loads data/*.csv in the browser and draws the dashboard. No build step. */
(() => {
  'use strict';
  const EMBED = document.documentElement.classList.contains('embed');
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PAGE_SIZE = 10;
  // Circle flags by HatScripts (MIT), named by country code.
  const FLAGS = 'https://cdn.jsdelivr.net/npm/circle-flags@2.8.3/flags/';
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const state = { year: null, mode: null, selected: null, expanded: false };
  let trips = [], home = null;

  // Country names for the label-free basemap: [name, lat, lon].
  const COUNTRIES = [
    ['United States', 39.5, -98.5], ['Canada', 58, -103], ['Mexico', 23.5, -102.5], ['Cuba', 21.7, -79],
    ['Guatemala', 15.6, -90.3], ['Panama', 8.5, -80.1], ['Venezuela', 7.1, -66.2], ['Colombia', 3.9, -73.1],
    ['Peru', -9.2, -75], ['Brazil', -10.8, -52.9], ['Bolivia', -16.7, -64.7], ['Chile', -30, -71],
    ['Argentina', -35.4, -65.2], ['Greenland', 72, -40], ['Iceland', 64.9, -18.6], ['Ireland', 53.2, -8],
    ['United Kingdom', 52.8, -1.6], ['Spain', 40.2, -3.6], ['Portugal', 39.6, -8], ['France', 46.6, 2.4],
    ['Germany', 51.1, 10.4], ['Italy', 42.8, 12.6], ['Austria', 47.5, 14.5], ['Romania', 45.9, 25],
    ['Greece', 39.5, 22], ['Norway', 61.5, 9], ['Sweden', 62.5, 15.5], ['Poland', 52.1, 19.4],
    ['Morocco', 31.8, -6.8], ['Algeria', 28, 2.6], ['Libya', 27, 17], ['Egypt', 26.5, 30], ['Turkey', 39, 35],
    ['Russia', 61, 96], ['Japan', 36.5, 138.5], ['China', 35, 103], ['Australia', -25.7, 134.5], ['New Zealand', -41.5, 172.5],
  ];

  // ── Data ────────────────────────────────────────────────────
  function parseCSV(text) {
    const rows = [[]];
    let cell = '', quoted = false;
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!text.endsWith('\n')) text += '\n';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',' || c === '\n') {
        rows[rows.length - 1].push(cell.trim());
        cell = '';
        if (c === '\n') rows.push([]);
      } else cell += c;
    }
    if (quoted) throw new Error('A CSV file has an unclosed quote.');
    const [header, ...body] = rows.filter(r => r.some(v => v !== ''));
    return body.map(r => {
      if (r.length !== header.length) throw new Error(`Expected ${header.length} columns: ${r.join(',')}`);
      return Object.fromEntries(header.map((h, i) => [h, r[i]]));
    });
  }

  async function load(path) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Could not load ${path} (${res.status}).`);
    return parseCSV(await res.text());
  }

  function buildTrips(rows, airports) {
    return rows.map(r => {
      const from = airports[r.from], to = airports[r.to];
      const bad = msg => { throw new Error(`Trip ${r.id}: ${msg}`); };
      if (!from || !to) bad(`airport "${from ? r.to : r.from}" is missing from airports.csv.`);
      if (!to.flag) bad(`airport "${r.to}" needs a flag code in airports.csv.`);
      if (!MONTHS[r.month - 1]) bad(`month must be 1-12, got "${r.month}".`);
      if (!/^\d{4}$/.test(r.year)) bad(`year must have four digits, got "${r.year}".`);
      if (!['flight', 'train'].includes(r.mode)) bad(`mode must be flight or train, got "${r.mode}".`);
      if (!['yes', 'no'].includes(r.round_trip)) bad(`round_trip must be yes or no, got "${r.round_trip}".`);
      const legs = r.round_trip === 'yes' ? 2 : 1;
      return { id: +r.id, year: +r.year, month: +r.month, from, to, mode: r.mode, notes: r.notes,
               legs, miles: miles(from, to) * legs, path: arc(from, to) };
    });
  }

  // ── Geometry ────────────────────────────────────────────────
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

  function angle(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 2 * Math.asin(Math.sqrt(h));
  }
  const miles = (a, b) => 3958.8 * angle(a, b);
  // Keep longitudes in one frame around home, so trans-Pacific routes draw unbroken.
  const nearHome = lon => lon - 360 * Math.round((lon - home) / 360);

  function arc(a, b, n = 48) {
    const w = angle(a, b), lat = [], lon = [];
    for (let i = 0; i <= n; i++) {
      const p = Math.sin((1 - i / n) * w) / Math.sin(w), q = Math.sin(i / n * w) / Math.sin(w);
      const x = p * Math.cos(rad(a.lat)) * Math.cos(rad(a.lon)) + q * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon));
      const y = p * Math.cos(rad(a.lat)) * Math.sin(rad(a.lon)) + q * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon));
      const z = p * Math.sin(rad(a.lat)) + q * Math.sin(rad(b.lat));
      lat.push(deg(Math.atan2(z, Math.hypot(x, y))));
      const l = deg(Math.atan2(y, x));
      lon.push(i ? l - 360 * Math.round((l - lon[i - 1]) / 360) : nearHome(l));
    }
    return { lat, lon };
  }

  function fit(list) {
    const el = $('map'), pad = el.clientWidth < 500 ? 18 : 45;
    const lat = list.flatMap(t => t.path.lat), lon = list.flatMap(t => t.path.lon);
    const merc = v => Math.log(Math.tan(Math.PI / 4 + rad(v) / 2)) / (2 * Math.PI);
    const [w, e, s, n] = [Math.min(...lon), Math.max(...lon), merc(Math.min(...lat)), merc(Math.max(...lat))];
    const scale = Math.min((el.clientWidth - 2 * pad) / ((e - w) / 360 || 1e-6), (el.clientHeight - 2 * pad) / (n - s || 1e-6));
    return {
      center: { lon: (w + e) / 2, lat: deg(2 * Math.atan(Math.exp((s + n) * Math.PI)) - Math.PI / 2) },
      // MapLibre's world is 512px wide at zoom 0; below -0.4 it is shorter than the phone-sized map.
      zoom: Math.max(-0.4, Math.min(6, Math.log2(scale / 512))),
    };
  }

  // ── Rendering ───────────────────────────────────────────────
  const visible = () => trips.filter(t => (state.year === null || t.year === state.year) && ofMode(t));
  const ofMode = t => state.mode === null || t.mode === state.mode;
  const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
  const when = t => `${MONTHS[t.month - 1]} ${t.year}`;

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // City name -> number of trips that touched it (home airports excluded).
  function cityVisits(list) {
    const visits = new Map();
    list.forEach(t => new Set([t.from, t.to].filter(p => !p.home).map(p => p.city))
      .forEach(city => visits.set(city, (visits.get(city) || 0) + 1)));
    return [...visits].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function drawKpis(list) {
    const places = list.flatMap(t => [t.from, t.to]).filter(p => !p.home);
    const unique = values => new Set(values).size;
    const sum = (items, key) => items.reduce((s, t) => s + t[key], 0);
    const total = sum(list, 'miles'), cities = cityVisits(list);
    const countries = unique(places.map(p => p.country)), abroad = unique(places.filter(p => p.country !== 'United States').map(p => p.country));
    const longest = list.reduce((a, t) => !a || t.miles / t.legs > a.miles / a.legs ? t : a, null);
    const kpis = [
      ['Total miles', fmt(total), `${(total / 24901).toFixed(1)}× around the Earth`],
      ['Travel legs', fmt(sum(list, 'legs')), longest ? `Longest: ${longest.from.code} → ${longest.to.code}, ${fmt(longest.miles / longest.legs)} mi` : ''],
      ['Cities', fmt(cities.length), cities.length ? `Most visited: ${cities[0][0]}` : ''],
      ['US states', fmt(unique(places.filter(p => p.country === 'United States').map(p => p.region))), 'of 50'],
      ['Countries', fmt(countries), `${abroad} outside the US`],
    ];
    $('kpis').replaceChildren(...kpis.map(([label, value, sub]) => el('div', { className: 'kpi' },
      el('div', { className: 'kpi-label', textContent: label }),
      el('div', { className: 'kpi-value', textContent: value }),
      el('div', { className: 'kpi-sub', textContent: sub }))));
  }

  // One labelled horizontal bar; a button when `onclick` is given.
  function barRow(label, value, max, onclick) {
    const bar = el('span', { className: 'bar' });
    bar.style.width = `${value / max * 100}%`;
    const row = el(onclick ? 'button' : 'div', { className: 'bar-row' }, el('span', { textContent: label }),
      el('span', { className: 'bar-track' }, bar, el('span', { className: 'bar-value', textContent: fmt(value) })));
    if (onclick) Object.assign(row, { type: 'button', onclick });
    return row;
  }

  function drawBars(list) {
    const totals = {};
    trips.forEach(t => { totals[t.year] = (totals[t.year] || 0) + (ofMode(t) ? t.miles : 0); });
    const max = Math.max(...Object.values(totals), 1);
    const focused = document.activeElement && document.activeElement.dataset.year;
    $('years').classList.toggle('filtered', state.year !== null);
    $('years').replaceChildren(...Object.keys(totals).sort().reverse().map(year => {
      const row = barRow(year, totals[year], max, () => update({ year: state.year === +year ? null : +year }));
      row.dataset.year = year;
      row.setAttribute('aria-pressed', String(state.year === +year));
      return row;
    }));
    if (focused) $('years').querySelector(`[data-year="${focused}"]`)?.focus({ preventScroll: true });

    const cities = cityVisits(list).slice(0, 8);
    $('cities').replaceChildren(...cities.map(([city, n]) => barRow(city, n, cities[0][1])));
  }

  function drawTable(list) {
    const rows = [...list].reverse();
    const shown = state.expanded ? rows : rows.slice(0, PAGE_SIZE);
    $('trips-title').textContent = `Trip info (${plural(list.length, 'trip')})`;
    $('trips').replaceChildren(...shown.map(t => {
      const cell = (className, textContent) => el('td', { className, textContent });
      const toCell = el('td', { className: 'to' },
        el('img', { className: 'flag', src: `${FLAGS}${t.to.flag}.svg`, alt: t.to.country, title: t.to.country }), t.to.city);
      const tr = el('tr', { tabIndex: 0, className: t.legs === 2 ? 'round' : '' },
        cell('date nowrap', when(t)), cell('from', t.from.city), toCell,
        cell('code', t.from.code), cell('code', t.to.code),
        cell('type nowrap', `${t.mode === 'train' ? 'Train' : 'Flight'}, ${t.legs === 2 ? 'round trip' : 'one way'}`),
        cell('notes', t.notes), cell('num', fmt(t.miles)));
      tr.setAttribute('aria-selected', String(t.id === state.selected));
      tr.dataset.id = t.id;
      const pick = () => {
        state.selected = state.selected === t.id ? null : t.id;
        for (const r of $('trips').children) r.setAttribute('aria-selected', String(+r.dataset.id === state.selected));
        drawMap();
        if (state.selected !== null) $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
      tr.onclick = pick;
      tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      return tr;
    }));
    $('more').hidden = rows.length <= PAGE_SIZE;
    $('more').textContent = state.expanded ? 'Show fewer' : `Show all ${rows.length} trips`;
  }

  function drawMap() {
    const list = visible(), chosen = list.filter(t => t.id === state.selected);
    const line = (items, color, width, opacity = 1) => ({
      type: 'scattermap', mode: 'lines', hoverinfo: 'skip', opacity, line: { color, width },
      lat: items.flatMap(t => [...t.path.lat, null]), lon: items.flatMap(t => [...t.path.lon, null]),
    });
    const dim = chosen.length ? 0.3 : 0.85;

    // One hover point per route, listing every trip on it.
    const routes = new Map();
    list.forEach(t => {
      const key = [t.from.code, t.to.code].sort().join() + t.mode;
      routes.set(key, [...(routes.get(key) || []), t]);
    });
    const groups = [...routes.values()], mid = t => t.path.lat.length >> 1;
    const cities = new Map();
    list.forEach(t => [t.from, t.to].forEach(p => {
      const c = cities.get(p.city) || { ...p, trips: new Set() };
      c.trips.add(t.id);
      cities.set(p.city, c);
    }));
    const dots = [...cities.values()];
    // With a trip selected, label only its two ends.
    const labelled = city => !chosen.length || chosen.some(t => t.from.city === city || t.to.city === city);

    const traces = [
      line(list.filter(t => t.mode === 'flight'), css('--route'), 2.2, dim),
      line(list.filter(t => t.mode === 'train'), css('--train'), 3, dim),
      line(chosen, css('--highlight'), 4.5),
      { type: 'scattermap', mode: 'markers', marker: { size: 16, opacity: 0.01, color: css('--route') },
        lat: groups.map(g => g[0].path.lat[mid(g[0])]), lon: groups.map(g => g[0].path.lon[mid(g[0])]),
        text: groups.map(g => `<b>${escapeHtml(g[0].from.city)} – ${escapeHtml(g[0].to.city)}</b><br>` +
          g.slice(-6).map(t => escapeHtml(`${when(t)}${t.notes ? ': ' + t.notes : ''}`)).join('<br>') +
          (g.length > 6 ? `<br>and ${g.length - 6} earlier` : '')),
        hovertemplate: '%{text}<extra></extra>' },
      { type: 'scattermap', mode: 'text', hoverinfo: 'skip', textfont: { size: 12, color: '#9aa4ab' },
        lat: COUNTRIES.map(c => c[1]), lon: COUNTRIES.map(c => nearHome(c[2])), text: COUNTRIES.map(c => c[0]) },
      { type: 'scattermap', mode: 'markers+text', marker: { size: 9, color: css('--airport') },
        lat: dots.map(d => d.lat), lon: dots.map(d => nearHome(d.lon)), text: dots.map(d => labelled(d.city) ? d.city : ''),
        customdata: dots.map(d => `<b>${escapeHtml(d.city)}</b><br>${d.country}<br>${plural(d.trips.size, 'trip')}`),
        textposition: 'top center', textfont: { size: 13, color: '#ffffff' },
        hovertemplate: '%{customdata}<extra></extra>' },
    ];
    const font = { family: css('--font'), size: 13, color: css('--ink') };
    Plotly.react('map', traces, {
      map: { style: 'carto-darkmatter-nolabels', ...fit(chosen.length ? chosen : list.length ? list : trips) },
      margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, paper_bgcolor: 'rgba(0,0,0,0)',
      dragmode: TOUCH ? false : 'pan', font,
      hoverlabel: { bgcolor: css('--surface'), bordercolor: css('--grid'), font, align: 'left' },
    }, { responsive: true, scrollZoom: false, displayModeBar: false, doubleClick: false });
  }

  function draw() {
    const list = visible();
    $('year').value = state.year ?? '';
    $('map-title').textContent = `Where we ${{ flight: 'flew', train: 'took the train' }[state.mode] || 'traveled'}${state.year ? ` in ${state.year}` : ''}`;
    drawKpis(list);
    drawMap();
    drawTable(list);
    drawBars(list);
  }

  function update(change) {
    Object.assign(state, { selected: null, expanded: false }, change);
    draw();
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('theme', theme); } catch (e) { /* storage blocked: applies to this visit only */ }
    drawMap();   // tooltip colors
  }

  function zoomBy(step) {
    const zoom = $('map')._fullLayout.map.zoom;
    Plotly.relayout('map', { 'map.zoom': Math.max(-0.4, Math.min(12, zoom + step)) });
  }

  // ── Info popover: hover or focus shows it, click or tap pins it ──
  function setupInfo() {
    const root = $('info'), btn = $('info-btn'), pop = $('info-pop');
    let pinned = false, timer;
    const show = open => {
      clearTimeout(timer);
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (!open) pinned = false;
    };
    const mouseOnly = fn => e => { if (e.pointerType === 'mouse') fn(); };
    // The short delay lets the pointer cross the gap from the icon to the text.
    const leave = mouseOnly(() => { if (!pinned) timer = setTimeout(show, 200, false); });
    btn.addEventListener('pointerenter', mouseOnly(() => show(true)));
    pop.addEventListener('pointerenter', mouseOnly(() => clearTimeout(timer)));
    btn.addEventListener('pointerleave', leave);
    pop.addEventListener('pointerleave', leave);
    btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) show(true); });
    btn.addEventListener('blur', () => { if (!pinned) show(false); });
    btn.addEventListener('click', () => { pinned = !pinned; show(pinned); });
    document.addEventListener('pointerdown', e => { if (!root.contains(e.target)) show(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') show(false); });
  }

  // ── Embedding: tell the host page how tall we are ───────────
  if (EMBED && window.parent !== window) {
    new ResizeObserver(() => {
      const height = Math.ceil($('app').getBoundingClientRect().height);
      window.parent.postMessage({ type: 'global-travels:height', height }, '*');
    }).observe($('app'));
  }

  // ── Start ───────────────────────────────────────────────────
  (async () => {
    try {
      const [tripRows, airportRows] = await Promise.all([load('data/trips.csv'), load('data/airports.csv')]);
      const airports = Object.fromEntries(airportRows.map(a =>
        [a.code, { ...a, lat: +a.lat, lon: +a.lon, home: a.home === 'yes' }]));
      home = airportRows.filter(a => a.home === 'yes').map(a => +a.lon)[0] ?? -98;
      trips = buildTrips(tripRows, airports).sort((a, b) => a.id - b.id);
      $('year').append(...[...new Set(trips.map(t => t.year))].sort().reverse().map(y => el('option', { value: y, textContent: y })));
      $('year').onchange = e => update({ year: +e.target.value || null });
      document.querySelectorAll('[name=mode]').forEach(r => { r.onchange = () => update({ mode: r.value || null }); });
      document.querySelectorAll('[name=theme]').forEach(r => {
        r.checked = r.value === document.documentElement.dataset.theme;
        r.onchange = () => setTheme(r.value);
      });
      $('through').textContent = `Through ${when(trips[trips.length - 1])}`;
      $('through').hidden = false;
      $('more').onclick = () => { state.expanded = !state.expanded; drawTable(visible()); };
      $('zoom-in').onclick = () => zoomBy(1);
      $('zoom-out').onclick = () => zoomBy(-1);
      $('zoom-reset').onclick = () => { const list = visible(), f = fit(list.length ? list : trips); Plotly.relayout('map', { 'map.zoom': f.zoom, 'map.center': f.center }); };
      setupInfo();
      draw();
    } catch (err) {
      console.error(err);
      $('error').textContent = `The travel dashboard couldn't load. ${err.message}`;
      $('error').hidden = false;
      if (!trips.length) $('dashboard').hidden = true;
    }
  })();
})();
