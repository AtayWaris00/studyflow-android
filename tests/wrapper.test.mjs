/**
 * Capacitor/Android wrapper checks:
 *  - www/ exactly mirrors the universal StudyFlow web app (lock file + source)
 *  - capacitor.config.json, AndroidManifest.xml, strings, launch theme and
 *    Gradle config carry the right app id/name/SDK levels/version and startup
 *    optimizations (dark window background, vector splash, EdgeToEdge first)
 *  - launcher icons, adaptive icon layers and splash screens are present
 *  - the GitHub Actions workflow exists, parses as YAML and keeps the key steps
 *  - the packaged www/index.html boots in a Capacitor-like WebView context
 *    (https://localhost origin, injected window.Capacitor), starts empty,
 *    saves to studyflow.v2, restores an active timer and migrates v1 data
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { parse as parseYaml } from 'yaml';

import {
  LEGACY_BACKUP_KEY,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  toDateKey,
} from '../www/js/logic.js';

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

test('www/ is byte-identical to web-assets.lock.json and the sibling studyflow source', () => {
  const lock = JSON.parse(read('web-assets.lock.json'));
  const expectedFiles = ['css/styles.css', 'index.html', 'js/app.js', 'js/logic.js'];
  assert.equal(lock.source, 'studyflow');
  assert.deepEqual(Object.keys(lock.files).sort(), expectedFiles);

  for (const relativePath of expectedFiles) {
    const wwwBuffer = readFileSync(join(WEB, relativePath));
    const meta = lock.files[relativePath];
    assert.equal(wwwBuffer.length, meta.bytes, `www/${relativePath} size`);
    assert.equal(sha256(wwwBuffer), meta.sha256, `www/${relativePath} sha256`);

    const sourcePath = join(ROOT, '..', 'studyflow', relativePath);
    if (existsSync(sourcePath)) {
      assert.equal(
        sha256(readFileSync(sourcePath)),
        meta.sha256,
        `source studyflow/${relativePath} should match the packaged copy`,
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
  // Performance guardrails survive packaging too.
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /backdrop-filter\s*:/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /scroll-behavior\s*:\s*smooth/);
});

/* ------------------------------------------------------------------ */
/* Capacitor + Android configuration                                   */
/* ------------------------------------------------------------------ */

test('Capacitor config and Android project identify the app as StudyFlow', () => {
  const config = JSON.parse(read('capacitor.config.json'));
  assert.equal(config.appId, APP_ID);
  assert.equal(config.appName, 'StudyFlow');
  assert.equal(config.webDir, 'www');
  assert.equal(config.backgroundColor, '#060913');
  assert.equal(config.loggingBehavior, 'none');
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
  assert.match(activity, /EdgeToEdge\.enable\(this\);\s*super\.onCreate\(savedInstanceState\);/);

  // The app's meta viewport already opts into edge-to-edge, which is what the
  // SystemBars "native" insets handling expects.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /<style>html,body\{margin:0;min-height:100%;background:#060913/);
});

test('launch theme avoids full-screen bitmap decode and paints navy before web content', () => {
  const styles = readFileSync(join(RES, 'values', 'styles.xml'), 'utf8');
  assert.match(styles, /<style name="AppTheme\.NoActionBarLaunch" parent="Theme\.SplashScreen">/);
  assert.match(styles, /<item name="windowSplashScreenBackground">@color\/splash_background<\/item>/);
  assert.match(styles, /<item name="windowSplashScreenAnimatedIcon">@drawable\/ic_launcher_foreground<\/item>/);
  assert.match(styles, /<item name="postSplashScreenTheme">@style\/AppTheme\.NoActionBar<\/item>/);
  assert.doesNotMatch(styles, /@drawable\/splash/);
  assert.match(styles, /<style name="AppTheme\.NoActionBar"[\s\S]*?<item name="android:windowBackground">@color\/app_background<\/item>/);
  assert.match(styles, /<item name="android:colorBackground">@color\/app_background<\/item>/);
});

test('Android Gradle configuration targets SDK 37 with Java 21 and app version 2.0.0', () => {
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
  assert.match(appGradle, /versionCode 2/);
  assert.match(appGradle, /versionName "2\.0\.0"/);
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

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '2.0.0');
});

/* ------------------------------------------------------------------ */
/* Icons and splash screens                                            */
/* ------------------------------------------------------------------ */

function pngSize(buffer) {
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'IHDR');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('launcher icons, adaptive icon layers, monochrome layer and splash resources exist', () => {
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
  assert.match(colors, /name="app_background">#060913/);
  assert.match(colors, /name="splash_background">#060913/);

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
const savedGlobals = new Map();

function setWindowGlobals(window) {
  const entries = {
    window,
    document: window.document,
    localStorage: window.localStorage,
    location: window.location,
    history: window.history,
    HTMLElement: window.HTMLElement,
    HTMLDialogElement: window.HTMLDialogElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
  };
  for (const [key, value] of Object.entries(entries)) {
    if (!savedGlobals.has(key)) {
      savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    }
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
}

function closeApp(dom) {
  const index = activeDoms.indexOf(dom);
  if (index >= 0) activeDoms.splice(index, 1);
  if (!dom.window.closed) {
    dom.window.dispatchEvent(new dom.window.Event('pagehide'));
    dom.window.close();
  }
}

test.afterEach(() => {
  for (const dom of activeDoms.splice(0)) {
    if (!dom.window.closed) {
      dom.window.dispatchEvent(new dom.window.Event('pagehide'));
      dom.window.close();
    }
  }
  for (const [key, descriptor] of savedGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
  savedGlobals.clear();
});

async function bootCapacitorWebView({ storedState, rawStorage, legacyRaw } = {}) {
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
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
  for (const dialog of window.document.querySelectorAll('dialog')) {
    if (typeof dialog.showModal !== 'function') {
      dialog.showModal = function showModal() {
        if (!this.hasAttribute('open')) this.setAttribute('open', '');
      };
    }
    if (typeof dialog.close !== 'function') {
      dialog.close = function close() {
        if (!this.hasAttribute('open')) return;
        this.removeAttribute('open');
        this.dispatchEvent(new window.Event('close'));
      };
    }
  }

  setWindowGlobals(window);

  if (rawStorage !== undefined) {
    window.localStorage.setItem(STORAGE_KEY, rawStorage);
  } else if (storedState !== undefined) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storedState));
  }
  if (legacyRaw !== undefined) {
    window.localStorage.setItem(LEGACY_STORAGE_KEY, legacyRaw);
  }

  await import(`${APP_MODULE_URL}?capacitor-webview-test=${++importCounter}`);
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

test('packaged www app boots in the Android WebView, starts empty, saves v2 data, restores a focus timer and migrates v1', async () => {
  const today = toDateKey(new Date());

  const first = await bootCapacitorWebView();
  const d = first.window.document;
  assert.equal(first.window.location.origin, 'https://localhost');
  assert.equal(first.window.Capacitor.getPlatform(), 'android');
  assert.equal(first.window.Capacitor.isNativePlatform(), true);

  // First launch inside the app: empty state, no sample data, no network.
  assert.equal(d.getElementById('screenToday').hidden, false);
  assert.equal(d.getElementById('todayNoSubjects').hidden, false);
  assert.equal(d.querySelectorAll('.task-item').length, 0);
  assert.match(d.getElementById('taskList').textContent, /No to-dos/i);
  assert.equal(first.window.localStorage.getItem(STORAGE_KEY), null);
  assert.match(d.getElementById('storageNote').textContent, /on this device/);

  // Create the first subject through the real UI.
  typeInto(first, d.getElementById('todaySubjectInput'), 'Astronomy');
  submitForm(first, d.getElementById('todaySubjectForm'));
  assert.equal(d.getElementById('todayNoSubjects').hidden, true);
  let saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(saved.version, 2);
  assert.equal(saved.subjects.length, 1);
  assert.equal(saved.subjects[0].name, 'Astronomy');
  assert.match(saved.subjects[0].id, /^sub-/);

  // Add a to-do through quick add, linked to that subject.
  const quickSubject = d.getElementById('quickAddSubject');
  quickSubject.value = saved.subjects[0].id;
  typeInto(first, d.getElementById('quickAddTitle'), 'Identify constellations');
  submitForm(first, d.getElementById('quickAddForm'));
  assert.equal(d.querySelectorAll('.task-item').length, 1);
  assert.equal(d.querySelector('.task-item__title').textContent, 'Identify constellations');
  assert.equal(d.querySelector('.task-subject__name').textContent, 'Astronomy');
  saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(saved.tasksByDate[today].length, 1);
  assert.equal(saved.tasksByDate[today][0].subjectId, saved.subjects[0].id);

  // Complete it: saved to v2 and reflected in the UI.
  d.querySelector('#taskList .task-item [data-action="toggle"]').click();
  assert.equal(d.querySelector('.task-item').classList.contains('is-done'), true);
  assert.equal(d.getElementById('statTasksDone').textContent, '1/1');
  assert.equal(d.getElementById('toastMessage').textContent, 'To-do completed');
  saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(saved.tasksByDate[today][0].completed, true);

  // Start a focus session: lives in studyflow.v2 and shows the timer pill.
  d.getElementById('todayStartFocusBtn').click();
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
  assert.equal(d.getElementById('screenFocus').hidden, false);
  assert.equal(d.getElementById('focusSubjectSelect').value, saved.subjects[0].id);
  d.getElementById('focusStartBtn').click();
  assert.equal(d.getElementById('focusActive').hidden, false);
  assert.equal(d.getElementById('timerPill').hidden, false);
  d.getElementById('focusPauseBtn').click();
  saved = JSON.parse(first.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(saved.timer.status, 'paused');
  assert.equal(saved.timer.subjectId, saved.subjects[0].id);
  assert.equal(d.getElementById('timerPill').classList.contains('is-paused'), true);
  const storedBeforeRelaunch = first.window.localStorage.getItem(STORAGE_KEY);
  closeApp(first);

  // "Relaunch": a new WebView window starting from the persisted v2 payload.
  const second = await bootCapacitorWebView({ rawStorage: storedBeforeRelaunch });
  const d2 = second.window.document;
  assert.equal(second.window.location.origin, 'https://localhost');
  assert.equal(d2.querySelectorAll('.task-item').length, 1);
  assert.equal(d2.querySelector('.task-item').classList.contains('is-done'), true);
  assert.equal(d2.getElementById('statTasksDone').textContent, '1/1');
  assert.equal(d2.getElementById('todayNoSubjects').hidden, true);
  assert.equal(d2.getElementById('timerPill').hidden, false);
  assert.equal(d2.getElementById('timerPillSubject').textContent, 'Astronomy');
  assert.equal(d2.getElementById('timerPill').classList.contains('is-paused'), true);
  assert.equal(second.window.localStorage.getItem(LEGACY_STORAGE_KEY), null);
  closeApp(second);

  // Legacy v1 from the old tracker migrates safely inside the WebView.
  const legacyRaw = JSON.stringify({
    version: 1,
    tasks: {
      [today]: [
        {
          id: 'old-1',
          title: 'Legacy astronomy task',
          subject: 'Astronomy',
          minutes: 30,
          completed: false,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'old-2',
          title: 'Finished legacy task',
          subject: 'Astronomy',
          minutes: 20,
          completed: true,
          completedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    },
  });
  const legacy = await bootCapacitorWebView({ legacyRaw });
  const d3 = legacy.window.document;
  assert.equal(d3.getElementById('todayNoSubjects').hidden, true);
  assert.equal(d3.querySelectorAll('.task-item').length, 2);
  assert.equal(d3.querySelectorAll('.task-item.is-done').length, 1);
  assert.match(d3.getElementById('statTasksDone').textContent, /1\/2/);
  assert.match(d3.getElementById('toastMessage').textContent, /migrated safely/);
  const migrated = JSON.parse(legacy.window.localStorage.getItem(STORAGE_KEY));
  assert.equal(migrated.version, 2);
  assert.equal(migrated.subjects[0].name, 'Astronomy');
  assert.equal(migrated.tasksByDate[today].length, 2);
  assert.equal(legacy.window.localStorage.getItem(LEGACY_STORAGE_KEY), legacyRaw);
  assert.equal(legacy.window.localStorage.getItem(LEGACY_BACKUP_KEY), legacyRaw);
  closeApp(legacy);

  // An explicit empty v2 state must not be re-seeded with demo data.
  const empty = await bootCapacitorWebView({
    storedState: {
      version: 2,
      subjects: [],
      tasksByDate: {},
      sessions: [],
      settings: { dailyGoalMin: 60, defaultFocusMin: 25, lastSubjectId: null },
      timer: null,
    },
  });
  const d4 = empty.window.document;
  assert.equal(d4.querySelectorAll('.task-item').length, 0);
  assert.equal(d4.getElementById('todayNoSubjects').hidden, false);
  assert.match(d4.getElementById('storageNote').textContent, /on this device/);
  closeApp(empty);
});
