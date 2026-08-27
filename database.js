// database.js — SQLite Persistence & Relational Schema
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const dbPath = path.join(__dirname, 'data', 'sih_tracker.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('❌ Database Connection Error:', err.message);
  } else {
    console.log('✅ SQLite Database connected at:', dbPath);
  }
});

// Helper query wrappers
const query = {
  get: (sql, params = []) => new Promise((res, rej) => db.get(sql, params, (err, row) => err ? rej(err) : res(row))),
  all: (sql, params = []) => new Promise((res, rej) => db.all(sql, params, (err, rows) => err ? rej(err) : res(rows))),
  run: (sql, params = []) => new Promise((res, rej) => db.run(sql, params, function(err) { err ? rej(err) : res(this); }))
};

async function initDatabase() {
  await query.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    name TEXT NOT NULL,
    designation TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await query.run(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    budget TEXT NOT NULL,
    contractor TEXT NOT NULL,
    total_target_km REAL NOT NULL,
    prev_qty REAL NOT NULL,
    added_qty REAL NOT NULL,
    planned_pct REAL NOT NULL,
    actual_pct REAL NOT NULL,
    delay_days INTEGER NOT NULL,
    status TEXT NOT NULL,
    chainage TEXT NOT NULL,
    history_json TEXT NOT NULL
  )`);

  await query.run(`CREATE TABLE IF NOT EXISTS daily_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id TEXT NOT NULL,
    wbs_stage TEXT NOT NULL,
    quantity TEXT NOT NULL,
    location_chainage TEXT NOT NULL,
    remarks TEXT,
    submitted_by TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(site_id) REFERENCES projects(id)
  )`);

  await query.run(`CREATE TABLE IF NOT EXISTS photo_geotags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    activity TEXT NOT NULL,
    detection_conf INTEGER NOT NULL,
    image_data TEXT,
    submitted_by TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await query.run(`CREATE TABLE IF NOT EXISTS audit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tx_id TEXT UNIQUE NOT NULL,
    site_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    tx_hash TEXT NOT NULL,
    user_id TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Seed Users
  const userCount = await query.get(`SELECT COUNT(*) as count FROM users`);
  if (userCount.count === 0) {
    console.log('🌱 Seeding verified user credentials with bcrypt hashes...');
    const users = [
      ['ENG-1042', bcrypt.hashSync('engineer123', 10), 'engineer', 'Rajesh Kumar', 'Senior Site Engineer'],
      ['MGR-2001', bcrypt.hashSync('manager123', 10), 'manager', 'Priya Sharma', 'Executive Project Manager'],
      ['ADM-9001', bcrypt.hashSync('admin123', 10), 'admin', 'Dr. A. Verma', 'National Infrastructure Admin']
    ];
    for (const u of users) {
      await query.run(`INSERT INTO users (id, password_hash, role, name, designation) VALUES (?, ?, ?, ?, ?)`, u);
    }
  }

  // Seed Projects
  const projCount = await query.get(`SELECT COUNT(*) as count FROM projects`);
  if (projCount.count === 0) {
    console.log('🌱 Seeding baseline infrastructure projects...');
    const projects = [
      [
        'STE-001', 'SIH-001', 'Highway Bridge Extension', 'New Delhi, India',
        28.6139, 77.2090, '2026-01-01', '2027-12-31', '₹250 Crore', 'ABC Infra Pvt Ltd',
        10.0, 5.80, 0.42, 68.0, 62.2, 9, 'critical', 'Km 42+500',
        JSON.stringify([12, 28, 44, 62.2])
      ],
      [
        'STE-002', 'SIH-002', 'Metro Station Foundation', 'Bengaluru, India',
        12.9716, 77.5946, '2025-06-01', '2027-03-31', '₹180 Crore', 'L&T Heavy Civil',
        5.0, 3.70, 0.0, 82.0, 74.0, 4, 'warning', 'Km 14+200',
        JSON.stringify([20, 42, 60, 74.0])
      ],
      [
        'STE-003', 'SIH-003', 'Water Treatment Plant', 'Pune, India',
        18.5204, 73.8567, '2025-09-01', '2026-11-30', '₹95 Crore', 'Tata Projects Ltd',
        8.0, 4.64, 0.0, 55.0, 58.0, 0, 'safe', 'Km 02+100',
        JSON.stringify([10, 25, 45, 58.0])
      ],
      [
        'STE-004', 'SIH-004', 'Rural Road Package B', 'Varanasi, India',
        25.3176, 82.9739, '2026-01-15', '2026-10-31', '₹42 Crore', 'Shreeji Construction',
        25.0, 3.00, 0.0, 30.0, 12.0, 18, 'critical', 'Km 08+400',
        JSON.stringify([2, 5, 8, 12.0])
      ]
    ];
    for (const p of projects) {
      await query.run(`INSERT INTO projects VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, p);
    }

    const initPayload = JSON.stringify({ event: 'SYSTEM_BOOTSTRAP', count: 4 });
    const txHash = crypto.createHash('sha256').update(initPayload + Date.now()).digest('hex');
    await query.run(
      `INSERT INTO audit_ledger (tx_id, site_id, event_type, payload_json, tx_hash, user_id) VALUES (?, ?, ?, ?, ?, ?)`,
      ['TX-BOOTSTRAP', 'ALL', 'GENESIS_BLOCK', initPayload, txHash, 'SYSTEM']
    );
  }
}

module.exports = { db, initDatabase, query };
