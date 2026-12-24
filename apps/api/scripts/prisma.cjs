const path = require('node:path');
require('dotenv').config({ path: [path.resolve('.env'), path.resolve('../../.env')], quiet: true });
const { spawnSync } = require('node:child_process');
if (process.argv[2] === 'migrate' && process.env.DIRECT_URL) {
  process.env.DATABASE_URL = process.env.DIRECT_URL;
}
const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
