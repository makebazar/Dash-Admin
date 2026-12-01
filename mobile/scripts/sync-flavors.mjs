import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');
const mainConfigPath = path.join(mobileRoot, 'android', 'app', 'src', 'main', 'assets', 'capacitor.config.json');

const flavors = ['owner', 'employee'];

for (const flavor of flavors) {
  console.log(`\n[sync-flavors] Syncing flavor: ${flavor}`);
  execSync('npx cap sync android', {
    cwd: mobileRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DASHADMIN_APP_FLAVOR: flavor,
    },
  });

  const targetDir = path.join(mobileRoot, 'android', 'app', 'src', flavor, 'assets');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(mainConfigPath, path.join(targetDir, 'capacitor.config.json'));
  console.log(`[sync-flavors] Wrote ${path.relative(mobileRoot, path.join(targetDir, 'capacitor.config.json'))}`);
}

console.log('\n[sync-flavors] Done. Both owner and employee flavors are synced.');
