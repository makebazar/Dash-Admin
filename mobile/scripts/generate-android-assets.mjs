import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..');
const require = createRequire(path.join(repoRoot, 'package.json'));
const sharp = require('sharp');

const BOLT_PATH =
  'M594.872 170.667L299.552 558.507C278.019 586.784 298.188 627.429 333.725 627.429H458.574L428.359 848.817C422.148 894.315 481.489 917.869 508.516 880.749L749.408 549.863C769.974 521.621 749.812 482.128 714.873 482.128H591.352L616.78 208.653C622.241 149.948 630.826 122.148 594.872 170.667Z';

const FLAVORS = {
  owner: {
    bg: '#050816',
    bolt: '#FFFFFF',
  },
  employee: {
    bg: '#050816',
    bolt: '#38BDF8',
  },
};

const ICON_SIZES = [
  { dir: 'mipmap-mdpi', launcher: 48, foreground: 108 },
  { dir: 'mipmap-hdpi', launcher: 72, foreground: 162 },
  { dir: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
  { dir: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
  { dir: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
];

function makeFullIconSvg(bg, bolt, rounded = false) {
  const radius = rounded ? 512 : 220;
  return Buffer.from(`
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <rect width="1024" height="1024" rx="${radius}" fill="${bg}"/>
  <path d="${BOLT_PATH}" fill="${bolt}"/>
</svg>`);
}

function makeForegroundSvg(bolt) {
  // Adaptive icon safe zone is centered 66% of 108dp canvas
  return Buffer.from(`
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <g transform="translate(174 174) scale(0.66)">
    <path d="${BOLT_PATH}" fill="${bolt}"/>
  </g>
</svg>`);
}

function makeSplashSvg(bg, bolt) {
  return Buffer.from(`
<svg width="1080" height="1920" viewBox="0 0 1080 1920" xmlns="http://www.w3.org/2000/svg">
  <rect width="1080" height="1920" fill="${bg}"/>
  <g transform="translate(360 780) scale(0.35)">
    <path d="${BOLT_PATH}" fill="${bolt}"/>
  </g>
</svg>`);
}

async function generateFlavor(flavor, { bg, bolt }) {
  const resRoot = path.join(mobileRoot, 'android', 'app', 'src', flavor, 'res');

  const fullSvg = makeFullIconSvg(bg, bolt, false);
  const roundSvg = makeFullIconSvg(bg, bolt, true);
  const fgSvg = makeForegroundSvg(bolt);

  for (const { dir, launcher, foreground } of ICON_SIZES) {
    const outDir = path.join(resRoot, dir);
    fs.mkdirSync(outDir, { recursive: true });

    await sharp(fullSvg).resize(launcher, launcher).png().toFile(path.join(outDir, 'ic_launcher.png'));
    await sharp(roundSvg).resize(launcher, launcher).png().toFile(path.join(outDir, 'ic_launcher_round.png'));
    await sharp(fgSvg).resize(foreground, foreground).png().toFile(path.join(outDir, 'ic_launcher_foreground.png'));
  }

  const valuesDir = path.join(resRoot, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${bg}</color>\n</resources>\n`
  );

  const drawableDir = path.join(resRoot, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  await sharp(makeSplashSvg(bg, bolt)).png().toFile(path.join(drawableDir, 'splash.png'));

  console.log(`[generate-android-assets] Generated icons & splash for flavor: ${flavor}`);
}

for (const [flavor, palette] of Object.entries(FLAVORS)) {
  await generateFlavor(flavor, palette);
}
