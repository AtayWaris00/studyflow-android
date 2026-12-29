/**
 * StudyFlow — pure domain logic (no DOM, no storage side effects).
 * Everything here is deterministic and covered by tests/logic.test.mjs.
 */

export const STORAGE_KEY = 'studyflow.v1';
export const STATE_VERSION = 1;

export const SUBJECT_SUGGESTIONS = Object.freeze([
  'Physics',
  'Chemistry',
  'Mathematics',
  'Biology',
  'English',
  'Computer Science',
  'Accountancy',
  'Business Studies',
  'Economics',
  'History',
  'Geography',
  'Political Science',
  'Physical Education',
  'Other',
]);

export const LIMITS = Object.freeze({
  titleMax: 80,
  subjectMax: 40,
  minutesMin: 5,
  minutesMax: 480,
});

export const WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Local-time YYYY-MM-DD key (never UTC, so "today" matches the student's clock). */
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
  const mondayKey = toDateKey(
    new Date(base.getFullYear(), base.getMonth(), base.getDate() - offsetFromMonday),
  );
  return Array.from({ length: 7 }, (_, index) => addDays(mondayKey, index));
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

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Validates and normalizes raw form input.
 * Returns { valid, errors: { field: message }, value: { title, subject, minutes } }.
 */
export function validateTaskInput(input) {
  const errors = {};
  const title = cleanText(input?.title);
  const subject = cleanText(input?.subject);

  if (!title) {
    errors.title = 'Give this study block a short title.';
  } else if (title.length > LIMITS.titleMax) {
    errors.title = `Keep the title to ${LIMITS.titleMax} characters or fewer.`;
  }

  if (!subject) {
    errors.subject = 'Add a subject, like Physics or English.';
  } else if (subject.length > LIMITS.subjectMax) {
    errors.subject = `Keep the subject to ${LIMITS.subjectMax} characters or fewer.`;
  }

  const rawMinutes = input?.minutes;
  const minutesText =
    rawMinutes === null || rawMinutes === undefined ? '' : String(rawMinutes).trim();
  const minutes = Number(minutesText);

  if (!minutesText || !Number.isFinite(minutes)) {
    errors.minutes = 'Enter how many minutes you plan to study.';
  } else if (!Number.isInteger(minutes)) {
    errors.minutes = 'Use whole minutes only.';
  } else if (minutes < LIMITS.minutesMin || minutes > LIMITS.minutesMax) {
    errors.minutes = `Use between ${LIMITS.minutesMin} and ${LIMITS.minutesMax} minutes.`;
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    value: {
      title,
      subject,
      minutes: valid ? minutes : 0,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Statistics                                                          */
/* ------------------------------------------------------------------ */

/** Daily totals. Completion percentage is by task count (clear to students). */
export function dayStats(tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  let completed = 0;
  let plannedMinutes = 0;
  let completedMinutes = 0;

  for (const task of list) {
    if (!task || typeof task !== 'object') continue;
    const minutes = Number.isFinite(Number(task.minutes))
      ? Math.max(0, Number(task.minutes))
      : 0;
    plannedMinutes += minutes;
    if (task.completed === true) {
      completed += 1;
      completedMinutes += minutes;
    }
  }

  const total = list.filter((task) => task && typeof task === 'object').length;
  return {
    total,
    completed,
    remaining: total - completed,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    plannedMinutes,
    completedMinutes,
  };
}

/**
 * Consecutive active days ending today (or yesterday if today is still empty).
 * A day is active when at least one task on it is completed.
 */
export function calculateStreak(tasksByDate, referenceKey) {
  if (!isValidDateKey(referenceKey)) return 0;
  const hasActivity = (key) => dayStats(tasksByDate?.[key] ?? []).completed > 0;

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

/** Aggregated stats for the Monday–Sunday week containing dateKey. */
export function getWeekStats(tasksByDate, dateKey) {
  const keys = getWeekDays(dateKey);
  const days = keys.map((key, index) => {
    const stats = dayStats(tasksByDate?.[key] ?? []);
    return {
      dateKey: key,
      weekday: WEEKDAYS[index],
      dayNumber: fromDateKey(key).getDate(),
      ...stats,
    };
  });

  let total = 0;
  let completed = 0;
  let plannedMinutes = 0;
  let completedMinutes = 0;
  let bestDay = null;

  for (const day of days) {
    total += day.total;
    completed += day.completed;
    plannedMinutes += day.plannedMinutes;
    completedMinutes += day.completedMinutes;
    if (day.completed > 0) {
      const isBetter =
        !bestDay ||
        day.completedMinutes > bestDay.completedMinutes ||
        (day.completedMinutes === bestDay.completedMinutes &&
          day.percent > bestDay.percent) ||
        (day.completedMinutes === bestDay.completedMinutes &&
          day.percent === bestDay.percent &&
          day.completed > bestDay.completed);
      if (isBetter) bestDay = day;
    }
  }

  return {
    days,
    total,
    completed,
    remaining: total - completed,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    plannedMinutes,
    completedMinutes,
    activeDays: days.filter((day) => day.completed > 0).length,
    bestDay,
  };
}

/* ------------------------------------------------------------------ */
/* Immutable task reducers                                             */
/* ------------------------------------------------------------------ */

export function generateId() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneTasksByDate(tasksByDate) {
  const next = {};
  if (!tasksByDate || typeof tasksByDate !== 'object') return next;
  for (const [key, list] of Object.entries(tasksByDate)) {
    if (Array.isArray(list)) next[key] = list.slice();
  }
  return next;
}

export function createTask(input, { id = generateId(), now = new Date().toISOString() } = {}) {
  return {
    id,
    title: cleanText(input.title),
    subject: cleanText(input.subject),
    minutes: Number(input.minutes),
    completed: false,
    completedAt: null,
    createdAt: now,
  };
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

/** Updates title, subject and minutes of one task without touching completion state. */
export function updateTask(tasksByDate, dateKey, taskId, changes) {
  const next = cloneTasksByDate(tasksByDate);
  const list = next[dateKey];
  if (!list) return next;
  next[dateKey] = list.map((task) => {
    if (task.id !== taskId) return task;
    const updated = { ...task };
    if (typeof changes.title === 'string') updated.title = cleanText(changes.title);
    if (typeof changes.subject === 'string') updated.subject = cleanText(changes.subject);
    if (Number.isFinite(Number(changes.minutes))) updated.minutes = Number(changes.minutes);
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
  if (remaining.length === 0) {
    delete next[dateKey];
  } else {
    next[dateKey] = remaining;
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Persistence parsing                                                 */
/* ------------------------------------------------------------------ */

function isIsoDateString(value) {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function normalizeStoredTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = cleanText(raw.title).slice(0, LIMITS.titleMax);
  if (!id || !title) return null;

  const subject = (cleanText(raw.subject) || 'General').slice(0, LIMITS.subjectMax);
  let minutes = Number(raw.minutes);
  if (!Number.isFinite(minutes)) minutes = 30;
  minutes = Math.min(LIMITS.minutesMax, Math.max(LIMITS.minutesMin, Math.round(minutes)));

  const completed = raw.completed === true;
  const completedAt =
    completed && isIsoDateString(raw.completedAt) ? raw.completedAt : null;
  const createdAt = isIsoDateString(raw.createdAt)
    ? raw.createdAt
    : new Date(0).toISOString();

  return { id, title, subject, minutes, completed, completedAt, createdAt };
}

/** Tolerant parser: corrupt or partially invalid storage never crashes the app. */
export function parseStoredState(raw) {
  const empty = { version: STATE_VERSION, tasks: {} };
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
  if (!data.tasks || typeof data.tasks !== 'object' || Array.isArray(data.tasks)) {
    return empty;
  }

  const tasks = {};
  for (const [dateKey, list] of Object.entries(data.tasks)) {
    if (!isValidDateKey(dateKey) || !Array.isArray(list)) continue;
    const seenIds = new Set();
    const cleanList = [];
    for (const item of list) {
      const task = normalizeStoredTask(item);
      if (!task || seenIds.has(task.id)) continue;
      seenIds.add(task.id);
      cleanList.push(task);
    }
    if (cleanList.length > 0) tasks[dateKey] = cleanList;
  }

  return { version: STATE_VERSION, tasks };
}

/* ------------------------------------------------------------------ */
/* First-run sample plan                                               */
/* ------------------------------------------------------------------ */

/** Realistic starter data so the dashboard is alive on first launch. */
export function createSampleState(now = new Date()) {
  const todayKey = toDateKey(now);
  const yesterdayKey = addDays(todayKey, -1);

  const at = (dateKey, hour, minute) => {
    const date = fromDateKey(dateKey);
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
  };

  const make = (dateKey, index, title, subject, minutes, completed) => ({
    id: `sample-${dateKey}-${index}`,
    title,
    subject,
    minutes,
    completed,
    completedAt: completed ? at(dateKey, 18, index * 5) : null,
    createdAt: at(dateKey, 7, index * 3),
  });

  return {
    version: STATE_VERSION,
    tasks: {
      [yesterdayKey]: [
        make(yesterdayKey, 1, 'Read Current Electricity notes', 'Physics', 35, true),
        make(yesterdayKey, 2, 'Solve Matrices worksheet', 'Mathematics', 40, true),
        make(yesterdayKey, 3, 'Learn Aldehydes & Ketones nomenclature', 'Chemistry', 25, false),
      ],
      [todayKey]: [
        make(todayKey, 1, 'Solve Electrostatics PYQs (2020–2025)', 'Physics', 45, true),
        make(todayKey, 2, 'Revise Organic Chemistry reaction mechanisms', 'Chemistry', 30, true),
        make(todayKey, 3, 'Practice definite integrals — Exercise 7.10', 'Mathematics', 60, false),
        make(todayKey, 4, 'Write summary of Flamingo Chapter 1', 'English', 25, false),
        make(todayKey, 5, 'Draw Genetics pedigree charts from NCERT', 'Biology', 40, false),
      ],
    },
  };
}
