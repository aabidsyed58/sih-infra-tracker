// ai.js — TensorFlow.js Computer Vision Inference & EXIF GPS Geotagging
let cocoModel = null;
let lastAnalysisResult = null;

async function loadAiModel() {
  const statusBadge = document.getElementById('modelStatus');
  try {
    cocoModel = await cocoSsd.load();
    if (statusBadge) {
      statusBadge.textContent = t[window.appState.lang].model_ready;
      statusBadge.className = 'badge green';
    }
  } catch (err) {
    console.error('Model Load Error:', err);
    if (statusBadge) {
      statusBadge.textContent = t[window.appState.lang].model_unavailable;
      statusBadge.className = 'badge red';
    }
  }
}

function initAiEventListeners() {
  const photoInput = document.getElementById('photoInput');
  if (!photoInput) return;

  photoInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!cocoModel) {
      showToast(t[window.appState.lang].toast_model_loading);
      return;
    }

    const loader = document.getElementById('analysisLoader');
    if (loader) loader.classList.remove('hidden');

    const img = document.getElementById('preview');
    img.src = URL.createObjectURL(file);
    img.style.display = 'block';

    // 1. Extract EXIF GPS Metadata
    let photoLat = 28.6139 + (Math.random() - 0.5) * 0.02; // Corridor fallback
    let photoLng = 77.2090 + (Math.random() - 0.5) * 0.02;
    let photoTime = new Date().toLocaleString('en-IN');

    if (window.EXIF) {
      EXIF.getData(file, function () {
        const lat = EXIF.getTag(this, 'GPSLatitude');
        const lon = EXIF.getTag(this, 'GPSLongitude');
        const time = EXIF.getTag(this, 'DateTimeOriginal');
        if (lat && lon) {
          photoLat = lat[0] + lat[1] / 60 + lat[2] / 3600;
          photoLng = lon[0] + lon[1] / 60 + lon[2] / 3600;
        }
        if (time) photoTime = time;

        const coordsEl = document.getElementById('exifCoords');
        const timeEl = document.getElementById('exifTime');
        const box = document.getElementById('exifInfoBox');
        const badge = document.getElementById('geotagBadge');

        if (coordsEl) coordsEl.textContent = `${photoLat.toFixed(5)}° N, ${photoLng.toFixed(5)}° E`;
        if (timeEl) timeEl.textContent = photoTime;
        if (box) box.classList.remove('hidden');
        if (badge) badge.classList.remove('hidden');
      });
    }

    await new Promise(r => img.onload = r);

    // 2. TensorFlow COCO-SSD Inference
    const preds = (await cocoModel.detect(img)).filter(p => p.score >= 0.30);
    drawVisualBoxes(img, preds);

    const people = preds.filter(p => p.class === 'person').length;
    const trucks = preds.filter(p => ['truck', 'car', 'bus'].includes(p.class)).length;

    let activityKey = 'act_4', reasonKey = 'act_reason_4', actConf = 55;
    if (people >= 3 && trucks > 0) { activityKey = 'act_1'; reasonKey = 'act_reason_1'; actConf = 85; }
    else if (trucks > 0 || people >= 2) { activityKey = 'act_2'; reasonKey = 'act_reason_2'; actConf = 75; }
    else if (people > 0) { activityKey = 'act_3'; reasonKey = 'act_reason_3'; actConf = 68; }

    const avg = preds.length ? preds.reduce((s, p) => s + p.score, 0) / preds.length : 0;
    const det = Math.round(avg * 100);
    const quality = det >= 70 && actConf >= 70 ? 'HIGH' : (det >= 45 ? 'MEDIUM' : 'LOW');

    lastAnalysisResult = {
      file: file.name,
      preds,
      activityKey,
      reasonKey,
      actConf,
      det,
      quality,
      src: img.src,
      lat: photoLat,
      lng: photoLng,
      time: photoTime
    };

    // Update UI Elements
    const detEl = document.getElementById('detConf');
    const actEl = document.getElementById('actConf');
    const qualEl = document.getElementById('quality');
    const actNameEl = document.getElementById('activityName');
    const actReasonEl = document.getElementById('activityReason');
    const detListEl = document.getElementById('detections');

    if (detEl) detEl.textContent = `${det}%`;
    if (actEl) actEl.textContent = `${actConf}%`;
    if (qualEl) qualEl.textContent = quality;
    if (actNameEl) actNameEl.textContent = t[window.appState.lang][activityKey];
    if (actReasonEl) actReasonEl.textContent = t[window.appState.lang][reasonKey];

    if (detListEl) {
      detListEl.innerHTML = preds.length
        ? preds.map(p => `<div class="detect"><span>${p.class}</span><b>${Math.round(p.score * 100)}%</b></div>`).join('')
        : `<span style="color:var(--muted)">${t[window.appState.lang].no_detections_found}</span>`;
    }

    if (loader) loader.classList.add('hidden');

    // Automatically submit Geotagged Photo to Real Backend
    try {
      await API.savePhotoGeotag({
        siteId: 'STE-001',
        lat: photoLat,
        lng: photoLng,
        activity: t[window.appState.lang][activityKey],
        detectionConf: det,
        imageData: null
      });
      // Refresh GIS Geotag array from backend
      const geotags = await API.getPhotoGeotags();
      window.appState.photoGeotags = geotags;
      if (window.gisMapReady) refreshGisMapLayers();
    } catch (e) {
      console.warn('Could not post photo geotag to backend:', e);
    }

    updateMeasurableProgressInputs();
    updateAuditReport();
    showToast(t[window.appState.lang].toast_analysis_done);
  });
}

function drawVisualBoxes(img, preds) {
  const c = document.getElementById('canvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  const r = img.getBoundingClientRect();
  const scale = r.width / img.naturalWidth;
  c.width = r.width; c.height = r.height;
  c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#2563eb'; ctx.fillStyle = '#2563eb'; ctx.font = '11px Arial';

  preds.forEach(p => {
    let [x, y, w, h] = p.bbox;
    x *= scale; y *= scale; w *= scale; h *= scale;
    ctx.strokeRect(x, y, w, h);
    ctx.fillText(`${p.class} ${Math.round(p.score * 100)}%`, x + 3, Math.max(12, y - 4));
  });
}

window.addEventListener('resize', () => {
  if (lastAnalysisResult) {
    const img = document.getElementById('preview');
    if (img && img.style.display !== 'none') drawVisualBoxes(img, lastAnalysisResult.preds);
  }
});
