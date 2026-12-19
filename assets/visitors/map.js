(() => {
  'use strict';
  const root = document.getElementById('visitor-map-section');
  const get = id => document.getElementById(id);
  const status = get('visitor-status');
  const source = get('vm-source');
  const list = get('vm-places');
  const retry = get('vm-retry');
  const domain = 'lmxue.github.io';
  const published = location.origin === 'https://' + domain;
  const number = n => n.toLocaleString('en-US');
  const names = Intl.DisplayNames && new Intl.DisplayNames(['en'], {type: 'region'});
  const label = code => code === '-' ? 'Unknown' : names ? names.of(code) : code;
  const dateText = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
  });
  const map = L.map('visitor-map', {
    crs: L.CRS.EPSG4326, zoomSnap: 0, zoomDelta: 0.75, maxZoom: 6,
    maxBounds: [[-155,-260],[155,260]], zoomAnimation: false,
    maxBoundsViscosity: 0.9, scrollWheelZoom: true, attributionControl: false
  });
  L.control.attribution({prefix: false}).addTo(map);
  L.imageOverlay('assets/visitors/world.svg', [[-90,-180],[90,180]], {
    attribution: '<a href="https://leafletjs.com/">Leaflet</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a>'
  }).addTo(map);
  const markers = L.layerGroup().addTo(map);
  const labels = L.layerGroup().addTo(map);
  // Reveal nearby names when zoomed in, keeping the busiest locations legible first.
  function labelRegions() {
    labels.clearLayers();
    if (map.getZoom() < map.getMinZoom() + 1.25) return;
    const occupied = [];
    const size = map.getSize();
    markers.eachLayer(marker => {
      const p = map.latLngToContainerPoint(marker.getLatLng());
      const name = marker.options.region;
      const halfWidth = name.length * 3.6 + 6;
      if (p.y < 10 || p.y > size.y - 35 || p.x < halfWidth || p.x > size.x - halfWidth) return;
      const area = L.bounds([p.x - halfWidth, p.y - 8], [p.x + halfWidth, p.y + 30]);
      if (occupied.some(box => box.intersects(area))) return;
      occupied.push(area);
      L.tooltip({permanent: true, direction: 'bottom', offset: [0, 4], className: 'vm-caption'})
        .setLatLng(marker.getLatLng()).setContent(document.createTextNode(name)).addTo(labels);
    });
  }
  map.on('moveend', labelRegions);
  function reset() {
    map.closePopup();
    const size = map.getSize();
    // EPSG:4326 spans 512 px at z=0. Keep the same view after fractional zooms.
    const zoom = Math.log2(Math.min((size.x - 10) / 512, (size.y - 6) / 218));
    map.setMinZoom(zoom - 0.15);
    map.setView([11, 0], zoom, {animate: false});
  }
  get('vm-reset').addEventListener('click', reset);
  reset();
  map.on('resize', reset);
  function select(row, point, text) {
    map.closePopup();
    map.setView(point, Math.max(map.getZoom(), map.getMinZoom() + 2.25), {animate: false});
    const popup = L.popup({offset: [0, -10], autoPan: false}).setLatLng(point)
      .setContent(document.createTextNode(text));
    row.setAttribute('aria-pressed', 'true');
    popup.once('remove', () => row.setAttribute('aria-pressed', 'false'));
    popup.openOn(map);
  }

  let drawn;
  let instructions;
  function show(data) {
    const regions = Object.entries(data.byCountry).sort((a,b) => b[1] - a[1]);
    const valid = n => Number.isSafeInteger(n) && n >= 0;
    if (!valid(data.total) || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf) ||
        !regions.every(([code,n]) => /^([A-Z]{2}|-)$/.test(code) && valid(n)) ||
        !Object.entries(data.byDay).every(([day,n]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && valid(n)) ||
        regions.reduce((sum,[,n]) => sum + n, 0) !== data.total) {
      throw new Error('Incomplete visitor statistics');
    }
    // Reuse the current markers, focus and popups if only the timestamp changed.
    const key = JSON.stringify(regions);
    if (key === drawn) {
      status.textContent = instructions;
      return;
    }
    const scroll = list.scrollTop;
    const focus = list.contains(document.activeElement) ? document.activeElement.dataset.code : null;
    map.closePopup();
    markers.clearLayers();
    list.replaceChildren();
    get('vm-period').textContent = '30 days through ' + dateText(data.asOf);
    root.querySelector('.vm-summary').hidden = false;
    get('vm-total').textContent = number(data.total);
    get('vm-count').textContent = number(regions.filter(([code,n]) => code !== '-' && n > 0).length);
    let missing = 0;
    for (const [code, count] of regions) {
      if (!count) continue;
      const point = window.visitorRegions[code];
      const name = label(code);
      const text = name + ' · ' + number(count) + (count === 1 ? ' view' : ' views');
      const row = document.createElement('button');
      row.type = 'button';
      row.dataset.code = code;
      row.setAttribute('aria-label', text);
      row.style.setProperty('--fraction', count / regions[0][1]);
      for (const word of [name, number(count)]) {
        const span = document.createElement('span');
        span.textContent = word;
        row.appendChild(span);
      }
      list.appendChild(row);
      if (!point) {
        row.disabled = true;
        missing += count;
        continue;
      }
      row.setAttribute('aria-pressed', 'false');
      row.addEventListener('click', () => select(row, point, text));
      const marker = L.circleMarker(point, {
        region: name, radius: 3 + (map.getSize().x < 450 ? 5 : 9) * Math.sqrt(count / regions[0][1]),
        color: 'white', weight: 1.2, fillColor: '#d74a32', fillOpacity: 0.84
      }).addTo(markers);
      marker.bindTooltip(document.createTextNode(text), {direction:'top', offset:[0,-6]});
      marker.on('click', () => {
        marker.closeTooltip();
        select(row, point, text);
        list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top
          - (list.clientHeight - row.offsetHeight) / 2;
      });
    }
    if (focus) list.querySelector('[data-code="' + focus + '"]')?.focus({preventScroll:true});
    list.scrollTop = scroll;
    labelRegions();
    status.textContent = data.total ?
      'Drag to pan · Scroll or pinch to zoom · Select a dot or region for views.' :
      'Waiting for the first recorded page views.';
    if (missing) status.textContent += ' Unmapped views: ' + number(missing) + '.';
    instructions = status.textContent;
    drawn = key;
  }

  const liveUrl = root.dataset.summaryUrl;
  const period = get('vm-period');
  const tick = 10000;
  let active = false;
  let busy = false;
  let started = false;
  let lastSuccess = 0;
  let timer;

  async function readReport(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const response = await fetch(url, {
        signal: controller.signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer'
      });
      if (!response.ok) throw new Error('Unable to read the report');
      const data = await response.json();
      if (data.site !== domain) throw new Error('Unexpected site');
      return data;
    } finally {
      clearTimeout(timeout);
    }
  }

  function showHistory(data) {
    const days = Object.keys(data.byDay).sort();
    const history = get('vm-history');
    history.hidden = !days.length;
    if (!days.length) return;
    get('vm-all').textContent = number(days.reduce((sum,day) => sum + data.byDay[day], 0));
    get('vm-since').textContent = 'Views since ' + dateText(days[0]);
  }

  let archive;
  let current;
  let liveFailed = false;
  function showArchive() {
    if (!archive || !archive.total || current) return;
    show(archive);
    showHistory(archive);
    period.textContent = 'Saved report · ' + dateText(archive.asOf);
    status.textContent = 'Live report unavailable. Showing a saved snapshot.';
  }

  async function loadArchive() {
    // The older GitHub snapshot may supply history, but never override the live window.
    try {
      const data = await readReport('https://raw.githubusercontent.com/lmxue/lmxue.github.io/visitor-stats/summary.json');
      if (!data.byDay || !Object.entries(data.byDay).every(([day, n]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isSafeInteger(n) && n >= 0)) return;
      archive = data;
      if (current) combineHistory(current);
      else if (liveFailed) showArchive();
    } catch { /* History is optional. */ }
  }

  function combineHistory(data) {
    if (!archive) return;
    const cutoff = new Date(Date.parse(data.asOf) - 29 * 86400000).toISOString().slice(0,10);
    const earlier = Object.entries(archive.byDay).filter(([day]) => day < cutoff && !(day in data.byDay));
    if (earlier.length) showHistory({byDay: {...Object.fromEntries(earlier), ...data.byDay}});
    else get('vm-history').hidden = true;
  }

  async function refresh() {
    if (busy || !started || document.hidden) return;
    busy = true;
    retry.disabled = true;
    clearTimeout(timer);
    const begin = Date.now();
    try {
      const data = await readReport(liveUrl);
      const stamp = Date.parse(data.updatedAt);
      if (!Number.isFinite(stamp) || stamp < lastSuccess) throw new Error('Stale report');
      if (!data.total) {
        const cutoff = new Date(Date.parse(data.asOf) - 29 * 86400000).toISOString().slice(0,10);
        const hasViews = report => report && Object.entries(report.byDay).some(([day, n]) =>
          day >= cutoff && day <= data.asOf && n > 0);
        if (hasViews(current) || hasViews(archive)) throw new Error('Missing recent views');
      }
      show(data);
      liveFailed = false;
      current = data;
      lastSuccess = stamp;
      combineHistory(data);
      const time = new Date(stamp).toLocaleTimeString('en-GB', {hour12:false});
      period.textContent = 'Last 30 days · Updated ' + time + ' · Every 10s';
      retry.textContent = 'Refresh';
    } catch {
      liveFailed = true;
      if (current) {
        status.textContent = 'Update unavailable. Showing the last successful report.';
        period.textContent = 'Last 30 days · Last updated ' + new Date(lastSuccess).toLocaleTimeString('en-GB');
      } else if (archive && archive.total > 0) {
        showArchive();
      } else {
        status.textContent = 'Live report temporarily unavailable. Retrying in 10 seconds.';
      }
      retry.textContent = 'Retry';
    } finally {
      busy = false;
      retry.disabled = false;
      retry.hidden = false;
      if (active && !document.hidden) {
        timer = setTimeout(refresh, Math.max(1000, tick - (Date.now() - begin)));
      }
    }
  }

  if (!published) {
    const sample = get('visitor-sample-data');
    if (sample) {
      get('vm-sample').hidden = false;
      get('vm-sample').textContent = 'Preview data only. Visitor tracking is off.';
      source.href = 'https://librecounter.org/librecounter.org/show';
      source.textContent = 'Sample source';
      show(JSON.parse(sample.textContent));
    } else {
      source.hidden = true;
      status.textContent = 'Visitor tracking is off during local previews.';
    }
    return;
  }

  function watch() {
    clearTimeout(timer);
    if (active && !document.hidden && started && !busy) refresh();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      watch();
    }).observe(root);
  } else {
    active = true;
  }
  document.addEventListener('visibilitychange', watch);
  window.addEventListener('pageshow', e => { if (e.persisted) watch(); });
  window.addEventListener('pagehide', () => clearTimeout(timer));
  retry.addEventListener('click', refresh);
  status.textContent = 'Loading visitor statistics…';

  function start() {
    if (started) return;
    started = true;
    watch();
  }

  // Only a production page load records a visit. Updates never request this image again.
  loadArchive();
  const counter = new Image();
  counter.alt = '';
  counter.referrerPolicy = 'origin';
  counter.addEventListener('load', start, {once:true});
  counter.addEventListener('error', () => {
    counter.remove();
    get('vm-sample').textContent = 'The counter could not load. This visit may not be recorded.';
    get('vm-sample').hidden = false;
    start();
  }, {once:true});
  counter.src = 'https://librecounter.org/counter.svg';
  source.prepend(counter);
  setTimeout(start, 1600);
})();
