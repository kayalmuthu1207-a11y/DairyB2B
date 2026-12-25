const path = require('node:path');
require('dotenv').config({ path: [path.resolve('.env'), path.resolve('../../.env')], quiet: true });
const { spawnSync } = require('node:child_process');
if (process.argv[2] === 'preview-deploy') {
  if (process.env.VERCEL_ENV !== 'preview' ||
      process.env.VERCEL_GIT_COMMIT_REF !== 'fix/stabilize-marketplace' ||
      process.env.RUN_PREVIEW_MIGRATIONS !== 'true') process.exit(0);
  const pooled = process.env.POSTGRES_PRISMA_URL;
  const direct = process.env.POSTGRES_URL_NON_POOLING;
  if (!process.env.NEON_PROJECT_ID || !pooled || !direct) {
    throw new Error('The feature Preview requires a connected Neon pooled and direct URL.');
  }
  const pooledUrl = new URL(pooled);
  const directUrl = new URL(direct);
  const normalizedHost = (host) => host.replace(/-pooler(?=\.)/, '');
  if (![pooledUrl, directUrl].every((url) => ['postgres:', 'postgresql:'].includes(url.protocol)) ||
      normalizedHost(pooledUrl.hostname) !== normalizedHost(directUrl.hostname) ||
      pooledUrl.pathname !== directUrl.pathname) {
    throw new Error('Preview pooled and direct connections must refer to the same Neon database.');
  }
  process.env.DATABASE_URL = direct;
  process.env.DIRECT_URL = direct;
  process.argv.splice(2, 1, 'migrate', 'deploy');
}
if (process.argv[2] === 'migrate' && process.env.DIRECT_URL) {
  process.env.DATABASE_URL = process.env.DIRECT_URL;
}
const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
