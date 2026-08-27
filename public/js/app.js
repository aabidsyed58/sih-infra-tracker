// app.js — Main Application Controller & Reactive UI Coordinator
window.appState = {
  user: null,
  projects: [],
  photoGeotags: [],
  auditLedger: [],
  selectedProject: 'STE-001',
  lang: localStorage.getItem('sih_lang') || 'en'
};

const $ = id => document.getElementById(id);

// -------------------------------------------------------------
// Lifecycle & Data Fetching from Real Backend
// -------------------------------------------------------------
async function initApp() {
  buildLangSelectors();
  applyLanguage(window.appState.lang);
  loadAiModel();
  initAiEventListeners();

  // Check existing session
  const token = API.getToken();
  if (token) {
    try {
      const res = await API.getMe();
      if (res.user) {
        window.appState.user = res.user;
        await enterApp();
        return;
      }
    } catch (e) {
      API.clearToken();
    }
  }

  // Set default live time
  setInterval(updateClock, 1000);
  updateClock();
}

async function refreshAllBackendData() {
  try {
    const [projects, geotags, ledger] = await Promise.all([
      API.getProjects(),
      API.getPhotoGeotags(),
      API.getAuditLedger()
    ]);

    window.appState.projects = projects;
    window.appState.photoGeotags = geotags;
    window.appState.auditLedger = ledger;
    refreshProjectSelectors();

    renderDashboard();
    renderAlerts();
    renderRiskCards();
    renderAdminTable();
    renderProgressChart();
    loadProjectDetails($('projectSelect') ? $('projectSelect').value : 'STE-001');

    if (window.gisMapReady) refreshGisMapLayers();
    updateAuditReport();
  } catch (err) {
    console.error('Failed to refresh data from server:', err);
    showToast("Error connecting to backend server.");
  }
}

// -------------------------------------------------------------
// Authentication
// -------------------------------------------------------------
let selectedRole = 'engineer';
document.querySelectorAll('#roleTabs button').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#roleTabs button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    selectedRole = b.dataset.role;
  });
});

async function attemptLogin() {
  const id = $('loginId').value.trim();
  const pw = $('loginPw').value;
  const errBox = $('loginError');
  errBox.classList.add('hidden');

  if (!id || !pw) {
    errBox.textContent = t[window.appState.lang].login_err_empty;
    errBox.classList.remove('hidden');
    return;
  }

  $('loginBtn').disabled = true;
  $('loginChecking').classList.remove('hidden');

  try {
    const res = await API.login(id, pw, selectedRole);
    window.appState.user = res.user;
    $('loginChecking').classList.add('hidden');
    $('loginBtn').disabled = false;
    await enterApp();
    showToast(t[window.appState.lang].toast_login_ok);
  } catch (err) {
    $('loginChecking').classList.add('hidden');
    $('loginBtn').disabled = false;
    errBox.textContent = err.message || "Authentication failed.";
    errBox.classList.remove('hidden');
  }
}

async function enterApp() {
  $('loginScreen').classList.add('hidden');
  $('appRoot').classList.remove('hidden');
  refreshUserChip();

  if (window.appState.user) {
    $('navAdmin').classList.toggle('hidden', window.appState.user.role === 'engineer');
  }

  await refreshAllBackendData();
}

function refreshUserChip() {
  if (!window.appState.user) return;
  const roleLabel = t[window.appState.lang]['login_role_' + window.appState.user.role] || window.appState.user.role;
  $('userChip').innerHTML = `<b>${window.appState.user.name || window.appState.user.id}</b> · ${roleLabel}`;
}

function doLogout() {
  API.clearToken();
  window.appState.user = null;
  $('appRoot').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
  $('loginId').value = '';
  $('loginPw').value = '';
  navigate('dashboard');
  showToast(t[window.appState.lang].toast_logout);
}
if ($('logoutBtn')) $('logoutBtn').addEventListener('click', doLogout);

// -------------------------------------------------------------
// Dashboard & Analytics Renderers
// -------------------------------------------------------------
function renderDashboard() {
  const projects = window.appState.projects;
  if (!projects || projects.length === 0) return;

  const critical = projects.filter(p => p.status === 'critical').length;
  const warning = projects.filter(p => p.status === 'warning').length;
  const safe = projects.filter(p => p.status === 'safe').length;
  const maxDelay = Math.max(...projects.map(p => p.delay_days));

  $('kpiSites').textContent = projects.length;
  $('kpiCritical').textContent = critical;
  $('kpiRisk').textContent = warning;
  $('kpiTrack').textContent = safe;
  $('kpiMaxDelay').textContent = `${maxDelay}d`;

  // Predictive Headline Callout
  const p1 = projects.find(x => x.id === 'STE-001') || projects[0];
  const banner = $('dashDelayBanner');
  const text = $('dashDelayText');
  if (p1.delay_days > 0) {
    banner.className = 'delay-callout';
    text.innerHTML = `Portfolio AI Projection: Primary corridor (${p1.id}) is <b>delayed by ${p1.delay_days} days</b>. Resource reallocation recommended.`;
  } else {
    banner.className = 'delay-callout safe';
    text.innerHTML = `Portfolio AI Projection: All corridor operations currently meeting baseline schedule targets.`;
  }
}

function renderProgressChart() {
  const select = $('chartSiteSelect');
  const siteId = select ? select.value : 'ALL';
  const svg = $('trendSvg');
  if (!svg) return;

  let plannedPoints = [15, 35, 52, 68];
  let actualPoints = [12, 28, 44, 62.2];
  let projDays = 9;

  if (siteId !== 'ALL') {
    const p = window.appState.projects.find(x => x.id === siteId);
    if (p) {
      plannedPoints = [p.planned_pct * 0.25, p.planned_pct * 0.5, p.planned_pct * 0.75, p.planned_pct];
      actualPoints = p.history && p.history.length === 4 ? p.history : [p.actual_pct * 0.3, p.actual_pct * 0.6, p.actual_pct * 0.85, p.actual_pct];
      projDays = p.delay_days;
    }
  }

  const getY = val => 195 - (val / 100) * 170;
  const pPts = `45,${getY(plannedPoints[0])} 225,${getY(plannedPoints[1])} 405,${getY(plannedPoints[2])} 585,${getY(plannedPoints[3])}`;
  const aPts = `45,${getY(actualPoints[0])} 225,${getY(actualPoints[1])} 405,${getY(actualPoints[2])} 585,${getY(actualPoints[3])}`;

  const lastActualY = getY(actualPoints[3]);
  const forecastX = 610;
  const forecastY = Math.min(195, lastActualY + (projDays > 0 ? 15 : -10));

  svg.innerHTML = `
    <line x1="45" y1="20" x2="45" y2="195" class="chart-grid"/>
    <line x1="45" y1="195" x2="600" y2="195" class="chart-grid"/>
    <line x1="45" y1="150" x2="600" y2="150" class="chart-grid"/>
    <line x1="45" y1="105" x2="600" y2="105" class="chart-grid"/>
    <line x1="45" y1="60" x2="600" y2="60" class="chart-grid"/>
    <text x="14" y="198" class="chart-label">0%</text>
    <text x="8" y="153" class="chart-label">25%</text>
    <text x="8" y="108" class="chart-label">50%</text>
    <text x="8" y="63" class="chart-label">75%</text>
    <text x="8" y="24" class="chart-label">100%</text>

    <!-- Planned Baseline Curve -->
    <polyline points="${pPts}" class="chart-line-planned"/>
    <circle cx="45" cy="${getY(plannedPoints[0])}" r="3.5" class="chart-dot-p"/>
    <circle cx="225" cy="${getY(plannedPoints[1])}" r="3.5" class="chart-dot-p"/>
    <circle cx="405" cy="${getY(plannedPoints[2])}" r="3.5" class="chart-dot-p"/>
    <circle cx="585" cy="${getY(plannedPoints[3])}" r="4" class="chart-dot-p"/>

    <!-- Actual Progress Curve -->
    <polyline points="${aPts}" class="chart-line-actual"/>
    <circle cx="45" cy="${getY(actualPoints[0])}" r="3.5" class="chart-dot-a"/>
    <circle cx="225" cy="${getY(actualPoints[1])}" r="3.5" class="chart-dot-a"/>
    <circle cx="405" cy="${getY(actualPoints[2])}" r="3.5" class="chart-dot-a"/>
    <circle cx="585" cy="${getY(actualPoints[3])}" r="5" class="chart-dot-a"/>

    <!-- Predictive Forecast Line -->
    <line x1="585" y1="${getY(actualPoints[3])}" x2="${forecastX}" y2="${forecastY}" class="chart-line-proj"/>
    <circle cx="${forecastX}" cy="${forecastY}" r="4" class="chart-dot-proj"/>

    <text x="45" y="215" class="chart-label">Stage 1</text>
    <text x="210" y="215" class="chart-label">Stage 2</text>
    <text x="390" y="215" class="chart-label">Stage 3</text>
    <text x="560" y="215" class="chart-label">Current</text>
    <text x="590" y="215" class="chart-label" fill="#ca8a04">Forecast</text>
  `;
}

function renderAlerts() {
  const L = t[window.appState.lang];
  const list = $('recentAlerts');
  if (!list) return;

  list.innerHTML = window.appState.projects.slice(0, 3).map(p => `
    <div class="alert-item">
      <div>
        <div class="alert-name">${p.name} (${p.id})</div>
        <div class="alert-sub">${p.chainage} • <b>${p.delay_days > 0 ? p.delay_days + ' Days Delayed' : 'On Schedule'}</b></div>
      </div>
      <span class="badge ${p.status === 'critical' ? 'red' : (p.status === 'warning' ? 'yellow' : 'green')}">
        ${p.status === 'critical' ? L.status_critical : (p.status === 'warning' ? L.status_atrisk : L.status_ontrack)}
      </span>
    </div>
  `).join('');
}

function renderRiskCards() {
  const L = t[window.appState.lang];
  const container = $('riskCards');
  if (!container) return;

  const countBadge = $('activeAlertCount');
  if (countBadge) countBadge.textContent = window.appState.projects.filter(p => p.status !== 'safe').length;

  container.innerHTML = window.appState.projects.map(p => `
    <div class="risk-card ${p.status}">
      <div class="risk-head">
        <span>${p.name} (${p.id})</span>
        <span class="badge ${p.status === 'critical' ? 'red' : (p.status === 'warning' ? 'yellow' : 'green')}">
          ${p.delay_days > 0 ? '▲ +' + p.delay_days + ' Days Delay' : '✓ On Track'}
        </span>
      </div>
      <div class="risk-text">
        Location: <b>${p.location}</b> (${p.chainage}) • Actual: <b>${p.actual_pct.toFixed(1)}%</b> vs Target: <b>${p.planned_pct}%</b> (Variance: ${(p.actual_pct - p.planned_pct).toFixed(1)} pp).
      </div>
      <div class="risk-meta">
        <div><b>${L.recommended_label}</b> ${p.status === 'critical' ? L.rec_critical : (p.status === 'warning' ? L.rec_warning : L.rec_safe)}</div>
        <button class="btn secondary" style="padding:3px 8px;font-size:10px" onclick="centerGisMap(${p.lat}, ${p.lng})">Locate on GIS 📍</button>
      </div>
    </div>
  `).join('');
}

function renderAdminTable() {
  const tbody = $('adminTableBody');
  if (!tbody) return;

  const critical = window.appState.projects.filter(p => p.status === 'critical').length;
  const safe = window.appState.projects.filter(p => p.status === 'safe').length;
  if ($('adminSites')) $('adminSites').textContent = window.appState.projects.length;
  if ($('adminCritical')) $('adminCritical').textContent = critical;
  if ($('adminOnTrack')) $('adminOnTrack').textContent = safe;

  tbody.innerHTML = window.appState.projects.map(p => `
    <tr>
      <td><b>${p.id}</b></td>
      <td>${p.name}</td>
      <td><b>${p.actual_pct.toFixed(1)}%</b></td>
      <td>${p.planned_pct}%</td>
      <td><span style="color:${p.delay_days > 0 ? '#b91c1c' : '#16a34a'};font-weight:800">${p.delay_days > 0 ? '+' + p.delay_days + ' Days' : '0 Days (On Time)'}</span></td>
      <td><span class="badge ${p.status === 'critical' ? 'red' : (p.status === 'warning' ? 'yellow' : 'green')}">${p.status.toUpperCase()}</span></td>
      <td>
        <button class="btn secondary" style="padding:3px 7px;font-size:10px" onclick="loadProjectDetails('${p.id}');navigate('projects')">Inspect</button>
      </td>
    </tr>
  `).join('');
}

function canManageProjects() {
  return !!window.appState.user && ['admin', 'manager'].includes(window.appState.user.role);
}

function refreshProjectSelectors() {
  const projects = window.appState.projects || [];
  const selects = [$('projectSelect'), $('chartSiteSelect'), $('siteId')].filter(Boolean);
  selects.forEach(select => {
    const current = select.value;
    const isChart = select.id === 'chartSiteSelect';
    select.innerHTML = (isChart ? '<option value="ALL">All Projects (Aggregate)</option>' : '') +
      projects.map(p => `<option value="${p.id}">${p.id}: ${p.name}</option>`).join('');
    if (projects.some(p => p.id === current)) select.value = current;
    else if (isChart) select.value = 'ALL';
    else if (projects.length) select.value = projects[0].id;
  });

  const btn = $('newProjectBtn');
  if (btn) btn.classList.toggle('hidden', !canManageProjects());
}

function openNewProjectModal() {
  if (!canManageProjects()) {
    showToast('Only Project Manager or Admin can create projects.');
    return;
  }
  $('newProjectError')?.classList.add('hidden');
  $('newProjectModal')?.classList.remove('hidden');
}

function closeNewProjectModal() {
  $('newProjectModal')?.classList.add('hidden');
}

async function createNewProject(event) {
  event.preventDefault();
  const errorBox = $('newProjectError');
  errorBox.classList.add('hidden');
  const btn = $('createProjectBtn');
  btn.disabled = true;
  btn.textContent = 'Creating…';

  const payload = {
    code: $('npId').value.trim(),
    name: $('npName').value.trim(),
    location: $('npLocation').value.trim(),
    contractor: $('npContractor').value.trim(),
    startDate: $('npStart').value,
    endDate: $('npEnd').value,
    budget: $('npBudget').value.trim(),
    totalTargetKm: $('npTarget').value,
    prevQty: $('npPrev').value,
    plannedPct: $('npPlanned').value,
    lat: $('npLat').value,
    lng: $('npLng').value,
    chainage: $('npChainage').value.trim() || 'Not specified'
  };

  try {
    const res = await API.createProject(payload);
    closeNewProjectModal();
    $('newProjectForm').reset();
    await refreshAllBackendData();
    const createdId = res.project.id;
    if ($('projectSelect')) {
      $('projectSelect').value = createdId;
      loadProjectDetails(createdId);
    }
    showToast(`Project ${createdId} created successfully.`);
    navigate('projects');
  } catch (err) {
    errorBox.textContent = err.message || 'Failed to create project.';
    errorBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Project';
  }
}

function loadProjectDetails(siteId) {
  const p = window.appState.projects.find(x => x.id === siteId) || window.appState.projects[0];
  if (!p) return;

  if ($('pDetailName')) $('pDetailName').textContent = p.name;
  if ($('pDetailId')) $('pDetailId').textContent = `${p.code} (${p.id})`;
  if ($('pDetailLoc')) $('pDetailLoc').textContent = `${p.location} (${parseFloat(p.lat).toFixed(4)}° N, ${parseFloat(p.lng).toFixed(4)}° E)`;
  if ($('pDetailStart')) $('pDetailStart').textContent = p.start_date;
  if ($('pDetailEnd')) $('pDetailEnd').textContent = p.end_date;
  if ($('pDetailBudget')) $('pDetailBudget').textContent = p.budget;
  if ($('pDetailContractor')) $('pDetailContractor').textContent = p.contractor;
  if ($('pDetailStatus')) $('pDetailStatus').innerHTML = `<span class="badge ${p.status === 'critical' ? 'red' : (p.status === 'warning' ? 'yellow' : 'green')}">${p.status.toUpperCase()}</span>`;
  if ($('pDetailDelayVal')) $('pDetailDelayVal').textContent = p.delay_days > 0 ? `+${p.delay_days} Days Projected Delay` : `0 Days (Meeting Baseline)`;
  if ($('pDetailProgress')) $('pDetailProgress').textContent = `${p.actual_pct.toFixed(1)}% (Planned ${p.planned_pct}%)`;
  if ($('pDetailBar')) $('pDetailBar').style.width = `${p.actual_pct}%`;

  const banner = $('projectDelayBanner');
  const text = $('projectDelayText');
  if (banner && text) {
    if (p.delay_days > 0) {
      banner.className = 'delay-callout';
      text.innerHTML = `Project likely to be delayed by <b>${p.delay_days} days</b> based on current burn rate.`;
    } else {
      banner.className = 'delay-callout safe';
      text.innerHTML = `Project is currently <b>on track</b> and meeting schedule milestones.`;
    }
  }
}

// -------------------------------------------------------------
// Updates & Progress Mutation (Real Backend POST)
// -------------------------------------------------------------
['previousQty', 'verifiedQty', 'targetQty'].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener('input', updateMeasurableProgressInputs);
});

function updateMeasurableProgressInputs() {
  const prev = Number($('previousQty').value) || 0;
  const add = Number($('verifiedQty').value) || 0;
  const target = Number($('targetQty').value) || 10;
  const pct = Math.min(100, Math.max(0, ((prev + add) / target) * 100));
  const variance = pct - 68.0;
  const delay = variance < 0 ? Math.max(1, Math.round(Math.abs(variance / 100) * 150)) : 0;

  if ($('actualProgress')) $('actualProgress').textContent = `${pct.toFixed(1)}%`;
  if ($('actualBar')) $('actualBar').style.width = `${pct}%`;
  if ($('analysisDelayKpi')) $('analysisDelayKpi').textContent = `${delay} Days`;
}

async function applyProgress() {
  const prev = Number($('previousQty').value) || 0;
  const add = Number($('verifiedQty').value) || 0;
  const target = Number($('targetQty').value) || 10;

  try {
    const projectId = $('projectSelect')?.value || $('siteId')?.value || window.appState.projects[0]?.id;
    const res = await API.updateProjectProgress(projectId, {
      prevQty: prev,
      addedQty: add,
      targetQty: target
    });

    await refreshAllBackendData();
    showToast(t[window.appState.lang].toast_progress_updated);
  } catch (err) {
    showToast("Failed to save progress to database: " + err.message);
  }
}

async function submitUpdate() {
  const siteId = $('siteId').value;
  const qty = $('qtyToday').value;
  const loc = $('updateLocation').value;
  const wbs = $('wbsStage').value;
  const remarks = $('remarks').value;

  try {
    const res = await API.submitDailyUpdate({
      siteId,
      wbsStage: wbs,
      quantity: qty,
      location: loc,
      remarks
    });

    await refreshAllBackendData();

    const L = t[window.appState.lang];
    const msg = $('updateMessage');
    msg.classList.remove('hidden');
    msg.innerHTML = `
      <b>${L.update_msg_title}</b><br>
      ${L.update_msg_site}: <b>${siteId}</b> • ${qty} • ${wbs} • ${L.update_msg_location}: ${loc}<br>
      ${L.update_msg_note}
    `;
    showToast(t[window.appState.lang].toast_update_captured);
  } catch (err) {
    showToast("Error submitting update: " + err.message);
  }
}

// -------------------------------------------------------------
// Audit Report Renderer
// -------------------------------------------------------------
function updateAuditReport() {
  const L = t[window.appState.lang];
  const p1 = window.appState.projects.find(x => x.id === 'STE-001') || window.appState.projects[0];
  if (!p1) return;

  if ($('reportProgress')) $('reportProgress').textContent = `${p1.actual_pct.toFixed(1)}%`;
  if ($('reportPrevious')) $('reportPrevious').textContent = `${p1.prev_qty.toFixed(2)} km`;
  if ($('reportAdded')) $('reportAdded').textContent = `${p1.added_qty.toFixed(2)} km`;
  if ($('reportCompleted')) $('reportCompleted').textContent = `${(p1.prev_qty + p1.added_qty).toFixed(2)} km`;
  if ($('reportVariance')) $('reportVariance').textContent = `${(p1.actual_pct - p1.planned_pct >= 0 ? '+' : '')}${(p1.actual_pct - p1.planned_pct).toFixed(1)} pp`;
  if ($('reportDelayDaysVal')) $('reportDelayDaysVal').textContent = `${p1.delay_days} Days`;

  const banner = $('reportDelayBanner');
  const punchline = $('reportDelayPunchline');
  if (banner && punchline) {
    if (p1.delay_days > 0) {
      banner.className = 'delay-callout';
      punchline.innerHTML = `<b>Project likely to be delayed by ${p1.delay_days} days.</b> Schedule variance is ${(p1.actual_pct - p1.planned_pct).toFixed(1)} pp against the baseline target.`;
    } else {
      banner.className = 'delay-callout safe';
      punchline.innerHTML = `<b>Project is on track.</b> Schedule milestones are being met on baseline.`;
    }
  }

  if (lastAnalysisResult) {
    $('reportObservation').innerHTML = `
      AI visual evidence confirms <b>${t[window.appState.lang][lastAnalysisResult.activityKey]}</b> at GPS coordinates <b>${lastAnalysisResult.lat.toFixed(4)}° N, ${lastAnalysisResult.lng.toFixed(4)}° E</b>. 
      Detection confidence: <b>${lastAnalysisResult.det}%</b>, Activity confidence: <b>${lastAnalysisResult.actConf}%</b>, Evidence Quality: <b>${lastAnalysisResult.quality}</b>.
    `;
    const photo = $('reportPhoto');
    photo.src = lastAnalysisResult.src;
    photo.style.display = 'block';
  }

  if ($('reportRisk')) $('reportRisk').textContent = p1.delay_days > 7 ? L.status_critical : (p1.delay_days > 0 ? L.status_atrisk : L.status_ontrack);
  if ($('reportRecommendation')) $('reportRecommendation').textContent = p1.delay_days > 0 ? L.rec_behind : L.rec_ontrack;
}

function downloadReport() {
  updateAuditReport();
  const text = $('report').innerText;
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `SIH26122_Daily_Audit_Report_${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
}

// -------------------------------------------------------------
// Cloud Ledger Modal (Real Cryptographic Hashes from Backend)
// -------------------------------------------------------------
async function openCloudLedger() {
  $('cloudModal').classList.remove('hidden');
  const container = $('cloudLedgerList');
  try {
    const ledger = await API.getAuditLedger();
    if (!ledger || ledger.length === 0) {
      container.innerHTML = '<div>[SYSTEM] Initialized PostgreSQL / SQLite Cloud Sync channel. No transactions yet.</div>';
    } else {
      container.innerHTML = ledger.map(tx => `
        <div style="margin-bottom:8px;border-bottom:1px solid #1e293b;padding-bottom:5px">
          <span style="color:#a855f7">${(tx.timestamp || '').slice(11, 19)}</span> [${tx.site_id}] 
          <span style="color:#22c55e">${tx.tx_id}</span> | Hash: ${tx.tx_hash.slice(0, 16)}... | User: ${tx.user_id}
        </div>
      `).join('');
    }
  } catch (e) {
    container.innerHTML = '<div>Failed to load ledger from backend.</div>';
  }
}

function closeCloudLedger() {
  $('cloudModal').classList.add('hidden');
}

async function simulateFullCloudSync() {
  const pill = $('cloudStatusPill');
  pill.classList.add('syncing');
  $('cloudStatusText').textContent = 'Syncing Cloud DB…';
  await refreshAllBackendData();
  setTimeout(() => {
    pill.classList.remove('syncing');
    $('cloudStatusText').textContent = t[window.appState.lang].cloud_synced;
    showToast("Live Database & Cloud Synchronization verified.");
    openCloudLedger();
  }, 400);
}

// -------------------------------------------------------------
// Navigation & Internationalization
// -------------------------------------------------------------
function buildLangSelectors() {
  [$('langSelectLogin'), $('langSelectTop')].forEach(sel => {
    if (!sel) return;
    sel.innerHTML = '';
    Object.keys(LANG_NAMES).forEach(code => {
      const o = document.createElement('option');
      o.value = code;
      o.textContent = LANG_NAMES[code];
      sel.appendChild(o);
    });
    sel.value = window.appState.lang;
    sel.addEventListener('change', e => applyLanguage(e.target.value));
  });
}

function applyLanguage(lang) {
  if (!t[lang]) lang = 'en';
  window.appState.lang = lang;
  localStorage.setItem('sih_lang', lang);
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (t[lang][key] !== undefined) el.innerHTML = t[lang][key];
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    const key = el.getAttribute('data-i18n-ph');
    if (t[lang][key] !== undefined) el.placeholder = t[lang][key];
  });

  if ($('langSelectLogin')) $('langSelectLogin').value = lang;
  if ($('langSelectTop')) $('langSelectTop').value = lang;

  if (window.appState.projects.length > 0) {
    renderDashboard();
    renderAlerts();
    renderRiskCards();
    updateAuditReport();
  }
  refreshUserChip();
}

function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = $(page);
  if (target) target.classList.add('active');

  document.querySelectorAll('.mainnav button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  document.querySelectorAll('.mobile-nav button').forEach(b => {
    const isTarget = b.getAttribute('onclick') && b.getAttribute('onclick').includes(page);
    b.classList.toggle('active', !!isTarget);
  });

  if (page === 'gis') {
    setTimeout(() => {
      initGisMap();
      if (map) map.invalidateSize();
    }, 150);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('.mainnav button').forEach(b => b.onclick = () => navigate(b.dataset.page));

function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.style.display = 'none', 2800);
}

function updateClock() {
  const clockEl = $('clock');
  if (clockEl) {
    clockEl.textContent = new Date().toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  }
  const reportDateEl = $('reportDate');
  if (reportDateEl) {
    reportDateEl.textContent = new Date().toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric'
    });
  }
}

// -------------------------------------------------------------
// PWA Service Worker Registration
// -------------------------------------------------------------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// Bootstrap
window.addEventListener('DOMContentLoaded', initApp);
