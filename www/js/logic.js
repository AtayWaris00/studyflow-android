/**
 * StudyFlow — pure domain logic (no DOM).
 * Storage access is limited to the explicit load/save helpers at the bottom.
 */

export const STORAGE_KEY = 'studyflow.v2';
export const LEGACY_STORAGE_KEY = 'studyflow.v1';
export const LEGACY_BACKUP_KEY = 'studyflow.v1.backup';
export const CORRUPT_BACKUP_KEY = 'studyflow.v2.corrupt';
export const STATE_VERSION = 2;

export const LIMITS = Object.freeze({
  titleMax: 120,
  subjectMax: 40,
  estimateMinMin: 5,
  estimateMinMax: 480,
  focusMinMin: 1,
  focusMinMax: 480,
  goalMinMin: 5,
  goalMinMax: 720,
  defaultFocusMinMin: 5,
  defaultFocusMinMax: 480,
});

export const FOCUS_PRESETS = Object.freeze([15, 25, 45, 60]);
export const WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
export const UNCATEGORIZED_LABEL = 'Uncategorized';

export const DEFAULT_SETTINGS = Object.freeze({
  dailyGoalMin: 60,
  defaultFocusMin: 25,
  lastSubjectId: null,
});

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Local-time YYYY-MM-DD key (never UTC, so "today" matches the user's clock). */
export function toDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function isValidDateKey(key) {
  if (typeof key !== 'string') return false;
  const match = DATE_KEY_RE.exec(key);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 9999) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

/** Local midnight for a date key. */
export function fromDateKey(key) {
  const match = DATE_KEY_RE.exec(String(key ?? ''));
  if (!match) return new Date(NaN);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Returns a new date key shifted by whole calendar days. */
export function addDays(dateKey, amount) {
  const date = fromDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return dateKey;
  date.setDate(date.getDate() + amount);
  return toDateKey(date);
}

/** Monday → Sunday keys for the week containing dateKey. */
export function getWeekDays(dateKey) {
  const base = fromDateKey(dateKey);
  if (Number.isNaN(base.getTime())) return [];
  const offsetFromMonday = (base.getDay() + 6) % 7;
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offsetFromMonday);
  const mondayKey = toDateKey(monday);
  return Array.from({ length: 7 }, (_, index) => addDays(mondayKey, index));
}

/** Every date key in the calendar month containing dateKey. */
export function getMonthDays(dateKey) {
  const base = fromDateKey(dateKey);
  if (Number.isNaN(base.getTime())) return [];
  const year = base.getFullYear();
  const month = base.getMonth();
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, index) => toDateKey(new Date(year, month, index + 1)));
}

export function shiftPeriodKey(anchorKey, range, amount) {
  const base = fromDateKey(anchorKey);
  if (Number.isNaN(base.getTime())) return anchorKey;
  if (range === 'month') {
    return toDateKey(new Date(base.getFullYear(), base.getMonth() + amount, 1));
  }
  return addDays(anchorKey, amount * 7);
}

export function getRangeKeys(anchorKey, range) {
  return range === 'month' ? getMonthDays(anchorKey) : getWeekDays(anchorKey);
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function formatMinutes(total) {
  const minutes = Math.max(0, Math.round(Number(total) || 0));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Formats a duration stored in seconds. Short sessions stay honest. */
export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (seconds === 0) return '0m';
  if (seconds < 60) return `${seconds}s`;
  return formatMinutes(seconds / 60);
}

export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  return `${pad2(Math.floor(seconds / 60))}:${pad2(seconds % 60)}`;
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function clampInt(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function validateSubjectName(raw, { subjects = [], excludeId = null } = {}) {
  const errors = {};
  const name = cleanText(raw);
  if (!name) {
    errors.name = 'Give your subject a name.';
  } else if (name.length > LIMITS.subjectMax) {
    errors.name = `Keep the subject name to ${LIMITS.subjectMax} characters or fewer.`;
  } else {
    const duplicate = (Array.isArray(subjects) ? subjects : []).some(
      (subject) =>
        subject &&
        subject.id !== excludeId &&
        cleanText(subject.name).toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) errors.name = 'You already have a subject with that name.';
  }
  const valid = Object.keys(errors).length === 0;
  return { valid, errors, value: { name: valid ? name : cleanText(raw) } };
}

export function validateTaskInput(input, { subjects = [] } = {}) {
  const errors = {};
  const title = cleanText(input?.title);

  if (!title) {
    errors.title = 'Give this to-do a short title.';
  } else if (title.length > LIMITS.titleMax) {
    errors.title = `Keep the title to ${LIMITS.titleMax} characters or fewer.`;
  }

  let subjectId = null;
  const rawSubject = input?.subjectId;
  if (rawSubject !== null && rawSubject !== undefined && String(rawSubject).trim() !== '') {
    const candidate = String(rawSubject);
    if ((Array.isArray(subjects) ? subjects : []).some((subject) => subject.id === candidate)) {
      subjectId = candidate;
    } else {
      errors.subjectId = 'Choose a subject from your list, or leave it blank.';
    }
  }

  let estimateMin = null;
  const rawEstimate = input?.estimateMin;
  const estimateText =
    rawEstimate === null || rawEstimate === undefined ? '' : String(rawEstimate).trim();
  if (estimateText !== '') {
    const estimate = Number(estimateText);
    if (!Number.isFinite(estimate) || !Number.isInteger(estimate)) {
      errors.estimateMin = 'Use whole minutes, or leave this blank.';
    } else if (estimate < LIMITS.estimateMinMin || estimate > LIMITS.estimateMinMax) {
      errors.estimateMin = `Optional estimate: ${LIMITS.estimateMinMin}–${LIMITS.estimateMinMax} minutes.`;
    } else {
      estimateMin = estimate;
    }
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    value: { title, subjectId, estimateMin },
  };
}

export function validateSettingsInput(input) {
  const errors = {};
  const goalText = String(input?.dailyGoalMin ?? '').trim();
  const defaultText = String(input?.defaultFocusMin ?? '').trim();
  const dailyGoalMin = Number(goalText);
  const defaultFocusMin = Number(defaultText);

  if (!goalText || !Number.isFinite(dailyGoalMin) || !Number.isInteger(dailyGoalMin)) {
    errors.dailyGoalMin = 'Enter whole minutes for your daily goal.';
  } else if (dailyGoalMin < LIMITS.goalMinMin || dailyGoalMin > LIMITS.goalMinMax) {
    errors.dailyGoalMin = `Use ${LIMITS.goalMinMin}–${LIMITS.goalMinMax} minutes.`;
  }

  if (!defaultText || !Number.isFinite(defaultFocusMin) || !Number.isInteger(defaultFocusMin)) {
    errors.defaultFocusMin = 'Enter whole minutes for the default session.';
  } else if (defaultFocusMin < LIMITS.defaultFocusMinMin || defaultFocusMin > LIMITS.defaultFocusMinMax) {
    errors.defaultFocusMin = `Use ${LIMITS.defaultFocusMinMin}–${LIMITS.defaultFocusMinMax} minutes.`;
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    value: { dailyGoalMin: valid ? dailyGoalMin : DEFAULT_SETTINGS.dailyGoalMin, defaultFocusMin: valid ? defaultFocusMin : DEFAULT_SETTINGS.defaultFocusMin },
  };
}

export function validateFocusMinutes(raw) {
  const text = String(raw ?? '').trim();
  const minutes = Number(text);
  if (!text || !Number.isFinite(minutes) || !Number.isInteger(minutes)) {
    return { valid: false, error: 'Enter whole minutes for this focus session.', value: null };
  }
  if (minutes < LIMITS.focusMinMin || minutes > LIMITS.focusMinMax) {
    return {
      valid: false,
      error: `Use ${LIMITS.focusMinMin}–${LIMITS.focusMinMax} minutes.`,
      value: null,
    };
  }
  return { valid: true, error: '', value: minutes };
}

/* ------------------------------------------------------------------ */
/* IDs, empty state, subject and task lookups                          */
/* ------------------------------------------------------------------ */

export function generateId(prefix = 'id') {
  const cryptoApi = globalThis.crypto;
  const head = prefix ? `${prefix}-` : '';
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${head}${cryptoApi.randomUUID()}`;
  }
  return `${head}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyState() {
  return {
    version: STATE_VERSION,
    subjects: [],
    tasksByDate: {},
    sessions: [],
    settings: { ...DEFAULT_SETTINGS },
    timer: null,
  };
}

export function getSubjectById(subjects, id) {
  if (id === null || id === undefined) return null;
  return (Array.isArray(subjects) ? subjects : []).find((subject) => subject.id === id) ?? null;
}

export function getTasksForDate(state, dateKey) {
  const list = state?.tasksByDate?.[dateKey];
  return Array.isArray(list) ? list : [];
}

export function findTaskInDate(tasksByDate, dateKey, taskId) {
  const list = tasksByDate?.[dateKey];
  if (!Array.isArray(list)) return null;
  return list.find((task) => task.id === taskId) ?? null;
}

export function findTaskById(tasksByDate, taskId) {
  if (!tasksByDate || typeof tasksByDate !== 'object' || !taskId) return null;
  for (const [dateKey, list] of Object.entries(tasksByDate)) {
    if (!Array.isArray(list)) continue;
    const index = list.findIndex((task) => task.id === taskId);
    if (index >= 0) return { task: list[index], dateKey, index };
  }
  return null;
}

export function listTasksForSubject(state, subjectId) {
  const out = [];
  for (const [dateKey, list] of Object.entries(state?.tasksByDate ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const task of list) {
      if (task && task.subjectId === subjectId) out.push({ ...task, dateKey });
    }
  }
  return out.sort(
    (a, b) =>
      b.dateKey.localeCompare(a.dateKey) ||
      String(a.createdAt).localeCompare(String(b.createdAt)),
  );
}

export function countOpenTasks(state, subjectId = undefined) {
  let count = 0;
  for (const list of Object.values(state?.tasksByDate ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const task of list) {
      if (!task || task.completed) continue;
      if (subjectId === undefined || task.subjectId === subjectId) count += 1;
    }
  }
  return count;
}

export function listOpenTasksForSubject(state, subjectId) {
  return listTasksForSubject(state, subjectId).filter((task) => !task.completed);
}

export function subjectHue(subjectId) {
  if (!subjectId) return 220;
  let hash = 0;
  for (const char of String(subjectId)) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash;
}

/* ------------------------------------------------------------------ */
/* Subjects                                                            */
/* ------------------------------------------------------------------ */

function sortSubjects(subjects) {
  return (Array.isArray(subjects) ? subjects : [])
    .map((subject, index) => ({ subject, index }))
    .sort(
      (a, b) =>
        (Number(a.subject.order) || 0) - (Number(b.subject.order) || 0) || a.index - b.index,
    )
    .map(({ subject }) => subject);
}

export function addSubject(state, rawName, { id = generateId('sub'), now = new Date().toISOString() } = {}) {
  const validation = validateSubjectName(rawName, { subjects: state.subjects });
  if (!validation.valid) return { state, subject: null, error: validation.errors.name };

  const ordered = sortSubjects(state.subjects);
  const subject = {
    id,
    name: validation.value.name,
    order: ordered.length,
    createdAt: now,
  };
  const subjects = [...ordered, subject].map((item, index) => ({ ...item, order: index }));
  const settings = { ...state.settings };
  if (!getSubjectById(subjects, settings.lastSubjectId)) settings.lastSubjectId = subject.id;

  return { state: { ...state, subjects, settings }, subject, error: null };
}

export function renameSubject(state, subjectId, rawName) {
  const existing = getSubjectById(state.subjects, subjectId);
  if (!existing) return { state, error: 'That subject no longer exists.' };
  const validation = validateSubjectName(rawName, {
    subjects: state.subjects,
    excludeId: subjectId,
  });
  if (!validation.valid) return { state, error: validation.errors.name };

  const subjects = state.subjects.map((subject) =>
    subject.id === subjectId ? { ...subject, name: validation.value.name } : subject,
  );
  return { state: { ...state, subjects }, error: null };
}

export function moveSubject(state, subjectId, direction) {
  const ordered = sortSubjects(state.subjects);
  const index = ordered.findIndex((subject) => subject.id === subjectId);
  const target = index + (direction < 0 ? -1 : 1);
  if (index < 0 || target < 0 || target >= ordered.length) return { state, moved: false };
  const swapped = ordered.slice();
  [swapped[index], swapped[target]] = [swapped[target], swapped[index]];
  const subjects = swapped.map((subject, order) => ({ ...subject, order }));
  return { state: { ...state, subjects }, moved: true };
}

/**
 * Deletes a subject without deleting its history. Its to-dos, finished
 * sessions and any active timer move to `moveTo` (a subject id) or to
 * Uncategorized (null / 'uncategorized').
 */
export function deleteSubject(state, subjectId, { moveTo = null } = {}) {
  const existing = getSubjectById(state.subjects, subjectId);
  if (!existing) return { state, error: 'That subject no longer exists.' };

  const target =
    moveTo === null || moveTo === undefined || moveTo === 'uncategorized' ? null : String(moveTo);
  if (target !== null) {
    if (target === subjectId || !getSubjectById(state.subjects, target)) {
      return { state, error: 'Choose another subject, or move the history to Uncategorized.' };
    }
  }

  const remaining = sortSubjects(state.subjects.filter((subject) => subject.id !== subjectId)).map(
    (subject, order) => ({ ...subject, order }),
  );

  const tasksByDate = {};
  for (const [dateKey, list] of Object.entries(state.tasksByDate ?? {})) {
    if (!Array.isArray(list)) continue;
    tasksByDate[dateKey] = list.map((task) =>
      task.subjectId === subjectId ? { ...task, subjectId: target } : task,
    );
  }

  const sessions = (state.sessions ?? []).map((session) =>
    session.subjectId === subjectId ? { ...session, subjectId: target } : session,
  );

  let timer = state.timer;
  if (timer && timer.subjectId === subjectId) timer = { ...timer, subjectId: target };

  const settings = { ...state.settings };
  if (!getSubjectById(remaining, settings.lastSubjectId)) {
    settings.lastSubjectId = target !== null && getSubjectById(remaining, target) ? target : null;
  }
  if (!settings.lastSubjectId && remaining.length > 0) settings.lastSubjectId = remaining[0].id;

  return {
    state: { ...state, subjects: remaining, tasksByDate, sessions, timer, settings },
    error: null,
  };
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

function cloneTasksByDate(tasksByDate) {
  const next = {};
  if (!tasksByDate || typeof tasksByDate !== 'object') return next;
  for (const [key, list] of Object.entries(tasksByDate)) {
    if (Array.isArray(list)) next[key] = list.slice();
  }
  return next;
}

export function createTask(
  value,
  { id = generateId('task'), now = new Date().toISOString() } = {},
) {
  return {
    id,
    title: cleanText(value.title),
    subjectId: value.subjectId ?? null,
    estimateMin: value.estimateMin ?? null,
    completed: false,
    completedAt: null,
    createdAt: now,
  };
}

/** Validates and inserts a to-do in one step. */
export function addTask(
  state,
  dateKey,
  input,
  { id = generateId('task'), now = new Date().toISOString() } = {},
) {
  if (!isValidDateKey(dateKey)) {
    return { state, task: null, errors: { date: 'That date is not valid.' } };
  }
  const validation = validateTaskInput(input, { subjects: state.subjects });
  if (!validation.valid) return { state, task: null, errors: validation.errors };
  const task = createTask(validation.value, { id, now });
  const tasksByDate = insertTask(state.tasksByDate, dateKey, task);
  return { state: { ...state, tasksByDate }, task, errors: null };
}

/** Inserts a task (optionally at a specific index, used for undo). */
export function insertTask(tasksByDate, dateKey, task, index = null) {
  if (!isValidDateKey(dateKey) || !task) return cloneTasksByDate(tasksByDate);
  const next = cloneTasksByDate(tasksByDate);
  const list = next[dateKey] ? next[dateKey].slice() : [];
  if (Number.isInteger(index) && index >= 0 && index < list.length) {
    list.splice(index, 0, task);
  } else {
    list.push(task);
  }
  next[dateKey] = list;
  return next;
}

/** Updates title, optional subject and optional estimate without touching completion. */
export function updateTask(tasksByDate, dateKey, taskId, changes) {
  const next = cloneTasksByDate(tasksByDate);
  const list = next[dateKey];
  if (!list) return next;
  next[dateKey] = list.map((task) => {
    if (task.id !== taskId) return task;
    const updated = { ...task };
    if (typeof changes.title === 'string') updated.title = cleanText(changes.title);
    if (Object.prototype.hasOwnProperty.call(changes, 'subjectId')) {
      updated.subjectId = changes.subjectId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'estimateMin')) {
      updated.estimateMin = changes.estimateMin ?? null;
    }
    return updated;
  });
  return next;
}

/** Flips completion and records/clears completedAt. */
export function toggleTask(tasksByDate, dateKey, taskId, now = new Date().toISOString()) {
  const next = cloneTasksByDate(tasksByDate);
  const list = next[dateKey];
  if (!list) return next;
  next[dateKey] = list.map((task) => {
    if (task.id !== taskId) return task;
    const completed = !task.completed;
    return { ...task, completed, completedAt: completed ? now : null };
  });
  return next;
}

/** Removes a task and drops the date bucket when it becomes empty. */
export function deleteTask(tasksByDate, dateKey, taskId) {
  const next = cloneTasksByDate(tasksByDate);
  const list = next[dateKey];
  if (!list) return next;
  const remaining = list.filter((task) => task.id !== taskId);
  if (remaining.length === 0) delete next[dateKey];
  else next[dateKey] = remaining;
  return next;
}

/* ------------------------------------------------------------------ */
/* Focus timer (timestamps, never tick counters)                       */
/* ------------------------------------------------------------------ */

function timerPlannedMs(timer) {
  return Math.max(1, Number(timer?.plannedMin) || 0) * 60000;
}

export function elapsedBeforePauseMs(timer) {
  return Math.min(timerPlannedMs(timer), Math.max(0, Number(timer?.elapsedBeforePauseMs) || 0));
}

/** Elapsed milliseconds, clamped to the planned duration. */
export function timerElapsedMs(timer, now = Date.now()) {
  if (!timer || typeof timer !== 'object') return 0;
  const planned = timerPlannedMs(timer);
  if (timer.status === 'paused') return Math.min(planned, elapsedBeforePauseMs(timer));
  const runStarted = Number(timer.runStartedAt);
  if (!Number.isFinite(runStarted)) return elapsedBeforePauseMs(timer);
  return Math.min(planned, Math.max(0, elapsedBeforePauseMs(timer) + Math.max(0, now - runStarted)));
}

export function timerRemainingMs(timer, now = Date.now()) {
  if (!timer) return 0;
  return Math.max(0, timerPlannedMs(timer) - timerElapsedMs(timer, now));
}

export function isTimerExpired(timer, now = Date.now()) {
  if (!timer || timer.status !== 'running') return false;
  const endsAt = Number(timer.endsAt);
  return Number.isFinite(endsAt) ? now >= endsAt : timerRemainingMs(timer, now) <= 0;
}

export function startFocus(
  state,
  { subjectId, taskId = null, plannedMin },
  now = Date.now(),
) {
  if (state.timer) return { state, error: 'Finish or discard the current focus session first.' };
  const subject = getSubjectById(state.subjects, subjectId);
  if (!subject) return { state, error: 'Create a subject before starting focus.' };
  const minutes = validateFocusMinutes(plannedMin);
  if (!minutes.valid) return { state, error: minutes.error };

  let linkedTaskId = null;
  if (taskId !== null && taskId !== undefined && String(taskId).trim() !== '') {
    const found = findTaskById(state.tasksByDate, String(taskId));
    if (!found) return { state, error: 'That to-do no longer exists.' };
    if (found.task.subjectId && found.task.subjectId !== subjectId) {
      return { state, error: 'That to-do belongs to another subject.' };
    }
    linkedTaskId = found.task.id;
  }

  const plannedMs = minutes.value * 60000;
  const timer = {
    status: 'running',
    subjectId,
    taskId: linkedTaskId,
    plannedMin: minutes.value,
    startedAt: new Date(now).toISOString(),
    runStartedAt: now,
    elapsedBeforePauseMs: 0,
    endsAt: now + plannedMs,
  };
  return {
    state: {
      ...state,
      timer,
      settings: { ...state.settings, lastSubjectId: subjectId },
    },
    error: null,
  };
}

export function pauseTimer(timer, now = Date.now()) {
  if (!timer || timer.status !== 'running') return timer;
  const elapsed = timerElapsedMs(timer, now);
  return {
    ...timer,
    status: 'paused',
    runStartedAt: null,
    endsAt: null,
    elapsedBeforePauseMs: elapsed,
  };
}

export function resumeTimer(timer, now = Date.now()) {
  if (!timer || timer.status !== 'paused') return timer;
  const elapsed = elapsedBeforePauseMs(timer);
  const plannedMs = timerPlannedMs(timer);
  return {
    ...timer,
    status: 'running',
    runStartedAt: now,
    endsAt: now + Math.max(0, plannedMs - elapsed),
  };
}

export function pauseFocus(state, now = Date.now()) {
  if (!state.timer) return state;
  return { ...state, timer: pauseTimer(state.timer, now) };
}

export function resumeFocus(state, now = Date.now()) {
  if (!state.timer) return state;
  return { ...state, timer: resumeTimer(state.timer, now) };
}

export function discardFocus(state) {
  return state.timer ? { ...state, timer: null } : state;
}

/** Turns an active timer into a finished session. A 0 ms timer records nothing. */
export function finishTimer(timer, now = Date.now(), { id = generateId('sess') } = {}) {
  if (!timer) return { session: null };
  const endsAt = Number(timer.endsAt);
  const effectiveNow =
    timer.status === 'running' && Number.isFinite(endsAt) && now > endsAt ? endsAt : now;
  const elapsedMs = timerElapsedMs(timer, effectiveNow);
  // Sub-second false starts are not worth recording as a session.
  if (elapsedMs < 1000) return { session: null };

  const durationSec = Math.max(1, Math.round(elapsedMs / 1000));
  const started = new Date(timer.startedAt);
  const ended = new Date(effectiveNow);
  const startedValid = !Number.isNaN(started.getTime());
  return {
    session: {
      id,
      subjectId: timer.subjectId ?? null,
      taskId: timer.taskId ?? null,
      dateKey: toDateKey(startedValid ? started : ended),
      startedAt: startedValid ? timer.startedAt : ended.toISOString(),
      endedAt: ended.toISOString(),
      durationSec,
      plannedMin: timer.plannedMin,
    },
  };
}

/** Finish early or on time, save the session and clear the active timer. */
export function finalizeFocus(state, now = Date.now(), { id = generateId('sess') } = {}) {
  if (!state.timer) return { state, session: null };
  const { session } = finishTimer(state.timer, now, { id });
  if (!session) return { state: { ...state, timer: null }, session: null };
  return {
    state: { ...state, sessions: [...state.sessions, session], timer: null },
    session,
  };
}

/** Finalizes a running timer that has reached zero; otherwise a no-op. */
export function completeExpiredFocus(state, now = Date.now(), { id } = {}) {
  if (!state.timer || !isTimerExpired(state.timer, now)) {
    return { state, session: null, completed: false };
  }
  const result = finalizeFocus(state, now, id ? { id } : {});
  return { ...result, completed: true };
}

/* ------------------------------------------------------------------ */
/* Statistics (derived on demand from sessions + to-dos)               */
/* ------------------------------------------------------------------ */

export function getDayStats(state, dateKey) {
  const tasks = getTasksForDate(state, dateKey);
  const total = tasks.length;
  const completed = tasks.filter((task) => task && task.completed === true).length;
  let focusSec = 0;
  let sessionCount = 0;
  for (const session of state?.sessions ?? []) {
    if (!session || session.dateKey !== dateKey) continue;
    focusSec += Math.max(0, Number(session.durationSec) || 0);
    sessionCount += 1;
  }
  const open = tasks.filter((task) => task && !task.completed).length;
  return {
    dateKey,
    total,
    completed,
    remaining: total - completed,
    open,
    focusSec,
    sessionCount,
    active: focusSec > 0 || completed > 0,
  };
}

export function getSubjectFocusSec(sessions, subjectId) {
  let total = 0;
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (session && session.subjectId === subjectId) {
      total += Math.max(0, Number(session.durationSec) || 0);
    }
  }
  return total;
}

export function getSubjectFocusInRange(sessions, subjectId, startKey, endKey) {
  let total = 0;
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (
      session &&
      session.subjectId === subjectId &&
      session.dateKey >= startKey &&
      session.dateKey <= endKey
    ) {
      total += Math.max(0, Number(session.durationSec) || 0);
    }
  }
  return total;
}

/** Consecutive active days ending today (or yesterday while today is still open). */
export function calculateStreak(state, referenceKey) {
  if (!isValidDateKey(referenceKey)) return 0;
  const focusDates = new Set();
  for (const session of state?.sessions ?? []) {
    if (session && isValidDateKey(session.dateKey) && Number(session.durationSec) > 0) {
      focusDates.add(session.dateKey);
    }
  }
  const hasActivity = (key) =>
    focusDates.has(key) ||
    getTasksForDate(state, key).some((task) => task && task.completed === true);

  let cursor = referenceKey;
  if (!hasActivity(cursor)) cursor = addDays(cursor, -1);

  let streak = 0;
  // 4000-day guard protects against corrupt data creating endless loops.
  while (isValidDateKey(cursor) && hasActivity(cursor) && streak < 4000) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Monday–Sunday focus totals for the week containing dateKey. */
export function getWeekFocusSummary(state, dateKey) {
  const keys = getWeekDays(dateKey);
  const days = keys.map((key, index) => {
    const day = getDayStats(state, key);
    const date = fromDateKey(key);
    return {
      ...day,
      weekday: WEEKDAYS[index],
      weekdayIndex: (date.getDay() + 6) % 7,
      dayNumber: date.getDate(),
    };
  });
  let totalFocusSec = 0;
  let activeDays = 0;
  let sessions = 0;
  let maxFocusSec = 0;
  for (const day of days) {
    totalFocusSec += day.focusSec;
    sessions += day.sessionCount;
    if (day.active) activeDays += 1;
    if (day.focusSec > maxFocusSec) maxFocusSec = day.focusSec;
  }
  return {
    days,
    startKey: keys[0] ?? dateKey,
    endKey: keys[6] ?? dateKey,
    totalFocusSec,
    activeDays,
    sessions,
    maxFocusSec,
  };
}

/**
 * Week or month statistics. Focus time is the headline; to-do completion is
 * reported separately and never replaces it.
 */
export function getPeriodStats(state, range, anchorKey, referenceKey = anchorKey) {
  const mode = range === 'month' ? 'month' : 'week';
  const keys = getRangeKeys(anchorKey, mode);
  const keySet = new Set(keys);
  const subjectOrder = new Map(
    sortSubjects(state?.subjects ?? []).map((subject, index) => [subject.id, index]),
  );

  const days = keys.map((dateKey) => {
    const day = getDayStats(state, dateKey);
    const date = fromDateKey(dateKey);
    return {
      ...day,
      weekday: WEEKDAYS[(date.getDay() + 6) % 7],
      dayNumber: date.getDate(),
    };
  });

  let totalFocusSec = 0;
  let sessionCount = 0;
  let activeDays = 0;
  let tasksTotal = 0;
  let tasksCompleted = 0;
  let bestDay = null;
  for (const day of days) {
    totalFocusSec += day.focusSec;
    sessionCount += day.sessionCount;
    tasksTotal += day.total;
    tasksCompleted += day.completed;
    if (day.active) activeDays += 1;
    if (day.focusSec > 0 && (!bestDay || day.focusSec > bestDay.focusSec)) bestDay = day;
  }

  const bySubject = new Map();
  for (const session of state?.sessions ?? []) {
    if (!session || !keySet.has(session.dateKey)) continue;
    const key = session.subjectId ?? '__uncategorized__';
    let entry = bySubject.get(key);
    if (!entry) {
      entry = {
        subjectId: session.subjectId ?? null,
        focusSec: 0,
        sessions: 0,
      };
      bySubject.set(key, entry);
    }
    entry.focusSec += Math.max(0, Number(session.durationSec) || 0);
    entry.sessions += 1;
  }
  const subjects = Array.from(bySubject.values())
    .filter((entry) => entry.focusSec > 0)
    .map((entry) => ({
      ...entry,
      percent: totalFocusSec > 0 ? Math.round((entry.focusSec / totalFocusSec) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.focusSec !== a.focusSec) return b.focusSec - a.focusSec;
      const aOrder = a.subjectId === null ? 99999 : (subjectOrder.get(a.subjectId) ?? 99998);
      const bOrder = b.subjectId === null ? 99999 : (subjectOrder.get(b.subjectId) ?? 99998);
      return aOrder - bOrder;
    });

  return {
    range: mode,
    anchorKey,
    startKey: keys[0] ?? anchorKey,
    endKey: keys[keys.length - 1] ?? anchorKey,
    days,
    totalFocusSec,
    sessionCount,
    activeDays,
    tasksTotal,
    tasksCompleted,
    tasksPercent: tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : 0,
    bestDay,
    subjects,
    streak: calculateStreak(state, referenceKey),
  };
}

/* ------------------------------------------------------------------ */
/* Persistence parsing (tolerant: corrupt data never crashes the app)   */
/* ------------------------------------------------------------------ */

function isIsoDateString(value) {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function normalizeSettings(raw) {
  const goal = Number(raw?.dailyGoalMin);
  const focus = Number(raw?.defaultFocusMin);
  const last =
    typeof raw?.lastSubjectId === 'string' && raw.lastSubjectId.trim()
      ? raw.lastSubjectId
      : null;
  return {
    dailyGoalMin: clampInt(goal, LIMITS.goalMinMin, LIMITS.goalMinMax, DEFAULT_SETTINGS.dailyGoalMin),
    defaultFocusMin: clampInt(
      focus,
      LIMITS.defaultFocusMinMin,
      LIMITS.defaultFocusMinMax,
      DEFAULT_SETTINGS.defaultFocusMin,
    ),
    lastSubjectId: last,
  };
}

function normalizeSubject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = cleanText(raw.name).slice(0, LIMITS.subjectMax);
  if (!id || !name) return null;
  const order = Number(raw.order);
  return {
    id,
    name,
    order: Number.isFinite(order) ? order : 0,
    createdAt: isIsoDateString(raw.createdAt) ? raw.createdAt : new Date(0).toISOString(),
  };
}

function normalizeStoredTask(raw, subjectIds, { legacy = false } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = cleanText(raw.title).slice(0, LIMITS.titleMax);
  if (!id || !title) return null;

  const completed = raw.completed === true;
  const completedAt = completed && isIsoDateString(raw.completedAt) ? raw.completedAt : null;
  const createdAt = isIsoDateString(raw.createdAt) ? raw.createdAt : new Date(0).toISOString();

  if (legacy) {
    const subject = (cleanText(raw.subject) || 'General').slice(0, LIMITS.subjectMax);
    const minutes = Number(raw.minutes);
    const estimateMin = Number.isFinite(minutes)
      ? clampInt(minutes, LIMITS.estimateMinMin, LIMITS.estimateMinMax, 30)
      : 30;
    return { id, title, subject, estimateMin, completed, completedAt, createdAt };
  }

  let subjectId = typeof raw.subjectId === 'string' && raw.subjectId ? raw.subjectId : null;
  if (subjectId && !subjectIds.has(subjectId)) subjectId = null;

  let estimateMin = raw.estimateMin;
  if (estimateMin === null || estimateMin === undefined || estimateMin === '') {
    estimateMin = null;
  } else {
    const numeric = Number(estimateMin);
    estimateMin = Number.isFinite(numeric)
      ? clampInt(numeric, LIMITS.estimateMinMin, LIMITS.estimateMinMax, 30)
      : null;
  }

  return { id, title, subjectId, estimateMin, completed, completedAt, createdAt };
}

function normalizeSession(raw, subjectIds) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !isIsoDateString(raw.startedAt) || !isIsoDateString(raw.endedAt)) return null;
  const duration = Number(raw.durationSec);
  if (!Number.isFinite(duration) || duration <= 0) return null;

  let subjectId = typeof raw.subjectId === 'string' && raw.subjectId ? raw.subjectId : null;
  if (subjectId && !subjectIds.has(subjectId)) subjectId = null;

  const planned = Number(raw.plannedMin);
  const started = new Date(raw.startedAt);
  let dateKey = raw.dateKey;
  if (!isValidDateKey(dateKey)) dateKey = toDateKey(started);
  const endedMs = new Date(raw.endedAt).getTime();
  const durationSec = Math.min(
    24 * 60 * 60,
    Math.max(1, Math.round(duration)),
  );
  // Keep endedAt consistent even if a corrupt payload has endedAt < startedAt.
  const endedAt =
    endedMs >= started.getTime() ? raw.endedAt : new Date(started.getTime() + durationSec * 1000).toISOString();

  return {
    id,
    subjectId,
    taskId: typeof raw.taskId === 'string' && raw.taskId ? raw.taskId : null,
    dateKey,
    startedAt: raw.startedAt,
    endedAt,
    durationSec,
    plannedMin: clampInt(planned, LIMITS.focusMinMin, LIMITS.focusMinMax, 25),
  };
}

function normalizeTimer(raw, subjectIds) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.status !== 'running' && raw.status !== 'paused') return null;
  if (!isIsoDateString(raw.startedAt)) return null;

  let subjectId = typeof raw.subjectId === 'string' && raw.subjectId ? raw.subjectId : null;
  if (subjectId && !subjectIds.has(subjectId)) subjectId = null;

  const plannedMin = clampInt(
    Number(raw.plannedMin),
    LIMITS.focusMinMin,
    LIMITS.focusMinMax,
    25,
  );
  const plannedMs = plannedMin * 60000;
  const elapsed = Math.min(plannedMs, Math.max(0, Number(raw.elapsedBeforePauseMs) || 0));

  if (raw.status === 'paused') {
    return {
      status: 'paused',
      subjectId,
      taskId: typeof raw.taskId === 'string' && raw.taskId ? raw.taskId : null,
      plannedMin,
      startedAt: raw.startedAt,
      runStartedAt: null,
      elapsedBeforePauseMs: elapsed,
      endsAt: null,
    };
  }

  const runStartedAt = Number(raw.runStartedAt);
  const endsAt = Number(raw.endsAt);
  if (!Number.isFinite(runStartedAt) || !Number.isFinite(endsAt)) return null;
  const remaining = Math.max(0, plannedMs - elapsed);
  return {
    status: 'running',
    subjectId,
    taskId: typeof raw.taskId === 'string' && raw.taskId ? raw.taskId : null,
    plannedMin,
    startedAt: raw.startedAt,
    runStartedAt,
    elapsedBeforePauseMs: elapsed,
    endsAt: runStartedAt + remaining,
  };
}

/** Tolerant parser for the studyflow.v2 schema. */
export function parseStoredState(raw) {
  const empty = emptyState();
  if (raw === null || raw === undefined || raw === '') return empty;

  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return empty;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return empty;
  if (!data.tasksByDate || typeof data.tasksByDate !== 'object' || Array.isArray(data.tasksByDate)) {
    return empty;
  }

  const seenSubjects = new Set();
  const subjects = [];
  for (const item of Array.isArray(data.subjects) ? data.subjects : []) {
    const subject = normalizeSubject(item);
    if (!subject || seenSubjects.has(subject.id)) continue;
    seenSubjects.add(subject.id);
    subjects.push(subject);
  }
  const orderedSubjects = subjects
    .map((subject, index) => ({ subject, index }))
    .sort((a, b) => a.subject.order - b.subject.order || a.index - b.index)
    .map(({ subject }, order) => ({ ...subject, order }));
  const subjectIds = new Set(orderedSubjects.map((subject) => subject.id));

  const tasksByDate = {};
  const seenTasks = new Set();
  for (const [dateKey, list] of Object.entries(data.tasksByDate)) {
    if (!isValidDateKey(dateKey) || !Array.isArray(list)) continue;
    const cleanList = [];
    for (const item of list) {
      const task = normalizeStoredTask(item, subjectIds);
      if (!task || seenTasks.has(task.id)) continue;
      seenTasks.add(task.id);
      cleanList.push(task);
    }
    if (cleanList.length > 0) tasksByDate[dateKey] = cleanList;
  }

  const seenSessions = new Set();
  const sessions = [];
  for (const item of Array.isArray(data.sessions) ? data.sessions : []) {
    const session = normalizeSession(item, subjectIds);
    if (!session || seenSessions.has(session.id)) continue;
    seenSessions.add(session.id);
    sessions.push(session);
  }

  const settings = normalizeSettings(data.settings);
  if (!settings.lastSubjectId || !subjectIds.has(settings.lastSubjectId)) {
    settings.lastSubjectId = null;
  }

  return {
    version: STATE_VERSION,
    subjects: orderedSubjects,
    tasksByDate,
    sessions,
    settings,
    timer: normalizeTimer(data.timer, subjectIds),
  };
}

/** Tolerant parser for the legacy studyflow.v1 schema (tasks only). */
export function parseLegacyState(raw) {
  const empty = { version: 1, tasks: {} };
  if (raw === null || raw === undefined || raw === '') return empty;

  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return empty;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return empty;
  if (!data.tasks || typeof data.tasks !== 'object' || Array.isArray(data.tasks)) return empty;

  const tasks = {};
  for (const [dateKey, list] of Object.entries(data.tasks)) {
    if (!isValidDateKey(dateKey) || !Array.isArray(list)) continue;
    const seenIds = new Set();
    const cleanList = [];
    for (const item of list) {
      const task = normalizeStoredTask(item, new Set(), { legacy: true });
      if (!task || seenIds.has(task.id)) continue;
      seenIds.add(task.id);
      cleanList.push(task);
    }
    if (cleanList.length > 0) tasks[dateKey] = cleanList;
  }
  return { version: 1, tasks };
}

/* ------------------------------------------------------------------ */
/* Migration from studyflow.v1                                         */
/* ------------------------------------------------------------------ */

/**
 * Converts legacy tasks into the universal schema. Existing task titles,
 * dates and completion states are preserved. Distinct legacy subject
 * strings become custom subjects in first-seen order.
 */
export function migrateLegacyState(legacyRaw, { nowIso = new Date().toISOString() } = {}) {
  const legacy = parseLegacyState(legacyRaw);
  const subjects = [];
  const subjectByName = new Map();
  const tasksByDate = {};
  const usedTaskIds = new Set();
  let taskCount = 0;

  const dateKeys = Object.keys(legacy.tasks).sort();
  for (const dateKey of dateKeys) {
    const cleanList = [];
    for (const oldTask of legacy.tasks[dateKey]) {
      let subject = subjectByName.get(oldTask.subject.toLowerCase());
      if (!subject) {
        subject = {
          id: `sub-legacy-${subjects.length + 1}`,
          name: oldTask.subject,
          order: subjects.length,
          createdAt: oldTask.createdAt || nowIso,
        };
        subjects.push(subject);
        subjectByName.set(oldTask.subject.toLowerCase(), subject);
      }

      let taskId = oldTask.id;
      let suffix = 2;
      while (usedTaskIds.has(taskId)) taskId = `${oldTask.id}-${suffix++}`;
      usedTaskIds.add(taskId);

      cleanList.push({
        id: taskId,
        title: oldTask.title,
        subjectId: subject.id,
        estimateMin: oldTask.estimateMin ?? null,
        completed: oldTask.completed === true,
        completedAt: oldTask.completedAt ?? null,
        createdAt: oldTask.createdAt,
      });
      taskCount += 1;
    }
    if (cleanList.length > 0) tasksByDate[dateKey] = cleanList;
  }

  const state = emptyState();
  state.subjects = subjects;
  state.tasksByDate = tasksByDate;
  state.settings.lastSubjectId = subjects[0]?.id ?? null;
  return { state, subjectCount: subjects.length, taskCount };
}

/* ------------------------------------------------------------------ */
/* Storage helpers (the only functions that touch a Storage object)     */
/* ------------------------------------------------------------------ */

export function isStateEmpty(state) {
  return (
    (state?.subjects?.length ?? 0) === 0 &&
    Object.keys(state?.tasksByDate ?? {}).length === 0 &&
    (state?.sessions?.length ?? 0) === 0
  );
}

/**
 * Loads v2, or safely migrates v1 without deleting or overwriting the old
 * value. A copy of the old payload is kept at `studyflow.v1.backup`, and an
 * unreadable v2 payload is preserved at `studyflow.v2.corrupt` before any
 * later save could replace it.
 */
/**
 * Classifies a stored v2 string as usable or corrupt. A structurally valid
 * empty state is NOT corrupt; missing optional collections are tolerated.
 */
function inspectStoredV2(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { kind: 'corrupt' };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { kind: 'corrupt' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { kind: 'corrupt' };
  const hasTasksObject =
    data.tasksByDate && typeof data.tasksByDate === 'object' && !Array.isArray(data.tasksByDate);
  const hasKnownCollection =
    hasTasksObject || Array.isArray(data.subjects) || Array.isArray(data.sessions);
  if (!hasKnownCollection) return { kind: 'corrupt' };
  return { kind: 'ok', state: parseStoredState(data) };
}

export function loadState(storage, { nowIso = new Date().toISOString() } = {}) {
  let storageOk = true;
  const read = (key) => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      storageOk = false;
      return null;
    }
  };
  const write = (key, value) => {
    try {
      storage?.setItem(key, value);
      return true;
    } catch {
      storageOk = false;
      return false;
    }
  };

  const rawV2 = read(STORAGE_KEY);
  if (rawV2 !== null) {
    const inspection = inspectStoredV2(rawV2);
    if (inspection.kind === 'ok') {
      return {
        state: inspection.state,
        source: 'v2',
        migrated: false,
        recovered: false,
        storageOk,
      };
    }

    // Preserve the unreadable payload before anything could overwrite it.
    if (read(CORRUPT_BACKUP_KEY) === null) write(CORRUPT_BACKUP_KEY, rawV2);

    // Legacy v1 is kept as a fallback if a corrupt v2 is ever encountered.
    const fallbackV1 = read(LEGACY_STORAGE_KEY);
    if (fallbackV1 !== null) {
      const { state } = migrateLegacyState(fallbackV1, { nowIso });
      if (read(LEGACY_BACKUP_KEY) === null) write(LEGACY_BACKUP_KEY, fallbackV1);
      write(STORAGE_KEY, JSON.stringify(state));
      return {
        state,
        source: 'v1-fallback',
        migrated: true,
        recovered: true,
        storageOk,
      };
    }
    return {
      state: emptyState(),
      source: 'v2-corrupt',
      migrated: false,
      recovered: false,
      corrupt: true,
      storageOk,
    };
  }

  const rawV1 = read(LEGACY_STORAGE_KEY);
  if (rawV1 !== null) {
    const { state } = migrateLegacyState(rawV1, { nowIso });
    if (read(LEGACY_BACKUP_KEY) === null) write(LEGACY_BACKUP_KEY, rawV1);
    write(STORAGE_KEY, JSON.stringify(state));
    return { state, source: 'v1-migrated', migrated: true, recovered: false, storageOk };
  }

  return {
    state: emptyState(),
    source: 'empty',
    migrated: false,
    recovered: false,
    storageOk,
  };
}

export function saveState(storage, state) {
  try {
    const payload = {
      version: STATE_VERSION,
      subjects: state.subjects,
      tasksByDate: state.tasksByDate,
      sessions: state.sessions,
      settings: state.settings,
      timer: state.timer,
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Explicit "Reset all data": clears v1, v2 and backups, then stores an empty v2. */
export function resetStoredData(storage, { nowIso = new Date().toISOString() } = {}) {
  const keys = [STORAGE_KEY, LEGACY_STORAGE_KEY, LEGACY_BACKUP_KEY, CORRUPT_BACKUP_KEY];
  let ok = true;
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      ok = false;
    }
  }
  const empty = emptyState();
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(empty));
  } catch {
    ok = false;
  }
  return { ok, state: empty, nowIso };
}

