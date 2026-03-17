require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { initSchema, seedData } = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ────────────────────────────────────────────────────────────────
// FRONTEND_URL can be a comma-separated list, e.g.:
//   https://your-app.netlify.app,http://localhost:5173
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map(o => o.trim());

app.use(cors({
  origin: (origin, cb) => {
    // Allow requests with no origin (e.g. curl, Postman) or matching origins
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: origin '${origin}' not allowed`));
  },
  credentials: true,
}));
app.use(express.json());

// ── Database bootstrap ────────────────────────────────────────────────────────
initSchema();
seedData();

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth',      require('./routes/auth'));
app.use('/api/catalogue', require('./routes/catalogue'));
app.use('/api/orders',    require('./routes/orders'));
app.use('/api/invoices',  require('./routes/invoices'));
app.use('/api/merchants', require('./routes/merchants'));
app.use('/api/users',     require('./routes/users'));
app.use('/api/reports',   require('./routes/reports'));
app.use('/api/dashboard', require('./routes/dashboard'));

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) =>
  res.json({ status: 'ok', service: 'IPOS-SA', version: '1.0.0' })
);

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀  IPOS-SA Backend running at http://localhost:${PORT}`);
  console.log(`    Health:  GET  http://localhost:${PORT}/api/health\n`);
});
