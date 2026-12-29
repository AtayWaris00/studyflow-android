#!/usr/bin/env node
/**
 * Builds the StudyFlow Android debug APK locally.
 *
 * Requirements (checked before invoking Gradle):
 *   - Java 21 on PATH or JAVA_HOME (Capacitor 9 compiles with Java 21)
 *   - Android SDK with API 37 platform + build-tools; set ANDROID_HOME /
 *     ANDROID_SDK_ROOT, or create android/local.properties (sdk.dir=...)
 *   - internet access on the first run so Gradle can download itself + deps
 *
 * Output:
 *   dist/StudyFlow-debug.apk
 *   dist/StudyFlow-debug.apk.sha256
 *
 * The debug APK is signed with the standard Android debug keystore, so it is
 * installable on a phone for testing but is not suitable for Play Store upload.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID_DIR = join(ROOT, 'android');
const GRADLE_OUTPUT = join(
  ANDROID_DIR,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk',
);
const DIST_DIR = join(ROOT, 'dist');
const APK_NAME = 'StudyFlow-debug.apk';
const OUTPUT_APK = join(DIST_DIR, APK_NAME);

function fail(message) {
  console.error(`\nbuild-apk: ${message}\n`);
  process.exit(1);
}

function checkJava() {
  const result = spawnSync('java', ['-version'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    fail(
      'Java was not found. Install JDK 21 and make sure `java -version` works ' +
        '(or set JAVA_HOME). Android Studio bundles a suitable JDK under ' +
        'Settings > Build Tools > Gradle > Gradle JDK.',
    );
  }
  const versionLine = `${result.stderr || ''}\n${result.stdout || ''}`
    .split('\n')
    .find((line) => /version/i.test(line));
  console.log(`Using ${versionLine ? versionLine.trim() : 'Java'}`);
}

function checkAndroidSdk() {
  // Gradle reads android/local.properties first, then ANDROID_HOME / ANDROID_SDK_ROOT.
  const localProperties = join(ANDROID_DIR, 'local.properties');
  if (existsSync(localProperties)) return;
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk || !existsSync(sdk)) {
    fail(
      'Android SDK not found. Install Android Studio (or the Android command-line ' +
        'tools) and set ANDROID_HOME, or create android/local.properties with ' +
        '`sdk.dir=/path/to/Android/Sdk`.',
    );
  }
  console.log(`Using Android SDK at ${sdk}`);
}

function runGradle() {
  if (!existsSync(ANDROID_DIR)) {
    fail('The android/ project is missing. Run `pnpm exec cap add android` first.');
  }
  const windows = process.platform === 'win32';
  const wrapper = windows ? 'gradlew.bat' : './gradlew';
  const args = ['assembleDebug', '--no-daemon', '--stacktrace'];
  console.log(`\n> ${wrapper} ${args.join(' ')}  (in android/)\n`);
  const result = spawnSync(wrapper, args, {
    cwd: ANDROID_DIR,
    stdio: 'inherit',
    shell: windows,
  });
  if (result.error) fail(`Could not start Gradle: ${result.error.message}`);
  if (result.status !== 0) fail(`Gradle failed with exit code ${result.status}.`);
}

function publishArtifact() {
  if (!existsSync(GRADLE_OUTPUT)) {
    fail(`Gradle finished but ${GRADLE_OUTPUT} was not produced.`);
  }
  mkdirSync(DIST_DIR, { recursive: true });
  copyFileSync(GRADLE_OUTPUT, OUTPUT_APK);
  const digest = createHash('sha256').update(readFileSync(OUTPUT_APK)).digest('hex');
  writeFileSync(join(DIST_DIR, `${APK_NAME}.sha256`), `${digest}  ${APK_NAME}\n`, 'utf8');

  const sizeMb = (statSync(OUTPUT_APK).size / (1024 * 1024)).toFixed(2);
  console.log(`\nAPK ready: dist/${APK_NAME} (${sizeMb} MB)`);
  console.log(`SHA-256:   ${digest}`);
  console.log('\nInstall on a phone with USB debugging enabled:');
  console.log(`  adb install -r dist/${APK_NAME}`);
}

try {
  checkJava();
  checkAndroidSdk();
  runGradle();
  publishArtifact();
} catch (error) {
  fail(error.message);
}
