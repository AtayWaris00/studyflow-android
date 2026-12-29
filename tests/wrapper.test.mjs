/**
 * Capacitor/Android wrapper checks:
 *  - www/ exactly mirrors the audited StudyFlow web app (lock file + source)
 *  - capacitor.config.json, AndroidManifest.xml, strings and Gradle config
 *    carry the right app id/name/SDK levels
 *  - launcher icons, adaptive icon layers and splash screens are present
 *  - the GitHub Actions workflow exists, parses as YAML and keeps the key steps
 *  - the packaged www/index.html boots in a Capacitor-like WebView context
 *    (https://localhost origin, injected window.Capacitor) and localStorage
 *    survives a relaunch
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { parse as parseYaml } from 'yaml';

import { STORAGE_KEY, toDateKey } from '../www/js/logic.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'www');
const ANDROID = join(ROOT, 'android');
const RES = join(ANDROID, 'app', 'src', 'main', 'res');
const APP_ID = 'com.studyflow.app';
const read = (relativePath) => readFileSync(join(ROOT, relativePath), 'utf8');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

/* ------------------------------------------------------------------ */
/* Web assets                                                          */
/* ------------------------------------------------------------------ */

test('www/ is byte-identical to web-assets.lock.json and the original project when present', () => {
  const lock = JSON.parse(read('web-assets.lock.json'));
  const expectedFiles = ['css/styles.css', 'index.html', 'js/app.js', 'js/logic.js'];
  assert.deepEqual(Object.keys(lock.files).sort(), expectedFiles);

  for (const relativePath of expectedFiles) {
    const wwwBuffer = readFileSync(join(WEB, relativePath));
    const meta = lock.files[relativePath];
    assert.equal(wwwBuffer.length, meta.bytes, `www/${relativePath} size`);
    assert.equal(sha256(wwwBuffer), meta.sha256, `www/${relativePath} sha256`);

    const sourcePath = join(ROOT, '..', 'study-tracker', relativePath);
    if (existsSync(sourcePath)) {
      assert.equal(
        sha256(readFileSync(sourcePath)),
        meta.sha256,
        `original study-tracker/${relativePath} should still match the packaged copy`,
      );
    }
  }
});

test('the packaged web app needs no network requests', () => {
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const css = readFileSync(join(WEB, 'css/styles.css'), 'utf8');
  const app = readFileSync(join(WEB, 'js/app.js'), 'utf8');

  assert.match(html, /<link rel="stylesheet" href="css\/styles\.css">/);
  assert.match(html, /<script type="module" src="js\/app\.js"><\/script>/);
  assert.doesNotMatch(html, /<(?:script|link|img)[^>]+(?:src|href)=["']https?:\/\//i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:\/\//i);
  assert.doesNotMatch(css, /@import\s+["']?https?:\/\//i);
  assert.doesNotMatch(app, /\bfetch\s*\(|XMLHttpRequest|WebSocket/);
});

/* ------------------------------------------------------------------ */
/* Capacitor + Android configuration                                   */
/* ------------------------------------------------------------------ */

test('Capacitor config and Android project identify the app as StudyFlow', () => {
  const config = JSON.parse(read('capacitor.config.json'));
  assert.equal(config.appId, APP_ID);
  assert.equal(config.appName, 'StudyFlow');
  assert.equal(config.webDir, 'www');
  assert.equal(config.plugins.SystemBars.style, 'DARK');
  assert.equal(config.plugins.SystemBars.insetsHandling, 'native');
  assert.equal(config.plugins.SystemBars.initialViewportFitValueHint, 'cover');
  assert.equal(existsSync(join(WEB, 'index.html')), true);

  const strings = readFileSync(join(RES, 'values', 'strings.xml'), 'utf8');
  assert.match(strings, /<string name="app_name">StudyFlow<\/string>/);
  assert.match(strings, new RegExp(`<string name="package_name">${APP_ID.replaceAll('.', '\\.')}</string>`));

  const manifest = readFileSync(join(ANDROID, 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android:label="@string\/app_name"/);
  assert.match(manifest, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(manifest, /android:roundIcon="@mipmap\/ic_launcher_round"/);
  assert.match(manifest, /android\.intent\.action\.MAIN/);
  assert.match(manifest, /android\.intent\.category\.LAUNCHER/);
  assert.match(manifest, /android:theme="@style\/AppTheme\.NoActionBarLaunch"/);

  const activity = readFileSync(
    join(ANDROID, 'app', 'src', 'main', 'java', 'com', 'studyflow', 'app', 'MainActivity.java'),
    'utf8',
  );
  assert.match(activity, /^package com\.studyflow\.app;/m);
  assert.match(activity, /class MainActivity extends BridgeActivity/);
  assert.match(activity, /EdgeToEdge\.enable\(this\)/);

  // The app's meta viewport already opts into edge-to-edge, which is what the
  // SystemBars "native" insets handling expects.
  assert.match(readFileSync(join(WEB, 'index.html'), 'utf8'), /viewport-fit=cover/);
});

test('Android Gradle configuration targets SDK 37 with Java 21 and app version 1.0.0', () => {
  const variables = readFileSync(join(ANDROID, 'variables.gradle'), 'utf8');
  assert.match(variables, /minSdkVersion = 26/);
  assert.match(variables, /compileSdkVersion = 37/);
  assert.match(variables, /targetSdkVersion = 37/);
  assert.match(variables, /buildToolsVersion = '36\.0\.0'/);

  const appGradle = readFileSync(join(ANDROID, 'app', 'build.gradle'), 'utf8');
  assert.match(appGradle, /namespace = "com\.studyflow\.app"/);
  assert.match(appGradle, /applicationId "com\.studyflow\.app"/);
  assert.match(appGradle, /compileSdk = rootProject\.ext\.compileSdkVersion/);
  assert.match(appGradle, /buildToolsVersion = rootProject\.ext\.buildToolsVersion/);
  assert.match(appGradle, /minSdkVersion rootProject\.ext\.minSdkVersion/);
  assert.match(appGradle, /targetSdkVersion rootProject\.ext\.targetSdkVersion/);
  assert.match(appGradle, /versionCode 1/);
  assert.match(appGradle, /versionName "1\.0\.0"/);
  assert.match(appGradle, /project\(':capacitor-android'\)/);

  // Every build shares the committed debug key so APKs update in place and
  // keep localStorage data; a fresh key per CI run would force an uninstall.
  assert.match(appGradle, /signingConfigs\s*\{/);
  assert.match(appGradle, /storeFile file\('debug\.keystore'\)/);
  assert.match(appGradle, /storePassword 'android'/);
  assert.match(appGradle, /keyAlias 'androiddebugkey'/);
  assert.match(appGradle, /signingConfig signingConfigs\.debug/);
  assert.ok(existsSync(join(ANDROID, 'app', 'debug.keystore')), 'android/app/debug.keystore is missing');

  const capacitorGradle = readFileSync(join(ANDROID, 'app', 'capacitor.build.gradle'), 'utf8');
  assert.match(capacitorGradle, /JavaVersion\.VERSION_21/);

  const wrapper = readFileSync(join(ANDROID, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8');
  assert.match(wrapper, /gradle-9\.8\.2-all\.zip/);

  const settings = readFileSync(join(ANDROID, 'capacitor.settings.gradle'), 'utf8');
  assert.match(settings, /@capacitor\/android/);
});

/* ------------------------------------------------------------------ */
/* Icons and splash screens                                            */
/* ------------------------------------------------------------------ */

function pngSize(buffer) {
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'IHDR');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('launcher icons, adaptive icon layers, monochrome layer and splash screens exist', () => {
  const legacy = [
    ['mdpi', 48],
    ['hdpi', 72],
    ['xhdpi', 96],
    ['xxhdpi', 144],
    ['xxxhdpi', 192],
  ];
  for (const [density, size] of legacy) {
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const buffer = readFileSync(join(RES, `mipmap-${density}`, file));
      assert.deepEqual(pngSize(buffer), { width: size, height: size }, `${density}/${file}`);
      assert.ok(buffer.length > 500, `${density}/${file} should not be an empty placeholder`);
    }
  }

  const adaptive = readFileSync(join(RES, 'mipmap-anydpi-v26', 'ic_launcher.xml'), 'utf8');
  assert.match(adaptive, /<adaptive-icon/);
  assert.match(adaptive, /@drawable\/ic_launcher_background/);
  assert.match(adaptive, /@drawable\/ic_launcher_foreground/);
  assert.match(adaptive, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome"/);
  assert.equal(
    readFileSync(join(RES, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), 'utf8'),
    adaptive,
  );

  const foreground = readFileSync(join(RES, 'drawable', 'ic_launcher_foreground.xml'), 'utf8');
  assert.match(foreground, /<vector/);
  assert.match(foreground, /android:fillColor="#FFFFFF"/);
  // Same two-page book path as the StudyFlow favicon.
  assert.match(foreground, /M16 20h12a6 6 0 0 1 6 6v20H22a6 6 0 0 1-6-6V20zm20 2h12v18a6 6 0 0 1-6 6H30V28a6 6 0 0 1 6-6z/);
  assert.match(readFileSync(join(RES, 'drawable', 'ic_launcher_background.xml'), 'utf8'), /<gradient/);
  assert.match(readFileSync(join(RES, 'drawable', 'ic_launcher_monochrome.xml'), 'utf8'), /#FFFFFFFF/);

  const splashes = [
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
  for (const [relativePath, width, height] of splashes) {
    const buffer = readFileSync(join(RES, relativePath));
    assert.deepEqual(pngSize(buffer), { width, height }, relativePath);
    assert.ok(buffer.length > 5000, `${relativePath} should contain the StudyFlow artwork`);
  }

  const colors = readFileSync(join(RES, 'values', 'colors.xml'), 'utf8');
  assert.match(colors, /name="colorPrimary">#8B5CF6/);
  assert.match(colors, /name="colorPrimaryDark">#060913/);

  assert.ok(existsSync(join(ROOT, 'resources', 'icon.svg')));
  assert.ok(existsSync(join(ROOT, 'resources', 'icon-round.svg')));
});

/* ------------------------------------------------------------------ */
/* GitHub Actions workflow                                             */
/* ------------------------------------------------------------------ */

test('the APK GitHub Actions workflow is present in both possible repo layouts and is valid', () => {
  const wrapperCopy = join(ROOT, '.github', 'workflows', 'android-apk.yml');
  const workspaceCopy = join(ROOT, '..', '.github', 'workflows', 'android-apk.yml');
  const candidates = [wrapperCopy, workspaceCopy].filter((path) => existsSync(path));
  assert.ok(candidates.length >= 1, 'expected .github/workflows/android-apk.yml');

  const text = readFileSync(candidates[0], 'utf8');
  for (const path of candidates.slice(1)) {
    assert.equal(readFileSync(path, 'utf8'), text, 'both workflow copies must stay identical');
  }

  const workflow = parseYaml(text);
  assert.ok(Object.hasOwn(workflow.on, 'push'));
  assert.ok(Object.hasOwn(workflow.on, 'pull_request'));
  assert.ok(Object.hasOwn(workflow.on, 'workflow_dispatch'));
  assert.equal(workflow.permissions.contents, 'write');
  const job = workflow.jobs.apk;
  assert.equal(job['runs-on'], 'ubuntu-latest');

  const byName = new Map(job.steps.map((step) => [step.name, step]));
  assert.equal(byName.get('Checkout').uses, 'actions/checkout@v7');
  assert.equal(byName.get('Install pnpm').uses, 'pnpm/action-setup@v6');
  assert.equal(byName.get('Set up Node.js 24').with['node-version'], 24);
  assert.equal(byName.get('Set up JDK 21').with['java-version'], '21');
  assert.equal(byName.get('Set up Android SDK tools').uses, 'android-actions/setup-android@v4');

  const install = byName.get('Install Android platform 37.0 and build-tools 36.0.0').run;
  assert.match(install, /platforms;android-37\.0/);
  assert.match(install, /build-tools;36\.0\.0/);

  assert.match(byName.get('Install JavaScript dependencies').run, /pnpm install --frozen-lockfile/);
  assert.match(byName.get('Run wrapper tests (web assets, config, Android storage boot test)').run, /pnpm test/);
  assert.match(byName.get('Sync web assets and build debug APK').run, /pnpm run build:apk/);
  assert.equal(byName.get('Upload APK artifact').uses, 'actions/upload-artifact@v7');

  const verify = byName.get('Verify APK metadata and checksum').run;
  assert.match(verify, /sha256sum -c StudyFlow-debug\.apk\.sha256/);
  assert.match(verify, /dump badging dist\/StudyFlow-debug\.apk/);
  assert.match(verify, /com\.studyflow\.app/);
  assert.match(verify, /StudyFlow/);

  const release = byName.get('Publish APK on GitHub Releases');
  assert.match(release.if, /github\.event_name != 'pull_request'/);
  assert.match(release.if, /startsWith\(github\.ref, 'refs\/tags\/v'\)/);
  assert.match(release.run, /gh release upload "\$tag" dist\/StudyFlow-debug\.apk/);
  assert.equal(release.env.GH_TOKEN, '${{ github.token }}');

  // build:apk must chain asset sync, Capacitor sync and the local Gradle build.
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['build:apk'], 'node scripts/sync-web.mjs --ci && cap sync android && node scripts/build-apk.mjs');
  assert.equal(pkg.packageManager, 'pnpm@12.31.0');
});

/* ------------------------------------------------------------------ */
/* Packaged app booted like the Capacitor Android WebView             */
/* ------------------------------------------------------------------ */

const HTML = readFileSync(join(WEB, 'index.html'), 'utf8');
const APP_MODULE_URL = pathToFileURL(join(WEB, 'js', 'app.js')).href;
let importCounter = 0;
const activeDoms = [];

test.afterEach(() => {
  for (const dom of activeDoms.splice(0)) dom.window.close();
});

async function bootCapacitorWebView({ storedState, rawStorage } = {}) {
  // Capacitor serves the bundled web assets from https://localhost on Android.
  const dom = new JSDOM(HTML, {
    url: 'https://localhost/',
    pretendToBeVisual: false,
  });
  const { window } = dom;

  // Bridge JavaScript object Capacitor injects before the page's own scripts run.
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    isPluginAvailable: () => false,
    PluginHeaders: [],
  };
  window.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });
  for (const dialog of window.document.querySelectorAll('dialog')) {
    dialog.showModal = function showModal() {
      if (!this.hasAttribute('open')) this.setAttribute('open', '');
    };
    dialog.close = function close() {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new window.Event('close'));
    };
  }

  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  globalThis.localStorage = window.localStorage;

  if (rawStorage !== undefined) {
    window.localStorage.setItem(STORAGE_KEY, rawStorage);
  } else if (storedState !== undefined) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storedState));
  }

  await import(`${APP_MODULE_URL}?capacitor-webview-test=${++importCounter}`);
  if (window.document.readyState === 'loading') {
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  }
  await new Promise((resolvePromise) => setImmediate(resolvePromise));

  activeDoms.push(dom);
  return dom;
}

function typeInto(dom, input, value) {
  input.value = value;
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

function submitForm(dom, form) {
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
}

test('packaged www app boots like the Android WebView, saves to localStorage and survives relaunch', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const today = toDateKey(new Date());

  const first = await bootCapacitorWebView();
  const d = first.window.document;
  assert.equal(first.window.location.origin, 'https://localhost');
  assert.equal(first.window.Capacitor.getPlatform(), 'android');
  assert.equal(first.window.Capacitor.isNativePlatform(), true);

  // First launch inside the app: sample plan is seeded and persisted.
  assert.equal(d.querySelectorAll('.task-item').length, 5);
  assert.equal(d.getElementById('progressRing').getAttribute('aria-valuenow'), '40');
  const seeded = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(seeded.tasks[today].length, 5);
  assert.match(d.getElementById('storageNote').textContent, /on this device/);

  // Add a task through the real UI.
  d.getElementById('addTaskBtn').click();
  assert.equal(d.getElementById('taskDialog').hasAttribute('open'), true);
  typeInto(first, d.getElementById('taskTitle'), 'Android revision');
  typeInto(first, d.getElementById('taskSubject'), 'Computer Science');
  submitForm(first, d.getElementById('taskForm'));
  assert.equal(d.getElementById('taskDialog').hasAttribute('open'), false);
  assert.equal(d.querySelectorAll('.task-item').length, 6);
  assert.equal(d.getElementById('taskCount').textContent, '6 tasks');

  let saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  const added = saved.tasks[today].find((task) => task.title === 'Android revision');
  assert.ok(added, 'new task should be written to the studyflow.v1 localStorage key');
  assert.equal(added.subject, 'Computer Science');
  assert.equal(added.completed, false);

  // Complete it: 2 of 5 were done, now 3 of 6 = 50%.
  const item = Array.from(d.querySelectorAll('.task-item')).find(
    (node) => node.querySelector('.task-item__title').textContent === 'Android revision',
  );
  item.querySelector('[data-action="toggle"]').click();
  assert.equal(d.getElementById('progressRing').getAttribute('aria-valuenow'), '50');
  assert.equal(d.getElementById('statTasks').textContent, '3/6');
  saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(saved.tasks[today].find((task) => task.title === 'Android revision').completed, true);

  // "Relaunch": a new WebView window starting from the persisted payload.
  const second = await bootCapacitorWebView({ storedState: saved });
  const d2 = second.window.document;
  assert.equal(d2.querySelectorAll('.task-item').length, 6);
  assert.equal(d2.getElementById('progressRing').getAttribute('aria-valuenow'), '50');
  assert.equal(d2.getElementById('statTasks').textContent, '3/6');
  const relaunchedItem = Array.from(d2.querySelectorAll('.task-item')).find(
    (node) => node.querySelector('.task-item__title').textContent === 'Android revision',
  );
  assert.ok(relaunchedItem.classList.contains('is-done'));
  assert.match(d2.getElementById('storageNote').textContent, /on this device/);
  assert.doesNotMatch(d2.getElementById('storageNote').textContent, /Storage unavailable/);

  // A saved empty day must not be re-seeded into the sample plan.
  const empty = await bootCapacitorWebView({ storedState: { version: 1, tasks: { [today]: [] } } });
  assert.equal(empty.window.document.querySelectorAll('.task-item').length, 0);
  assert.match(empty.window.document.querySelector('.empty-state__title').textContent, /fresh page/i);
});
