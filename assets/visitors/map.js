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

  function show(data) {
    const regions = Object.entries(data.byCountry).sort((a,b) => b[1] - a[1]);
    const days = Object.keys(data.byDay).sort();
    const valid = n => Number.isSafeInteger(n) && n >= 0;
    if (!valid(data.total) || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf) ||
        !regions.every(([code,n]) => /^([A-Z]{2}|-)$/.test(code) && valid(n)) ||
        !Object.values(data.byDay).every(valid) ||
        regions.reduce((sum,[,n]) => sum + n, 0) !== data.total) {
      throw new Error('Incomplete visitor statistics');
    }
    markers.clearLayers();
    list.replaceChildren();
    get('vm-period').textContent = '30 days through ' + dateText(data.asOf);
    root.querySelector('.vm-summary').hidden = false;
    get('vm-total').textContent = number(data.total);
    get('vm-count').textContent = number(regions.filter(([code,n]) => code !== '-' && n > 0).length);
    if (days.length && published) {
      get('vm-history').hidden = false;
      get('vm-all').textContent = number(days.reduce((sum,day) => sum + data.byDay[day], 0));
      get('vm-since').textContent = 'Views since ' + dateText(days[0]);
    }
    let missing = 0;
    for (const [code, count] of regions) {
      if (!count) continue;
      const point = window.visitorRegions[code];
      const name = label(code);
      const text = name + ' · ' + number(count) + (count === 1 ? ' view' : ' views');
      const row = document.createElement('button');
      row.type = 'button';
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
    labelRegions();
    status.textContent = data.total ?
      'Drag to pan · Scroll or pinch to zoom · Select a dot or region for views.' :
      'Waiting for the first recorded page views.';
    if (missing) status.textContent += ' Unmapped views: ' + number(missing) + '.';
  }

  async function refresh() {
    retry.hidden = true;
    status.textContent = 'Loading visitor statistics…';
    const urls = [
      'https://raw.githubusercontent.com/lmxue/lmxue.github.io/visitor-stats/summary.json',
      'https://cdn.jsdelivr.net/gh/lmxue/lmxue.github.io@visitor-stats/summary.json'
    ];
    for (const url of urls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      try {
        const response = await fetch(url, {signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
        if (!response.ok) continue;
        const data = await response.json();
        if (data.site !== domain) continue;
        show(data);
        return;
      } catch {
        // Try the other host before falling back to the public report.
      } finally {
        clearTimeout(timer);
      }
    }
    status.textContent = 'Map totals are unavailable. Open the statistics report for the latest data.';
    retry.hidden = false;
  }

  if (!published) {
    // Only the standalone review file includes a labeled example. Never log a preview.
    const sample = get('visitor-sample-data');
    if (sample) {
      get('vm-sample').hidden = false;
      get('vm-sample').textContent = '交互预览 · 以下是 LibreCounter 官网的公开示例数据，不代表本主页的访问量。';
      source.href = 'https://librecounter.org/librecounter.org/show';
      source.textContent = 'Sample source ↗';
      show(JSON.parse(sample.textContent));
    } else {
      source.hidden = true;
      status.textContent = 'Local preview · Visitor tracking is off.';
    }
    return;
  }

  // Only the homepage origin is sent as referrer. No paths, query strings or tracking scripts.
  const counter = new Image();
  counter.alt = '';
  counter.referrerPolicy = 'origin';
  counter.addEventListener('error', () => counter.remove());
  counter.src = 'https://librecounter.org/counter.svg';
  source.prepend(counter);
  retry.addEventListener('click', refresh);
  refresh();
})();
