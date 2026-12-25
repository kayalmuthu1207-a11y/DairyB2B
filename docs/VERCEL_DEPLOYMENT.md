# Vercel deployment preparation

## Projects and settings

Use two projects connected to this repository, with Node.js 24.x and the npm workspace lockfile. Enable source files outside each root directory. Select the same region as PostgreSQL for the API where possible.

| Setting | Web | API |
| --- | --- | --- |
| Root directory | `apps/web` | `apps/api` |
| Framework | Vite | NestJS |
| Install command | `cd ../.. && npm ci` | `cd ../.. && npm ci` |
| Build command | `npm run build` | Framework default |
| Output directory | `dist` | Framework default |

The root postinstall script generates Prisma Client on the build host. Vercel builds on Linux, so Prisma selects its Linux native engine. Use the Node runtime for NestJS and Argon2. Verify the generated engine and native Argon2 binary in a Preview deployment.

Before publishing the frontend, replace `https://YOUR-API-DOMAIN.invalid` in `apps/web/vercel.json` with the actual HTTPS API project origin. The placeholder deliberately cannot reach a real service. The `/api` rewrite keeps browser authentication same-origin. The second rewrite supports SPA deep links. A fixed backend origin also means preview deployments need a separate configuration or project when testing against a preview API.

## Environment variables

Set these in the API project for each environment. Use different database credentials and JWT secrets for Preview and Production.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Hosted pooled PostgreSQL URL with TLS and `schema=public` |
| `DIRECT_URL` | Direct PostgreSQL URL with TLS for migration commands |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two distinct high-entropy secrets, each at least 32 characters |
| `CORS_ORIGIN` | Exact frontend HTTPS origin, without trailing slash |
| `APP_BASE_URL` | Frontend HTTPS origin for email links |
| `INITIAL_ADMIN_EMAIL` | Dedicated administrator email |
| `INITIAL_ADMIN_PASSWORD` | Strong unique password, at least 16 characters |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAME_SITE` | `lax` for the same-origin rewrite |
| `MAILER_MODE` | `smtp` for real email, `disabled` only when email is intentionally unavailable |
| `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | SMTP provider settings when enabled |

`PORT` is optional and defaults to 3001. Respect a port provided by the platform. `TRUST_PROXY` defaults to false. On Vercel, the rate limiter uses the platform's `x-vercel-forwarded-for` header when it contains a valid IP. Otherwise it uses `req.ip`. Vercel can overwrite forwarded headers at a second proxy, so verify per-client limits in Preview before release. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

Set `VITE_DEMO_MODE=false` for the web project. No secrets belong in `VITE_*` variables. Demo mode is also disabled in production builds.

Generate each JWT secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and store it directly in the Vercel dashboard. Never commit `.env` files.

## Database and release sequence

1. Provision hosted PostgreSQL and a separate Preview database. Obtain pooled and direct connection strings from the provider. Use TLS. For Prisma 5 with a transaction pooler, follow the provider's guidance on `pgbouncer=true` and a small `connection_limit` such as 3 per function instance.
2. Supply `DATABASE_URL` and `DIRECT_URL` to a trusted administrative shell or CI job. Run `npm ci`, then `npm run prisma:generate --workspace apps/api` and `npm run prisma:deploy --workspace apps/api`. The migration wrapper uses `DIRECT_URL` when set. The API uses `DATABASE_URL` at runtime. Do not run development seeds on production.
3. If migrating existing files, first back up the database and local `apps/api/uploads` directory. With the intended database configured, run `npm run storage:import-legacy --workspace apps/api` for a dry run. Set `LEGACY_UPLOAD_DIR` to the absolute upload root if needed. After reviewing the result, add `-- --apply` to copy files into PostgreSQL. Missing or invalid files cause a nonzero exit. Source files are retained.
4. Import the API project first, configure its environment and deploy a Preview. Verify `/api/health` and function logs. The initial admin is created if the email is absent; an existing user is never promoted automatically.
5. Configure the frontend rewrite for that API origin, import the web project and deploy a Preview. Set the API's `CORS_ORIGIN` and `APP_BASE_URL` to the actual frontend origin and redeploy the API if necessary.
6. Test login, refresh, logout, registration, SMTP links, private uploads and downloads, business approval, catalog, checkout, allocation, delivery, cancellation and simulated refunds. Check cross-user document access and rate limiting across instances.
7. Apply production migrations using the direct connection before releasing the corresponding API. Set production domains and repeat smoke tests. Keep migrations backward compatible with the currently running version.

## Storage and operational limits

Private document bytes are stored in PostgreSQL with access checks on the existing download routes. Existing local files remain readable on local installations; import them before moving to Vercel. Files over 2 MB use authenticated 512 KB chunks, up to the existing 5 MB limit. Upload sessions expire after 15 minutes and are cleaned up on subsequent session creation. Downloads are streamed. Database storage and backup costs grow with file volume, so consider private object storage for a larger production workload.

Payment and delivery operations remain simulated. Real payment processing and logistics integrations are outside this deployment. Vercel Preview and production runtime behavior, SMTP delivery, native binaries and proxy cookie forwarding must be verified on the platform before public release.
