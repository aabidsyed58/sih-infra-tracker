// api.js — Real HTTP REST Client with JWT Bearer Token & Network Latency Tracking
const API_BASE = window.location.origin.startsWith('http') 
  ? window.location.origin 
  : 'http://localhost:5000';

const API = {
  getToken: () => localStorage.getItem('sih_jwt'),
  setToken: (t) => localStorage.setItem('sih_jwt', t),
  clearToken: () => localStorage.removeItem('sih_jwt'),

  async request(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const token = API.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...(options.headers || {})
    };

    const startTime = performance.now();
    try {
      const response = await fetch(url, { ...options, headers });
      const elapsed = Math.round(performance.now() - startTime);

      // Update latency badge
      const latBadge = document.getElementById('cloudLatencyBadge');
      if (latBadge) latBadge.textContent = `⚡ ${elapsed}ms Cloud API`;

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `HTTP error ${response.status}`);
      }
      return data;
    } catch (err) {
      console.error(`API Request Error [${endpoint}]:`, err.message);
      throw err;
    }
  },

  // Auth Endpoints
  async login(id, password, role) {
    const res = await API.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ id, password, role })
    });
    if (res.token) API.setToken(res.token);
    return res;
  },

  async getMe() {
    return API.request('/api/auth/me');
  },

  // Projects Endpoints
  async getProjects() {
    return API.request('/api/projects');
  },

  async getProject(id) {
    return API.request(`/api/projects/${id}`);
  },

  async createProject(payload) {
    return API.request('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateProjectProgress(id, payload) {
    return API.request(`/api/projects/${id}/progress`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  // Daily Site Updates
  async submitDailyUpdate(payload) {
    return API.request('/api/updates', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getDailyUpdates() {
    return API.request('/api/updates');
  },

  // GIS Photo Geotags
  async savePhotoGeotag(payload) {
    return API.request('/api/gis/photos', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getPhotoGeotags() {
    return API.request('/api/gis/photos');
  },

  // Cryptographic Audit Ledger
  async getAuditLedger() {
    return API.request('/api/audit-ledger');
  },

  // Stats
  async getStats() {
    return API.request('/api/stats');
  }
};
