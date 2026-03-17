const Database = require('better-sqlite3');
const bcrypt    = require('bcryptjs');
const path      = require('path');

const DB_PATH = path.join(__dirname, 'ipos.db');
let db;

// ── Singleton connection ──────────────────────────────────────────────────────
function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

// ── Schema ────────────────────────────────────────────────────────────────────
function initSchema() {
  const db = getDb();
  db.exec(`
    -- ── System users ──────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS users (
      id           TEXT PRIMARY KEY,
      username     TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role         TEXT NOT NULL CHECK(role IN ('admin','manager','merchant')),
      merchant_id  TEXT,
      created_at   TEXT NOT NULL DEFAULT (date('now'))
    );

    -- ── Catalogue ─────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS catalogue_items (
      id            TEXT PRIMARY KEY,
      description   TEXT NOT NULL,
      package_type  TEXT NOT NULL DEFAULT 'box',
      unit          TEXT NOT NULL DEFAULT 'Caps',
      units_in_pack INTEGER NOT NULL DEFAULT 1,
      package_cost  REAL NOT NULL DEFAULT 0,
      availability  INTEGER NOT NULL DEFAULT 0,
      stock_limit   INTEGER NOT NULL DEFAULT 0,
      buffer_percent INTEGER NOT NULL DEFAULT 10,
      is_active     INTEGER NOT NULL DEFAULT 1
    );

    -- ── Merchants ─────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS merchants (
      id                  TEXT PRIMARY KEY,
      company_name        TEXT NOT NULL,
      address             TEXT DEFAULT '',
      city                TEXT DEFAULT '',
      postcode            TEXT DEFAULT '',
      phone               TEXT DEFAULT '',
      fax                 TEXT DEFAULT '',
      email               TEXT DEFAULT '',
      ipos_account        TEXT UNIQUE NOT NULL,
      credit_limit        REAL NOT NULL DEFAULT 5000,
      current_balance     REAL NOT NULL DEFAULT 0,
      account_status      TEXT NOT NULL DEFAULT 'normal'
                              CHECK(account_status IN ('normal','suspended','in_default')),
      discount_type       TEXT NOT NULL DEFAULT 'fixed'
                              CHECK(discount_type IN ('fixed','flexible')),
      discount_rate       REAL DEFAULT 0,
      payment_due_days    INTEGER NOT NULL DEFAULT 30,
      payment_overdue_days INTEGER,
      created_at          TEXT NOT NULL DEFAULT (date('now'))
    );

    -- ── Flexible discount tiers ───────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS discount_tiers (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      min_value   REAL NOT NULL DEFAULT 0,
      max_value   REAL,
      rate        REAL NOT NULL DEFAULT 0
    );

    -- ── Orders ────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS orders (
      id                  TEXT PRIMARY KEY,
      merchant_id         TEXT NOT NULL REFERENCES merchants(id),
      ordered_at          TEXT NOT NULL DEFAULT (date('now')),
      subtotal            REAL NOT NULL DEFAULT 0,
      discount_applied    REAL NOT NULL DEFAULT 0,
      total_amount        REAL NOT NULL DEFAULT 0,
      status              TEXT NOT NULL DEFAULT 'submitted'
                              CHECK(status IN ('submitted','accepted','processing','dispatched','delivered','cancelled')),
      payment_status      TEXT NOT NULL DEFAULT 'pending'
                              CHECK(payment_status IN ('pending','received','overdue')),
      invoice_id          TEXT,
      -- dispatch details
      dispatched_by       TEXT,
      dispatched_at       TEXT,
      courier             TEXT,
      courier_ref         TEXT,
      expected_delivery   TEXT,
      -- delivery / payment
      delivered_at        TEXT,
      payment_received_at TEXT,
      payment_method      TEXT
    );

    -- ── Order line items ──────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS order_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      item_id     TEXT NOT NULL,
      description TEXT NOT NULL,
      quantity    INTEGER NOT NULL,
      unit_cost   REAL NOT NULL,
      total_cost  REAL NOT NULL
    );

    -- ── Stock movement log ────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS stock_movements (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id       TEXT NOT NULL REFERENCES catalogue_items(id),
      quantity      INTEGER NOT NULL,
      movement_type TEXT NOT NULL CHECK(movement_type IN ('restock','order','adjustment')),
      note          TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

// ── Seed data (only runs once) ────────────────────────────────────────────────
function seedData() {
  const db = getDb();
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (c > 0) return; // Already seeded

  // ── Users ─────────────────────────────────────────────────────────────────
  const insUser = db.prepare(
    'INSERT INTO users (id,username,password_hash,role,merchant_id,created_at) VALUES (?,?,?,?,?,?)'
  );
  [
    ['U001', 'admin',    'admin123',    'admin',    null,   '2024-01-01'],
    ['U002', 'manager',  'manager123',  'manager',  null,   '2024-01-01'],
    ['U003', 'merchant', 'merchant123', 'merchant', 'M001', '2024-02-10'],
    ['U004', 'cosymed',  'cosymed123',  'merchant', 'M002', '2024-03-15'],
  ].forEach(([id, user, pass, role, mid, ca]) =>
    insUser.run(id, user, bcrypt.hashSync(pass, 10), role, mid, ca)
  );

  // ── Catalogue items ────────────────────────────────────────────────────────
  const insItem = db.prepare(
    'INSERT INTO catalogue_items (id,description,package_type,unit,units_in_pack,package_cost,availability,stock_limit,buffer_percent,is_active) VALUES (?,?,?,?,?,?,?,?,?,?)'
  );
  [
    ['100 00001','Paracetamol',          'box',    'Caps', 20,  0.10, 10345, 300, 10, 1],
    ['100 00002','Aspirin',              'box',    'Caps', 20,  0.50, 12453, 500, 10, 1],
    ['100 00003','Analgin',              'box',    'Caps', 10,  1.20,  4235, 200, 10, 1],
    ['100 00004','Celebrex, caps 100 mg','box',    'Caps', 10, 10.00,  3420, 200, 15, 1],
    ['100 00005','Celebrex, caps 200 mg','box',    'Caps', 10, 18.50,  1450, 150, 15, 1],
    ['100 00007','Lipitor TB, 20 mg',    'box',    'Caps', 30, 15.50,  1562, 200, 10, 1],
    ['200 00004','Iodine tincture',      'bottle', 'ml',  100,  0.30,    87, 200, 10, 1],
    ['200 00005','Rhynol',               'bottle', 'ml',  200,  2.50,   201, 300, 10, 1],
    ['300 00001','Ospen',                'box',    'Caps', 20, 10.50,   809, 200, 10, 1],
    ['300 00002','Amopen',               'box',    'Caps', 30, 15.00,  1340, 300, 10, 1],
    ['400 00001','Vitamin C',            'box',    'Caps', 30,  1.20,  3258, 300, 10, 1],
    ['400 00002','Vitamin B12',          'box',    'Caps', 30,  1.30,  2673, 300, 10, 1],
  ].forEach(row => insItem.run(...row));

  // ── Merchants ──────────────────────────────────────────────────────────────
  const insMerchant = db.prepare(`
    INSERT INTO merchants
      (id,company_name,address,city,postcode,phone,fax,email,ipos_account,
       credit_limit,current_balance,account_status,discount_type,discount_rate,
       payment_due_days,payment_overdue_days,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  [
    ['M001','Cosymed Ltd.',     '3 High Level Drive','Sydenham',  'SE26 3ET','0208 778 0124','0208 778 0125','orders@cosymed.co.uk',    '0000235',10000,  508.6, 'normal',     'fixed',    0.02, 30, null, '2024-01-15'],
    ['M002','MediPlus Pharmacy','12 Station Road',   'London',    'N1 5QT',  '0207 123 4567','',             'orders@mediplus.co.uk',   '0000312',15000,    0,   'normal',     'flexible', null, 30, null, '2024-02-01'],
    ['M003','HealthFirst Ltd.', '8 Park Lane',       'Manchester','M1 2AB',  '0161 234 5678','',             'purchasing@healthfirst.co.uk','0000289',8000,325.5,'normal',     'fixed',    0.03, 30, null, '2024-03-10'],
    ['M004','QuickMed Chemists','22 High Street',    'Birmingham','B1 1AA',  '0121 345 6789','',             'orders@quickmed.co.uk',   '0000310', 5000, 1820,  'suspended',  'fixed',    0.02, 30, 18,   '2024-04-20'],
    ['M005','Apex Pharmacy',    '5 Church Road',     'Leeds',     'LS1 2BB', '0113 456 7890','',             'info@apexpharmacy.co.uk', '0000291', 3000, 3200,  'in_default', 'fixed',    0.05, 30, 35,   '2023-11-05'],
  ].forEach(row => insMerchant.run(...row));

  // Flexible discount tiers for MediPlus
  const insTier = db.prepare(
    'INSERT INTO discount_tiers (merchant_id,min_value,max_value,rate) VALUES (?,?,?,?)'
  );
  insTier.run('M002',    0, 1000, 0.01);
  insTier.run('M002', 1000, 2000, 0.02);
  insTier.run('M002', 2000, null, 0.03);

  // ── Orders ─────────────────────────────────────────────────────────────────
  const insOrder = db.prepare(`
    INSERT INTO orders
      (id,merchant_id,ordered_at,subtotal,discount_applied,total_amount,
       status,payment_status,invoice_id,
       dispatched_by,dispatched_at,courier,courier_ref,expected_delivery,
       delivered_at,payment_received_at,payment_method)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  [
    ['IP3042','M001','2025-03-14', 508.6,  0,    508.6,  'dispatched','pending', 'INV-3042','J.Smith','2025-03-15','DPD','DPD123456','2025-03-16',null,          null,         null],
    ['IP3041','M002','2025-03-13',1240,   24.8, 1215.2,  'delivered', 'received','INV-3041', null,    null,         null,null,         null,         '2025-03-15','2025-03-28','bank_transfer'],
    ['IP3040','M003','2025-03-12', 325.5,  0,    325.5,  'processing','pending', 'INV-3040', null,    null,         null,null,         null,         null,         null,         null],
    ['IP3039','M001','2025-03-10', 750.3,  0,    750.3,  'submitted', 'pending', null,        null,    null,         null,null,         null,         null,         null,         null],
    ['IP3035','M004','2025-03-05', 102,    0,    102,    'delivered', 'overdue', 'INV-3035', null,    null,         null,null,         null,         '2025-03-08', null,         null],
  ].forEach(row => insOrder.run(...row));

  // ── Order items ────────────────────────────────────────────────────────────
  const insOI = db.prepare(
    'INSERT INTO order_items (order_id,item_id,description,quantity,unit_cost,total_cost) VALUES (?,?,?,?,?,?)'
  );
  [
    ['IP3042','100 00001','Paracetamol',    10,  0.10,   1.00],
    ['IP3042','200 00004','Iodine tincture',20,  0.30,   6.00],
    ['IP3041','100 00004','Celebrex 100mg', 50, 10.00, 500.00],
    ['IP3040','400 00001','Vitamin C',      30,  1.20,  36.00],
  ].forEach(row => insOI.run(...row));

  console.log('✅  Database seeded with demo data');
}

module.exports = { getDb, initSchema, seedData };
