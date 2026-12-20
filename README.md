# DairyLink

This repository contains the initial workspace scaffold for the DairyLink portfolio MVP.

## Stack

- Frontend: React + TypeScript + Vite + Tailwind CSS
- Backend: NestJS + TypeScript + Prisma + PostgreSQL
- Auth: JWT with role and business/assignment guards
- Local database: Docker Compose

## Prerequisites

- Node.js 20+
- npm 10+
- Docker Desktop or Docker Engine

## Setup

1. Copy `.env.example` to `.env` and adjust values for local development.
2. Start PostgreSQL:
   npm run db:up
3. Install dependencies:
   npm install
4. Start the API:
   npm run dev:api
5. Start the web app:
   npm run dev:web

The API runs on http://localhost:3001 and the web app runs on http://localhost:5173.

## Phase status

The repository currently has:

- API health check at http://localhost:3001/api/health
- PostgreSQL/NestJS identity, business, location, staff, category, and admin endpoints
- React landing, registration, login, manufacturer, retailer, delivery, and admin routes
- A browser-persistent development demo for product, inventory, cart, order, payment, FEFO, and delivery workflows

See [Implementation status](docs/IMPLEMENTATION_STATUS.md) for the exact feature matrix.

## Notes

- No secrets are committed. Keep `.env` locally only.
- Payment processing, real logistics, and production compliance are intentionally left out of scope for the MVP.
- More business flows will be added in later implementation phases only after the approved documentation is unchanged.

## Production Security Configuration

When deploying `apps/api` behind HTTPS and a reverse proxy (Nginx, Caddy, ALB, Cloudflare):

- Set `NODE_ENV=production` and use distinct, high-entropy random values (`>= 32` characters) for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- Leave `COOKIE_SECURE=true` (automatic when `NODE_ENV=production`) and configure `CORS_ORIGIN` to the exact frontend origin.
- Set `TRUST_PROXY` to the exact proxy hop count (for example `TRUST_PROXY=1`), a preset (`loopback`, `linklocal`, `uniquelocal`), or trusted proxy IPs/CIDRs so rate limiting (`req.ip`) uses the verified client IP. Never set `TRUST_PROXY=true`.
- Serve the built frontend (`apps/web/dist`) with `/api/*` reverse-proxied same-origin to `apps/api` on `PORT`.

## Development demo accounts

Development/demo mode is enabled automatically for Vite development builds. It does not run in production builds.

| Role | Email | Password |
|---|---|---|
| Manufacturer owner | `manufacturer.owner@dairylink.demo` | `DemoPass123!` |
| Manufacturer staff | `manufacturer.staff@dairylink.demo` | `DemoPass123!` |
| Retailer owner | `retailer.owner@dairylink.demo` | `DemoPass123!` |
| Retailer staff | `retailer.staff@dairylink.demo` | `DemoPass123!` |
| Platform administrator | `admin@dairylink.demo` | `DemoPass123!` |

Demo data is stored in browser `localStorage` and is clearly labeled in the UI. It is not connected to real money or logistics. Set `VITE_DEMO_MODE=false` to disable the demo adapter.
