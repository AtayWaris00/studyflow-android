#!/usr/bin/env node
/**
 * Optional brand-asset generator. The generated PNG/XML files are committed,
 * so CI does not need to run this. Requires ImageMagick 7 (`magick`) locally.
 *
 *   node scripts/generate-assets.mjs
 *
 * It writes the StudyFlow launcher icons (legacy + adaptive vector layers),
 * monochrome themed-icon layer, Android 12 splash icon reference and the
 * legacy splash screen bitmaps for every density/aspect ratio.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res');
const RESOURCES = join(ROOT, 'resources');
const TMP = join(RESOURCES, '.tmp');
const MAGICK = process.env.MAGICK || 'magick';

// Same open-book mark as the StudyFlow favicon, expressed in a 64-unit box.
const BOOK_64 =
  'M16 20h12a6 6 0 0 1 6 6v20H22a6 6 0 0 1-6-6V20zm20 2h12v18a6 6 0 0 1-6 6H30V28a6 6 0 0 1 6-6z';

const LEGACY_DENSITIES = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

const SPLASHES = [
  ['drawable/splash.png', 480, 320],
  ['drawable-land-mdpi/splash.png', 480, 320],
  ['drawable-land-hdpi/splash.png', 800, 480],
  ['drawable-land-xhdpi/splash.png', 1280, 720],
  ['drawable-land-xxhdpi/splash.png', 1600, 960],
  ['drawable-land-xxxhdpi/splash.png', 1920, 1280],
  ['drawable-port-mdpi/splash.png', 320, 480],
  ['drawable-port-hdpi/splash.png', 480, 800],
  ['drawable-port-xhdpi/splash.png', 720, 1280],
  ['drawable-port-xxhdpi/splash.png', 960, 1600],
  ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
];

const gradientDefs = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8b5cf6"/>
    <stop offset="0.52" stop-color="#6366f1"/>
    <stop offset="1" stop-color="#06b6d4"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.22" cy="0.16" r="0.85">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.34"/>
    <stop offset="0.55" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="shade" cx="0.88" cy="0.96" r="0.8">
    <stop offset="0" stop-color="#1e1b4b" stop-opacity="0.3"/>
    <stop offset="0.7" stop-color="#1e1b4b" stop-opacity="0"/>
  </radialGradient>`;

// Book is 36 x 26 units in a 64 box. Scale it so it sits centred at ~55% of the canvas.
const iconBook = (scale) => {
  const tx = 512 - 32 * scale;
  const ty = 512 - 33 * scale;
  return `
  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale})">
    <path d="${BOOK_64}" transform="translate(0 1.4)" fill="#0b1024" fill-opacity="0.18"/>
    <path d="${BOOK_64}" fill="#ffffff" fill-opacity="0.96"/>
  </g>`;
};

const iconSvg = (width, round = false) => {
  const base = round
    ? '<circle cx="512" cy="512" r="512" fill="url(#bg)"/>'
    : '<rect width="1024" height="1024" rx="232" fill="url(#bg)"/>';
  const overlay = round
    ? '<circle cx="512" cy="512" r="512"'
    : '<rect width="1024" height="1024" rx="232"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 1024 1024">
  <defs>${gradientDefs}</defs>
  ${base}
  ${overlay} fill="url(#glow)"/>
  ${overlay} fill="url(#shade)"/>
  ${iconBook(15.556)}
</svg>`;
};

const splashSvg = (width, height) => {
  const min = Math.min(width, height);
  const mark = min * 0.27;
  const cx = width / 2;
  const cy = height * (width > height ? 0.43 : 0.46);
  const wordSize = mark * 0.35;
  const subSize = mark * 0.128;
  const wordY = cy + mark / 2 + wordSize * 1.08;
  const subY = wordY + subSize * 1.7;
  const markScale = mark / 1024;
  const tx = cx - mark / 2;
  const ty = cy - mark / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="splashBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#070b17"/>
      <stop offset="1" stop-color="#04060e"/>
    </linearGradient>
    ${gradientDefs}
    <radialGradient id="orbViolet" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#6d3df5" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#6d3df5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbCyan" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#0891b2" stop-opacity="0.36"/>
      <stop offset="1" stop-color="#0891b2" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbRose" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#be185d" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#be185d" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#splashBg)"/>
  <circle cx="${(width * 0.14).toFixed(1)}" cy="${(height * 0.14).toFixed(1)}" r="${(min * 0.7).toFixed(1)}" fill="url(#orbViolet)"/>
  <circle cx="${(width * 0.88).toFixed(1)}" cy="${(height * 0.76).toFixed(1)}" r="${(min * 0.62).toFixed(1)}" fill="url(#orbCyan)"/>
  <circle cx="${(width * 0.12).toFixed(1)}" cy="${(height * 0.9).toFixed(1)}" r="${(min * 0.55).toFixed(1)}" fill="url(#orbRose)"/>

  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${markScale.toFixed(6)})">
    <rect x="28" y="40" width="968" height="968" rx="220" fill="#000000" fill-opacity="0.28"/>
    <rect width="1024" height="1024" rx="232" fill="url(#bg)"/>
    <rect width="1024" height="1024" rx="232" fill="url(#glow)"/>
    <rect width="1024" height="1024" rx="232" fill="url(#shade)"/>
    ${iconBook(15.556)}
  </g>

  <text x="${cx}" y="${wordY.toFixed(1)}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${wordSize.toFixed(1)}" font-weight="700" letter-spacing="-1.5" fill="#f6f7ff">StudyFlow</text>
  <text x="${cx}" y="${subY.toFixed(1)}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${subSize.toFixed(1)}" font-weight="400" letter-spacing="${(subSize * 0.08).toFixed(2)}" fill="#95a2c0">Class 12 · Daily discipline</text>
</svg>`;
};

/* ------------------------- Android vector layers ------------------------- */

// Adaptive foreground: 108x108, book scaled by 1.45 and centred in the
// 66x66 safe zone so circular, squircle and rounded-square masks all keep
// the whole mark visible. Book centre is (32, 33) in the 64-unit source box.
const foregroundVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="1.45"
        android:scaleY="1.45"
        android:translateX="7.6"
        android:translateY="6.15">
        <group
            android:translateX="0.45"
            android:translateY="0.9">
            <path
                android:fillColor="#0B1024"
                android:fillAlpha="0.2"
                android:pathData="${BOOK_64}" />
        </group>
        <path
            android:fillColor="#FFFFFF"
            android:fillAlpha="0.96"
            android:pathData="${BOOK_64}" />
    </group>
</vector>
`;

const monochromeVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="1.45"
        android:scaleY="1.45"
        android:translateX="7.6"
        android:translateY="6.15">
        <path
            android:fillColor="#FFFFFFFF"
            android:pathData="${BOOK_64}" />
    </group>
</vector>
`;

const backgroundVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:endX="108"
                android:endY="108"
                android:startX="0"
                android:startY="0"
                android:type="linear">
                <item android:color="#8B5CF6" android:offset="0" />
                <item android:color="#6366F1" android:offset="0.52" />
                <item android:color="#06B6D4" android:offset="1" />
            </gradient>
        </aapt:attr>
    </path>
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:centerX="24"
                android:centerY="17"
                android:gradientRadius="92"
                android:type="radial">
                <item android:color="#55FFFFFF" android:offset="0" />
                <item android:color="#00FFFFFF" android:offset="1" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
`;

const adaptiveIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;

/* --------------------------------- Render -------------------------------- */

function magick(args) {
  const result = spawnSync(MAGICK, args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`magick failed (${args.join(' ')}): ${result.stderr || result.stdout}`);
  }
}

function render(svg, width, height, relativeOutput, { transparent = false } = {}) {
  const name = relativeOutput.replace(/[\\/]/g, '_');
  const svgPath = join(TMP, `${name}.svg`);
  const output = join(RES, relativeOutput);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(svgPath, svg, 'utf8');
  const args = [svgPath];
  if (transparent) args.push('-background', 'none');
  args.push('-strip', `PNG32:${output}`);
  magick(args);
  console.log(`rendered ${relativeOutput} (${width}x${height})`);
}

function main() {
  mkdirSync(RESOURCES, { recursive: true });
  mkdirSync(TMP, { recursive: true });

  // Human-readable SVG masters kept alongside the Android res folders.
  writeFileSync(join(RESOURCES, 'icon.svg'), iconSvg(1024, false), 'utf8');
  writeFileSync(join(RESOURCES, 'icon-round.svg'), iconSvg(1024, true), 'utf8');
  console.log('wrote resources/icon.svg and resources/icon-round.svg');

  // Legacy launcher icons (used on API 26+ mostly as fallback / store listing).
  for (const [density, size] of LEGACY_DENSITIES) {
    render(iconSvg(size, false), size, size, `mipmap-${density}/ic_launcher.png`, { transparent: true });
    render(iconSvg(size, true), size, size, `mipmap-${density}/ic_launcher_round.png`, { transparent: true });
  }

  for (const [density] of LEGACY_DENSITIES) {
    rmSync(join(RES, `mipmap-${density}/ic_launcher_foreground.png`), { force: true });
  }
  rmSync(join(RES, 'drawable-v24/ic_launcher_foreground.xml'), { force: true });
  rmSync(join(RES, 'values/ic_launcher_background.xml'), { force: true });

  // Adaptive icon vector layers (API 26+).
  writeFileSync(join(RES, 'drawable/ic_launcher_background.xml'), backgroundVector, 'utf8');
  writeFileSync(join(RES, 'drawable/ic_launcher_foreground.xml'), foregroundVector, 'utf8');
  writeFileSync(join(RES, 'drawable/ic_launcher_monochrome.xml'), monochromeVector, 'utf8');
  writeFileSync(join(RES, 'mipmap-anydpi-v26/ic_launcher.xml'), adaptiveIcon, 'utf8');
  writeFileSync(join(RES, 'mipmap-anydpi-v26/ic_launcher_round.xml'), adaptiveIcon, 'utf8');
  console.log('wrote adaptive icon vector layers');

  // Legacy splash bitmaps, generated per size so portrait/landscape tablets
  // stay sharp without stretching the mark or wordmark.
  for (const [relativeOutput, width, height] of SPLASHES) {
    render(splashSvg(width, height), width, height, relativeOutput);
  }

  writeFileSync(
    join(RES, 'values/colors.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#8B5CF6</color>
    <color name="colorPrimaryDark">#060913</color>
    <color name="colorAccent">#22D3EE</color>
    <color name="app_background">#060913</color>
    <color name="splash_background">#060913</color>
    <color name="ic_launcher_background">#6366F1</color>
</resources>
`,
    'utf8',
  );
  console.log('wrote values/colors.xml');
}

try {
  main();
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
