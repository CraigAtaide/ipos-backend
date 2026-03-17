# IPOS-SA — InfoPharma Server Application

Full-stack prototype: **React + Vite** frontend · **Node.js / Express + SQLite** backend.

---

## Quick Start

### 1 — Backend

```bash
cd ipos-backend
cp .env.example .env          # edit JWT_SECRET if you like
npm install
npm run dev                   # starts on http://localhost:3001
```

On first run the SQLite database (`ipos.db`) is created and seeded with demo data automatically.

### 2 — Frontend

```bash
cd <your-vite-project>
# Copy the two additions from ipos-frontend-additions/
cp ipos-frontend-additions/.env               .env
cp -r ipos-frontend-additions/src/api         src/api
cp ipos-frontend-additions/src/context/AuthContext.jsx   src/context/AuthContext.jsx

npm run dev                   # starts on http://localhost:5173
```

---

## Folder Structure

```
ipos-backend/
├── server.js            ← Express entry point
├── db.js                ← SQLite schema + seed data
├── middleware/
│   └── auth.js          ← JWT verify + role guard
├── routes/
│   ├── auth.js          ← POST /api/auth/login
│   ├── catalogue.js     ← GET/POST/PUT/DELETE /api/catalogue
│   ├── orders.js        ← Full order lifecycle
│   ├── invoices.js      ← Invoice list + detail
│   ├── merchants.js     ← Merchant account CRUD + status
│   ├── users.js         ← System user management
│   ├── reports.js       ← All five report types
│   └── dashboard.js     ← KPI stats for dashboard
├── .env.example
└── package.json

ipos-frontend-additions/
├── .env                 ← VITE_API_URL=http://localhost:3001/api
└── src/
    ├── api/
    │   ├── client.js    ← Typed fetch wrapper for every endpoint
    │   └── useApi.js    ← React hook: loading/error/data state
    └── context/
        └── AuthContext.jsx  ← Replaces hardcoded auth with real JWT login
```

---

## API Reference

All endpoints require `Authorization: Bearer <token>` except `/api/auth/login`.

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| POST | `/api/auth/login` | — | Returns JWT token |
| GET | `/api/dashboard` | all | KPI stats, recent orders, alerts |
| GET | `/api/catalogue` | all | List active catalogue items |
| GET | `/api/catalogue/low-stock` | all | Items below stock limit |
| POST | `/api/catalogue` | admin | Add catalogue item |
| PUT | `/api/catalogue/:id` | admin | Update item |
| DELETE | `/api/catalogue/:id` | admin | Soft-delete item |
| POST | `/api/catalogue/:id/restock` | admin/manager | Add stock |
| GET | `/api/orders` | all* | List orders (\*merchants see own only) |
| POST | `/api/orders` | all | Place new order |
| PUT | `/api/orders/:id/status` | admin/manager | Update status |
| POST | `/api/orders/:id/dispatch` | admin/manager | Record dispatch |
| POST | `/api/orders/:id/payment` | admin/manager | Record payment |
| GET | `/api/invoices` | all* | List invoices |
| GET | `/api/invoices/:id` | all* | Invoice detail |
| GET | `/api/merchants` | admin/manager | List all merchants |
| POST | `/api/merchants` | admin | Create merchant |
| PUT | `/api/merchants/:id` | admin/manager | Update merchant |
| PUT | `/api/merchants/:id/status` | admin/manager | Change account status |
| GET | `/api/users` | admin | List system users |
| POST | `/api/users` | admin | Create user |
| DELETE | `/api/users/:id` | admin | Remove user |
| GET | `/api/reports/turnover` | admin/manager | Turnover report |
| GET | `/api/reports/merchant-summary` | admin/manager | Merchant summary |
| GET | `/api/reports/merchant-detailed` | admin/manager | Merchant detailed |
| GET | `/api/reports/stock-turnover` | admin/manager | Stock turnover |
| GET | `/api/reports/invoices` | admin/manager | Invoice report |

---

## Demo Credentials

| Role | Username | Password |
|------|----------|----------|
| Administrator | `admin` | `admin123` |
| Manager | `manager` | `manager123` |
| Merchant | `merchant` | `merchant123` |

---

## Frontend Integration — Step by Step

### Step 1 — Wire AuthContext

In your `src/main.jsx` (or wherever you wrap the app), make sure `AuthProvider` is imported from the new file:

```jsx
// src/main.jsx
import { AuthProvider } from './context/AuthContext';
// ... rest unchanged
```

### Step 2 — Use `useApi` to replace hardcoded data

**Before (hardcoded):**
```jsx
const [items, setItems] = useState(hardcodedCatalogueItems);
```

**After (live API):**
```jsx
import { useApi }    from '../api/useApi';
import { api }       from '../api/client';

const { data: items, loading, error, refresh } = useApi(api.catalogue.list);
```

### Step 3 — Imperative calls (forms / buttons)

```jsx
const { call, loading } = useApi();

async function handleSave() {
  try {
    await call(() => api.catalogue.create(formData));
    refresh();   // re-fetch the list
  } catch (err) {
    setFormError(err.message);
  }
}
```

### Step 4 — Replace each hardcoded dataset

| Component | Replace with |
|-----------|-------------|
| Dashboard stats | `useApi(api.dashboard.get)` |
| Catalogue list | `useApi(api.catalogue.list)` |
| Low Stock page | `useApi(api.catalogue.lowStock)` |
| Orders list | `useApi(() => api.orders.list({ status: filter }), [filter])` |
| Invoices list | `useApi(api.invoices.list)` |
| Merchant accounts | `useApi(api.merchants.list)` |
| User management | `useApi(api.users.list)` |
| Turnover report | `useApi(() => api.reports.turnover(start, end), [start, end, generate])` |

---

## Cross-Subsystem Integration (IPOS-CA & IPOS-PU)

Per the brief, IPOS-CA and IPOS-PU need to access IPOS-SA data. The recommended approach is **shared database tables**:

- IPOS-CA reads `catalogue_items` and `orders` from the same SQLite file, or via the REST API.
- IPOS-PU reads `catalogue_items` for the merchant's stock and writes `orders` when a public purchase completes.

Both subsystems can import `ipos-frontend-additions/src/api/client.js` and point `VITE_API_URL` at the IPOS-SA backend.

---

## Notes

- SQLite file is `ipos-backend/ipos.db` — delete it to reset all data and re-seed.
- For production, swap SQLite for PostgreSQL/MySQL and set `JWT_SECRET` to a long random string.
- The `payment_overdue_days` field should be updated by a scheduled job (cron) in production; for the prototype it is set manually via the merchant status endpoint.
