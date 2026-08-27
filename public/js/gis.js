// gis.js — Leaflet.js Interactive Spatial Intelligence Engine
let map = null;
let gisMarkers = [];
let corridorPolyline = null;
window.gisMapReady = false;

function initGisMap() {
  if (map) return;
  const container = document.getElementById('gisMap');
  if (!container) return;

  map = L.map('gisMap').setView([28.6139, 77.2090], 5);

  // OpenStreetMap Tile Layer
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© OpenStreetMap contributors | SIH26122 National Infra Spatial Engine'
  }).addTo(map);

  // Highway Corridor Alignment Vector (Delhi-Agra Linear Alignment)
  const corridorCoords = [
    [28.6139, 77.2090],
    [28.4089, 77.3178],
    [28.1487, 77.3260],
    [27.8974, 77.6740],
    [27.1767, 78.0081]
  ];
  corridorPolyline = L.polyline(corridorCoords, {
    color: '#2563eb',
    weight: 4,
    opacity: 0.75,
    dashArray: '6, 8'
  }).addTo(map);
  corridorPolyline.bindTooltip("SIH-001 Highway Corridor Vector (Km 0+000 to Km 200+000)", { sticky: true });

  window.gisMapReady = true;
  refreshGisMapLayers();
}

function createCustomPin(color, symbol = '▣') {
  return L.divIcon({
    className: 'custom-gis-pin',
    html: `<div style="background:${color};width:28px;height:28px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:bold;font-size:12px;box-shadow:0 0 0 3px rgba(255,255,255,0.9), 0 3px 10px rgba(0,0,0,0.3);cursor:pointer">${symbol}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14]
  });
}

function refreshGisMapLayers(filter = 'ALL') {
  if (!map) return;
  gisMarkers.forEach(m => map.removeLayer(m));
  gisMarkers = [];

  const projects = window.appState ? window.appState.projects : [];
  const geotags = window.appState ? window.appState.photoGeotags : [];

  // Plot Project Site Markers
  projects.forEach(p => {
    if (filter !== 'ALL' && filter !== 'geotag' && p.status !== filter) return;

    const color = p.status === 'critical' ? '#dc2626' : (p.status === 'warning' ? '#ca8a04' : '#16a34a');
    const marker = L.marker([p.lat, p.lng], { icon: createCustomPin(color, '▣') })
      .addTo(map)
      .bindPopup(`
        <div class="gis-popup">
          <h4>${p.name}</h4>
          <span class="tag" style="background:${color}22;color:${color}">${p.id} • ${p.status.toUpperCase()}</span><br>
          <b>Location:</b> ${p.location}<br>
          <b>Chainage:</b> ${p.chainage}<br>
          <b>Actual Progress:</b> <b>${p.actual_pct.toFixed(1)}%</b> (Planned: ${p.planned_pct}%)<br>
          <b>Schedule Delay:</b> <span style="color:#b91c1c;font-weight:800">${p.delay_days > 0 ? '+' + p.delay_days + ' Days Delay' : 'On Track'}</span><br>
          <div style="margin-top:8px;display:flex;gap:4px">
            <button class="btn" style="padding:4px 8px;font-size:10px" onclick="navigate('analysis')">Inspect AI</button>
            <button class="btn secondary" style="padding:4px 8px;font-size:10px" onclick="loadProjectDetails('${p.id}');navigate('projects')">Details</button>
          </div>
        </div>
      `);
    marker.projectData = p;
    gisMarkers.push(marker);
  });

  // Plot Field Photos Geotags
  if (filter === 'ALL' || filter === 'geotag') {
    geotags.forEach(pt => {
      const pMarker = L.marker([pt.lat, pt.lng], { icon: createCustomPin('#7c3aed', '📸') })
        .addTo(map)
        .bindPopup(`
          <div class="gis-popup">
            <h4>📸 Photo Field Geotag</h4>
            <span class="tag" style="background:#ede9fe;color:#7c3aed">GPS EXIF VERIFIED</span><br>
            <b>Lat/Lng:</b> ${parseFloat(pt.lat).toFixed(4)}°, ${parseFloat(pt.lng).toFixed(4)}°<br>
            <b>Timestamp:</b> ${pt.timestamp || 'Recent'}<br>
            <b>AI Detection:</b> ${pt.activity} (${pt.detection_conf || 75}%)<br>
            ${pt.image_data ? `<img src="${pt.image_data}" style="width:100%;max-height:100px;object-fit:cover;border-radius:4px;margin-top:4px">` : ''}
          </div>
        `);
      gisMarkers.push(pMarker);
    });
  }

  const countEl = document.getElementById('gisPhotoCount');
  if (countEl) countEl.textContent = geotags.length;
}

function filterGisMarkers(type, btn) {
  document.querySelectorAll('.map-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  refreshGisMapLayers(type);
}

function centerGisMap(lat, lng, zoom = 12) {
  navigate('gis');
  setTimeout(() => {
    initGisMap();
    if (map) {
      map.invalidateSize();
      map.flyTo([lat, lng], zoom, { animate: true, duration: 1.2 });
    }
  }, 200);
}

function fitAllMarkers() {
  if (gisMarkers.length === 0) return;
  const group = new L.featureGroup(gisMarkers);
  map.fitBounds(group.getBounds().pad(0.3));
}

function openProjectInGis() {
  const select = document.getElementById('projectSelect');
  const siteId = select ? select.value : 'STE-001';
  const p = window.appState ? window.appState.projects.find(x => x.id === siteId) : null;
  if (p) centerGisMap(p.lat, p.lng, 12);
}
