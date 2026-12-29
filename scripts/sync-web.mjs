#!/usr/bin/env node
/**
 * Copies the StudyFlow web app (HTML, CSS and JavaScript) from the sibling
 * ../studyflow source project into this Capacitor project's www/ folder.
 * The source project is only ever read, never written to.
 *
 * Usage:
 *   node scripts/sync-web.mjs                 copy source -> www, write lock file
 *   node scripts/sync-web.mjs --check         verify www + lock (source optional)
 *   node scripts/sync-web.mjs --ci            copy when source exists, else verify
 *   node scripts/sync-web.mjs --source <dir>  override the source project folder
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SOURCE = resolve(ROOT, '..', 'studyflow');
const WEB_DIR = join(ROOT, 'www');
const LOCK_FILE = join(ROOT, 'web-assets.lock.json');

/** Every runtime file the Android WebView needs. Paths are relative to the web root. */
export const WEB_FILES = Object.freeze([
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/logic.js',
]);

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const optionValue = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

const checkOnly = hasFlag('--check');
const ciMode = hasFlag('--ci');
const sourceDir = resolve(optionValue('--source') || DEFAULT_SOURCE);
const sourceAvailable = existsSync(join(sourceDir, 'index.html'));

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

function readWebFile(baseDir, relativePath) {
  const fullPath = join(baseDir, relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing required web asset: ${relative(baseDir, fullPath)}`);
  }
  return readFileSync(fullPath);
}

function describe(buffer) {
  return { bytes: buffer.length, sha256: sha256(buffer) };
}

/** Structural checks so a bad copy cannot silently produce a broken APK. */
function validateWebRoot(baseDir, label) {
  const index = readWebFile(baseDir, 'index.html').toString('utf8');
  const app = readWebFile(baseDir, 'js/app.js').toString('utf8');
  const logic = readWebFile(baseDir, 'js/logic.js').toString('utf8');
  const css = readWebFile(baseDir, 'css/styles.css').toString('utf8');

  if (!/<link\s+rel="stylesheet"\s+href="css\/styles\.css"\s*\/?>/.test(index)) {
    throw new Error(`${label}: index.html does not link css/styles.css`);
  }
  if (!/<script\s+type="module"\s+src="js\/app\.js"\s*><\/script>/.test(index)) {
    throw new Error(`${label}: index.html does not load js/app.js as a module`);
  }
  if (!/from\s+['"]\.\/logic\.js['"]/.test(app)) {
    throw new Error(`${label}: js/app.js does not import ./logic.js`);
  }
  if (
    !/export\s+function\s+parseStoredState/.test(logic) ||
    !/export\s+function\s+loadState/.test(logic) ||
    !/export\s+function\s+addTask/.test(logic)
  ) {
    throw new Error(`${label}: js/logic.js is missing expected exports`);
  }
  if (!/\.glass[\s,{]/.test(css)) {
    throw new Error(`${label}: css/styles.css does not look like the StudyFlow stylesheet`);
  }
  // The app is fully local: no remote scripts, styles, fonts or API calls.
  if (/<(?:script|link|img)[^>]+(?:src|href)=["']https?:\/\//i.test(index)) {
    throw new Error(`${label}: index.html references a remote asset`);
  }
}

function buildLock(sourceBuffers) {
  const files = {};
  for (const relativePath of [...WEB_FILES].sort()) {
    files[relativePath] = describe(sourceBuffers[relativePath]);
  }
  return {
    description:
      'SHA-256 manifest of the StudyFlow web files copied into www/. Written by scripts/sync-web.mjs.',
    source: 'studyflow',
    files,
  };
}

function readLock() {
  if (!existsSync(LOCK_FILE)) {
    throw new Error('web-assets.lock.json is missing. Run `pnpm run sync:web` first.');
  }
  return JSON.parse(readFileSync(LOCK_FILE, 'utf8'));
}

function verifyAgainstLock() {
  const lock = readLock();
  let ok = true;
  for (const relativePath of WEB_FILES) {
    const expected = lock.files?.[relativePath];
    const buffer = readWebFile(WEB_DIR, relativePath);
    const actual = describe(buffer);
    if (!expected || expected.sha256 !== actual.sha256) {
      ok = false;
      console.error(`Mismatch: www/${relativePath} does not match web-assets.lock.json`);
    }
  }
  return ok;
}

function compareSourceToWww(sourceBuffers) {
  let ok = true;
  for (const relativePath of WEB_FILES) {
    const wwwPath = join(WEB_DIR, relativePath);
    if (!existsSync(wwwPath)) {
      ok = false;
      console.error(`Missing: www/${relativePath}`);
      continue;
    }
    if (sha256(readFileSync(wwwPath)) !== sha256(sourceBuffers[relativePath])) {
      ok = false;
      console.error(`Out of date: www/${relativePath} differs from the studyflow source copy`);
    }
  }
  return ok;
}

function syncFromSource() {
  const buffers = {};
  for (const relativePath of WEB_FILES) {
    buffers[relativePath] = readWebFile(sourceDir, relativePath);
  }
  validateWebRoot(sourceDir, 'source');

  for (const relativePath of WEB_FILES) {
    const destination = join(WEB_DIR, relativePath);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(sourceDir, relativePath), destination);
  }
  validateWebRoot(WEB_DIR, 'www');
  writeFileSync(LOCK_FILE, `${JSON.stringify(buildLock(buffers), null, 2)}\n`, 'utf8');

  for (const relativePath of WEB_FILES) {
    const { bytes } = describe(buffers[relativePath]);
    console.log(`synced  www/${relativePath}  (${(bytes / 1024).toFixed(1)} KB)`);
  }
  console.log(`Source: ${sourceDir}`);
}

function run() {
  const wantSync = !checkOnly && (!ciMode || sourceAvailable);

  if (wantSync) {
    if (!sourceAvailable) {
      throw new Error(
        `StudyFlow web source not found at ${sourceDir}. ` +
          'Pass --source <path> to point at your studyflow folder.',
      );
    }
    syncFromSource();
    return;
  }

  if (ciMode && sourceAvailable) {
    syncFromSource();
    return;
  }

  // Verification mode. If the original sibling folder is present, require an
  // exact match with it; otherwise fall back to the committed www/ snapshot.
  let ok = true;
  if (sourceAvailable) {
    const buffers = {};
    for (const relativePath of WEB_FILES) {
      buffers[relativePath] = readWebFile(sourceDir, relativePath);
    }
    validateWebRoot(sourceDir, 'source');
    ok = compareSourceToWww(buffers) && ok;
  } else {
    console.log(`Web source not present at ${sourceDir}; validating the committed www/ snapshot.`);
  }
  validateWebRoot(WEB_DIR, 'www');
  ok = verifyAgainstLock() && ok;

  if (!ok) {
    console.error('Web assets are out of sync. Run `pnpm run sync:web` from the project that has studyflow next to it.');
    process.exit(1);
  }
  console.log(
    `www/ is up to date (${WEB_FILES.length} files, checked against ` +
      `${sourceAvailable ? 'the web source and ' : ''}web-assets.lock.json).`,
  );
}

try {
  run();
} catch (error) {
  console.error(`sync-web: ${error.message}`);
  process.exit(1);
}
