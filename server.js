// server.js — Enterprise REST, GIS & Predictive Engine Backend
const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { initDatabase, query } = require('./database');

const app = express();
const DEFAULT_PORT = parseInt(process.env.PORT, 10) || 5000;
// Use an environment variable in hosted deployments; keep a development fallback for local demos.
const JWT_SECRET = process.env.JWT_SECRET || 'SIH26122_INFRA_INTELLIGENCE_JWT_SECRET_2026';

// Middleware
app.use(cors());
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

// Serve static frontend from /public
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token missing' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Token is invalid or expired' });
    req.user = user;
    next();
  });
}

// Optional Auth (allows guest read with token identification if present)
function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (token) {
    jwt.verify(token, JWT_SECRET, (err, user) => {
      if (!err) req.user = user;
      next();
    });
  } else {
    next();
  }
}

// ================= API ENDPOINTS =================

// 1. User Authentication (Real DB Verification)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { id, password, role } = req.body;
    if (!id || !password) {
      return res.status(400).json({ error: 'Employee ID and password are required.' });
    }

    const user = await query.get(`SELECT * FROM users WHERE id = ?`, [id.trim()]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid Employee ID. User not registered in system.' });
    }

    const isMatch = bcrypt.compareSync(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password. Authentication failed.' });
    }

    if (role && user.role !== role) {
      return res.status(403).json({
        error: `Role mismatch: User ${id} is registered as "${user.role}", not "${role}".`
      });
    }

    const tokenPayload = {
      id: user.id,
      role: user.role,
      name: user.name,
      designation: user.designation
    };

    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: '24h' });

    res.json({
      success: true,
      message: 'Authentication successful.',
      token,
      user: tokenPayload
    });
  } catch (err) {
    console.error('Login Error:', err);
    res.status(500).json({ error: 'Internal server authentication error' });
  }
});

// 2. Verify Active User Session
app.get('/api/auth/me', authenticateToken, (req, res) => {
  res.json({ success: true, user: req.user });
});

// 3. Get All Projects (Portfolio Matrix & GIS Layers)
app.get('/api/projects', async (req, res) => {
  try {
    const rows = await query.all(`SELECT * FROM projects ORDER BY id ASC`);
    const projects = rows.map(p => ({
      ...p,
      history: JSON.parse(p.history_json || '[]')
    }));
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Create a New Project (Admin / Project Manager only)
app.post('/api/projects', authenticateToken, async (req, res) => {
  try {
    if (!['admin', 'manager'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Only Admin or Project Manager can create projects.' });
    }

    const {
      code, name, location, lat, lng, startDate, endDate, budget, contractor,
      totalTargetKm, prevQty, plannedPct, chainage
    } = req.body;

    if (!name || !location || !startDate || !endDate || !budget || !contractor) {
      return res.status(400).json({ error: 'Name, location, dates, budget and contractor are required.' });
    }

    const target = Number(totalTargetKm);
    const prev = Number(prevQty || 0);
    const planned = Number(plannedPct || 0);
    const latitude = Number(lat);
    const longitude = Number(lng);

    if (!Number.isFinite(target) || target <= 0) return res.status(400).json({ error: 'Target quantity must be greater than 0.' });
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    if (planned < 0 || planned > 100) return res.status(400).json({ error: 'Planned progress must be between 0 and 100.' });

    let projectId = String(code || '').trim().toUpperCase();
    if (!projectId) {
      const last = await query.get(`SELECT id FROM projects WHERE id LIKE 'STE-%' ORDER BY CAST(SUBSTR(id, 5) AS INTEGER) DESC LIMIT 1`);
      const next = last ? (parseInt(String(last.id).slice(4), 10) || 0) + 1 : 1;
      projectId = `STE-${String(next).padStart(3, '0')}`;
    }

    const exists = await query.get(`SELECT id FROM projects WHERE id = ?`, [projectId]);
    if (exists) return res.status(409).json({ error: `Project ID ${projectId} already exists.` });

    const actualPct = Math.min(100, Math.max(0, (prev / target) * 100));
    const variance = actualPct - planned;
    const delayDays = variance < 0 ? Math.max(1, Math.round(Math.abs(variance / 100) * 150)) : 0;
    const status = delayDays > 7 ? 'critical' : (delayDays > 0 ? 'warning' : 'safe');
    const history = [
      parseFloat((actualPct * 0.25).toFixed(1)),
      parseFloat((actualPct * 0.50).toFixed(1)),
      parseFloat((actualPct * 0.75).toFixed(1)),
      parseFloat(actualPct.toFixed(1))
    ];

    await query.run(`INSERT INTO projects
      (id, code, name, location, lat, lng, start_date, end_date, budget, contractor,
       total_target_km, prev_qty, added_qty, planned_pct, actual_pct, delay_days, status, chainage, history_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      projectId, projectId, String(name).trim(), String(location).trim(), latitude, longitude,
      startDate, endDate, String(budget).trim(), String(contractor).trim(), target, prev, 0,
      planned, parseFloat(actualPct.toFixed(1)), delayDays, status, String(chainage || 'Not specified').trim(), JSON.stringify(history)
    ]);

    const txId = 'TX-' + crypto.randomBytes(5).toString('hex').toUpperCase();
    const payload = JSON.stringify({ event: 'PROJECT_CREATED', projectId, name, location, createdBy: req.user.id });
    const txHash = crypto.createHash('sha256').update(payload + Date.now()).digest('hex');
    await query.run(
      `INSERT INTO audit_ledger (tx_id, site_id, event_type, payload_json, tx_hash, user_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [txId, projectId, 'PROJECT_CREATED', payload, txHash, req.user.id]
    );

    const project = await query.get(`SELECT * FROM projects WHERE id = ?`, [projectId]);
    res.status(201).json({ success: true, project: { ...project, history: JSON.parse(project.history_json || '[]') }, txId, txHash });
  } catch (err) {
    console.error('Project Creation Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. Get Single Project Details
app.get('/api/projects/:id', async (req, res) => {
  try {
    const row = await query.get(`SELECT * FROM projects WHERE id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Project not found' });
    res.json({
      ...row,
      history: JSON.parse(row.history_json || '[]')
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Update Measurable Progress & Calculate Delay in Days
app.post('/api/projects/:id/progress', optionalAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { prevQty, addedQty, targetQty } = req.body;

    const project = await query.get(`SELECT * FROM projects WHERE id = ?`, [id]);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const prev = parseFloat(prevQty) || 0;
    const add = parseFloat(addedQty) || 0;
    const target = parseFloat(targetQty) || project.total_target_km;

    // Mathematical Progress & Delay Computation
    const actualPct = Math.min(100, Math.max(0, ((prev + add) / target) * 100));
    const variance = actualPct - project.planned_pct;
    const delayDays = variance < 0 ? Math.max(1, Math.round(Math.abs(variance / 100) * 150)) : 0;
    const status = delayDays > 7 ? 'critical' : (delayDays > 0 ? 'warning' : 'safe');

    // Update history trend curve
    let history = JSON.parse(project.history_json || '[]');
    if (history.length >= 4) {
      history[history.length - 1] = parseFloat(actualPct.toFixed(1));
    } else {
      history.push(parseFloat(actualPct.toFixed(1)));
    }

    await query.run(
      `UPDATE projects SET 
        prev_qty = ?, added_qty = ?, total_target_km = ?, 
        actual_pct = ?, delay_days = ?, status = ?, history_json = ? 
       WHERE id = ?`,
      [prev, add, target, parseFloat(actualPct.toFixed(1)), delayDays, status, JSON.stringify(history), id]
    );

    // Cryptographic SHA-256 Audit Ledger Entry
    const txId = 'TX-' + crypto.randomBytes(5).toString('hex').toUpperCase();
    const payload = JSON.stringify({
      siteId: id,
      prevQty: prev,
      addedQty: add,
      targetQty: target,
      actualPct: actualPct.toFixed(1),
      delayDays,
      status
    });
    const txHash = crypto.createHash('sha256').update(payload + Date.now()).digest('hex');
    const userId = req.user ? req.user.id : 'ENG-1042';

    await query.run(
      `INSERT INTO audit_ledger (tx_id, site_id, event_type, payload_json, tx_hash, user_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [txId, id, 'PROGRESS_UPDATE', payload, txHash, userId]
    );

    res.json({
      success: true,
      id,
      actualPct: parseFloat(actualPct.toFixed(1)),
      delayDays,
      status,
      variance: parseFloat(variance.toFixed(1)),
      txId,
      txHash
    });
  } catch (err) {
    console.error('Progress Update Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 6. Submit Daily Site Engineer Update
app.post('/api/updates', optionalAuth, async (req, res) => {
  try {
    const { siteId, wbsStage, quantity, location, remarks } = req.body;
    if (!siteId || !quantity) {
      return res.status(400).json({ error: 'Site ID and quantity are required.' });
    }

    const userId = req.user ? req.user.id : 'ENG-1042';

    const result = await query.run(
      `INSERT INTO daily_updates (site_id, wbs_stage, quantity, location_chainage, remarks, submitted_by) VALUES (?, ?, ?, ?, ?, ?)`,
      [siteId, wbsStage || 'General', quantity, location || 'Chainage reference', remarks || '', userId]
    );

    // Parse numeric quantity if available to automatically update project state
    const numQty = parseFloat(quantity);
    if (!isNaN(numQty)) {
      const p = await query.get(`SELECT * FROM projects WHERE id = ?`, [siteId]);
      if (p) {
        const actualPct = Math.min(100, Math.max(0, ((p.prev_qty + numQty) / p.total_target_km) * 100));
        const variance = actualPct - p.planned_pct;
        const delayDays = variance < 0 ? Math.max(1, Math.round(Math.abs(variance / 100) * 150)) : 0;
        const status = delayDays > 7 ? 'critical' : (delayDays > 0 ? 'warning' : 'safe');

        await query.run(
          `UPDATE projects SET added_qty = ?, actual_pct = ?, delay_days = ?, status = ? WHERE id = ?`,
          [numQty, parseFloat(actualPct.toFixed(1)), delayDays, status, siteId]
        );
      }
    }

    res.json({
      success: true,
      updateId: result.lastID,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Get Recent Daily Updates
app.get('/api/updates', async (req, res) => {
  try {
    const rows = await query.all(`SELECT * FROM daily_updates ORDER BY id DESC LIMIT 25`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Save Geotagged Photo Evidence from Field (CV + GPS EXIF)
app.post('/api/gis/photos', optionalAuth, async (req, res) => {
  try {
    const { siteId, lat, lng, activity, detectionConf, imageData } = req.body;
    const userId = req.user ? req.user.id : 'ENG-1042';

    const result = await query.run(
      `INSERT INTO photo_geotags (site_id, lat, lng, activity, detection_conf, image_data, submitted_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [siteId || 'STE-001', parseFloat(lat) || 28.6139, parseFloat(lng) || 77.2090, activity || 'General construction activity', parseInt(detectionConf) || 75, imageData || null, userId]
    );

    res.json({
      success: true,
      photoId: result.lastID,
      lat,
      lng,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Get All Geotagged Photos for GIS Map
app.get('/api/gis/photos', async (req, res) => {
  try {
    const rows = await query.all(
      `SELECT id, site_id, lat, lng, activity, detection_conf, image_data, submitted_by, timestamp FROM photo_geotags ORDER BY id DESC LIMIT 30`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Get Cryptographic Audit Ledger
app.get('/api/audit-ledger', async (req, res) => {
  try {
    const rows = await query.all(`SELECT * FROM audit_ledger ORDER BY id DESC LIMIT 40`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 11. Portfolio Stats & Executive Summary
app.get('/api/stats', async (req, res) => {
  try {
    const projects = await query.all(`SELECT * FROM projects`);
    const critical = projects.filter(p => p.status === 'critical').length;
    const warning = projects.filter(p => p.status === 'warning').length;
    const safe = projects.filter(p => p.status === 'safe').length;
    const maxDelay = Math.max(...projects.map(p => p.delay_days));
    const maxDelayProj = projects.find(p => p.delay_days === maxDelay);

    res.json({
      totalSites: projects.length,
      critical,
      warning,
      safe,
      maxDelayDays: maxDelay,
      maxDelaySite: maxDelayProj ? maxDelayProj.name : 'None',
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start Server with automatic fallback port if port is busy
function startServer(port) {
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`=======================================================`);
    console.log(`🚀 SIH26122 Infrastructure Platform Server Live!`);
    console.log(`📡 URL: http://localhost:${port}`);
    console.log(`🌐 Host: 0.0.0.0 (cloud/container compatible)`);
    console.log(`🗄️ Database: SQLite relational persistence active`);
    console.log(`🔐 Authentication: JWT + bcrypt credentials active`);
    console.log(`=======================================================`);
    console.log(`📋 Demo Credentials:`);
    console.log(`   • Site Engineer:   ENG-1042 / engineer123`);
    console.log(`   • Project Manager: MGR-2001 / manager123`);
    console.log(`   • Admin:           ADM-9001 / admin123`);
    console.log(`=======================================================`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`⚠️ Port ${port} is occupied, automatically trying port ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

initDatabase()
  .then(() => {
    startServer(DEFAULT_PORT);
  })
  .catch(err => {
    console.error('Failed to initialize database:', err);
  });
