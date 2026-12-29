# XandipAuth — Multi-App Authentication & Licensing System

A production-ready, full-stack multi-app authentication and licensing control plane built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **PostgreSQL** (`pg`).

Designed for one-click deployment to **Vercel Serverless** with any hosted PostgreSQL database (Neon, Supabase, Vercel Postgres, or self-hosted Postgres).

---

## Required Environment Variables (Vercel Deployment)

Set these **3 core environment variables** in your Vercel Project Settings (plus `JWT_SECRET` for persistent signed sessions across serverless cold starts):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | PostgreSQL connection string (e.g., `postgresql://user:pass@host/dbname?sslmode=require`). SSL is enabled automatically for non-localhost hosts. |
| `ADMIN_USERNAME` | **Yes** | Administrator username for `/login` (defaults to `admin` with a warning banner until configured). |
| `ADMIN_PASSWORD` | **Yes** | Administrator password for `/login` (defaults to `admin123` with a warning banner until configured). |
| `JWT_SECRET` | Recommended | Random 32+ byte secret used to sign HTTP-only admin session cookies via `jose`. If omitted, an ephemeral runtime secret is generated and a warning banner is displayed. |

Generate a strong `JWT_SECRET` locally:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Database Setup (Automatic)

No Prisma migrations or CLI steps are required. Tables (`apps`, `licenses`, `users`, `logs`) and indexes are created automatically via `CREATE TABLE IF NOT EXISTS`:

1. Deploy the app to Vercel (or run `npm run dev` locally with `.env.local`).
2. Click **Initialize Database** on the Admin Login page (or call `POST /api/setup`).
3. Verify connection and table status via `GET /api/setup`.

---

## Public Client REST API (`/api/v1/*`)

All endpoints accept JSON payloads and include CORS headers + `OPTIONS` preflight support.

- `POST /api/v1/init` — `{ app_id, app_secret, version }`
- `POST /api/v1/register` — `{ app_id, app_secret, username, password, license_key, device_id }`
- `POST /api/v1/login` — `{ app_id, app_secret, username, password, device_id }`
- `POST /api/v1/license` — `{ app_id, app_secret, license_key, device_id }`

Ready-to-copy client integration snippets for **Python**, **C# (.NET)**, **C++ (Windows WinHTTP)**, and **Android (Kotlin + OkHttp)** are generated live inside the **Integration** tab of the dashboard.

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
