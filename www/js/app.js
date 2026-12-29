/**
 * StudyFlow — UI controller.
 *
 * Rendering strategy:
 *  - The static shell in index.html paints immediately (never a blank dark
 *    startup). JS only fills the active screen and mutates the specific nodes
 *    that changed; there is no full-page re-render.
 *  - Focus timing is derived from timestamps in logic.js. A single ticker runs
 *    only while a timer is actively running; paused/idle states schedule no
 *    interval at all.
 *  - Storage writes happen only on meaningful user transitions.
 */

import {
  FOCUS_PRESETS,
  LIMITS,
  UNCATEGORIZED_LABEL,
  WEEKDAYS,
  addDays,
  addSubject,
  addTask,
  calculateStreak,
  completeExpiredFocus,
  deleteSubject,
  deleteTask,
  discardFocus,
  finalizeFocus,
  findTaskById,
  formatClock,
  formatDuration,
  formatMinutes,
  fromDateKey,
  getDayStats,
  getPeriodStats,
  getSubjectById,
  getSubjectFocusInRange,
  getSubjectFocusSec,
  getTasksForDate,
  getWeekDays,
  getWeekFocusSummary,
  isTimerExpired,
  isValidDateKey,
  listOpenTasksForSubject,
  listTasksForSubject,
  loadState,
  moveSubject,
  pauseFocus,
  renameSubject,
  resetStoredData,
  resumeFocus,
  saveState,
  shiftPeriodKey,
  startFocus,
  subjectHue,
  timerElapsedMs,
  timerRemainingMs,
  toDateKey,
  toggleTask,
  updateTask,
  validateFocusMinutes,
  validateSettingsInput,
  validateSubjectName,
  validateTaskInput,
} from './logic.js';

const APP_VERSION = '2.0.0';

/* ----------------------------- DOM helpers ------------------------------ */

const byId = (id) => document.getElementById(id);

const dom = {
  screens: {
    today: byId('screenToday'),
    subjects: byId('screenSubjects'),
    focus: byId('screenFocus'),
    stats: byId('screenStats'),
    settings: byId('screenSettings'),
  },
  sidebarLinks: Array.from(document.querySelectorAll('.side-link[data-nav]')),
  tabLinks: Array.from(document.querySelectorAll('.tab-link[data-nav]')),

  // Today
  topbarDateText: byId('topbarDateText'),
  todayEyebrow: byId('todayEyebrow'),
  todayTitle: byId('todayTitle'),
  todayDate: byId('todayDate'),
  todayStatus: byId('todayStatus'),
  todayStartFocusBtn: byId('todayStartFocusBtn'),
  todayQuickAddBtn: byId('todayQuickAddBtn'),
  todayRing: byId('todayRing'),
  todayRingCircle: byId('todayRingCircle'),
  todayRingPercent: byId('todayRingPercent'),
  todayRingCaption: byId('todayRingCaption'),
  todayMilestone: byId('todayMilestone'),
  todayHero: document.querySelector('.hero'),
  todayNoSubjects: byId('todayNoSubjects'),
  todaySubjectForm: byId('todaySubjectForm'),
  todaySubjectInput: byId('todaySubjectInput'),
  todaySubjectError: byId('todaySubjectError'),
  statFocusToday: byId('statFocusToday'),
  statTasksDone: byId('statTasksDone'),
  statStreak: byId('statStreak'),
  todayTaskCount: byId('todayTaskCount'),
  todayTaskDetailsBtn: byId('todayTaskDetailsBtn'),
  quickAddForm: byId('quickAddForm'),
  quickAddTitle: byId('quickAddTitle'),
  quickAddSubject: byId('quickAddSubject'),
  quickAddError: byId('quickAddError'),
  prevDayBtn: byId('prevDayBtn'),
  nextDayBtn: byId('nextDayBtn'),
  dateNavLabel: byId('dateNavLabel'),
  jumpTodayBtn: byId('jumpTodayBtn'),
  taskFilters: byId('taskFilters'),
  taskList: byId('taskList'),
  todayWeekRange: byId('todayWeekRange'),
  todayWeekTotal: byId('todayWeekTotal'),
  todayWeekChart: byId('todayWeekChart'),
  todayWeekActive: byId('todayWeekActive'),
  storageNote: byId('storageNote'),

  // Subjects
  subjectsListView: byId('subjectsListView'),
  subjectDetailView: byId('subjectDetailView'),
  addSubjectForm: byId('addSubjectForm'),
  newSubjectName: byId('newSubjectName'),
  subjectFormError: byId('subjectFormError'),
  subjectsEmpty: byId('subjectsEmpty'),
  subjectList: byId('subjectList'),
  detailBackBtn: byId('detailBackBtn'),
  detailDot: byId('detailDot'),
  detailName: byId('detailName'),
  detailStartFocusBtn: byId('detailStartFocusBtn'),
  detailAddTaskBtn: byId('detailAddTaskBtn'),
  detailTotalFocus: byId('detailTotalFocus'),
  detailWeekFocus: byId('detailWeekFocus'),
  detailPending: byId('detailPending'),
  detailSessionsCount: byId('detailSessionsCount'),
  detailRenameBtn: byId('detailRenameBtn'),
  detailDeleteBtn: byId('detailDeleteBtn'),
  detailTaskList: byId('detailTaskList'),
  detailTasksEmpty: byId('detailTasksEmpty'),
  detailSessionList: byId('detailSessionList'),
  detailSessionsEmpty: byId('detailSessionsEmpty'),

  // Focus
  focusSetup: byId('focusSetup'),
  focusActive: byId('focusActive'),
  focusComplete: byId('focusComplete'),
  focusSubjectSelect: byId('focusSubjectSelect'),
  focusAddSubjectToggle: byId('focusAddSubjectToggle'),
  focusSubjectHint: byId('focusSubjectHint'),
  focusNewSubjectForm: byId('focusNewSubjectForm'),
  focusNewSubjectInput: byId('focusNewSubjectInput'),
  focusNewSubjectError: byId('focusNewSubjectError'),
  focusTaskSelect: byId('focusTaskSelect'),
  focusPresets: byId('focusPresets'),
  focusCustomMinutes: byId('focusCustomMinutes'),
  focusSetupError: byId('focusSetupError'),
  focusStartBtn: byId('focusStartBtn'),
  focusPreviewTime: byId('focusPreviewTime'),
  focusActiveEyebrow: byId('focusActiveEyebrow'),
  focusActiveDot: byId('focusActiveDot'),
  focusActiveSubject: byId('focusActiveSubject'),
  focusActiveTask: byId('focusActiveTask'),
  focusActiveMeta: byId('focusActiveMeta'),
  focusTimerCircle: byId('focusTimerCircle'),
  focusTimerDisplay: byId('focusTimerDisplay'),
  focusTimerStatus: byId('focusTimerStatus'),
  focusPauseBtn: byId('focusPauseBtn'),
  focusPauseLabel: byId('focusPauseLabel'),
  focusFinishBtn: byId('focusFinishBtn'),
  focusDiscardBtn: byId('focusDiscardBtn'),
  focusCompleteSummary: byId('focusCompleteSummary'),
  focusCompleteTask: byId('focusCompleteTask'),
  focusCompleteTaskTitle: byId('focusCompleteTaskTitle'),
  focusCompleteTaskDoneBtn: byId('focusCompleteTaskDoneBtn'),
  focusAgainBtn: byId('focusAgainBtn'),

  // Stats
  statsRangeControl: byId('statsRangeControl'),
  statsPrevBtn: byId('statsPrevBtn'),
  statsNextBtn: byId('statsNextBtn'),
  statsTodayBtn: byId('statsTodayBtn'),
  statsPeriodLabel: byId('statsPeriodLabel'),
  statsFocusTotal: byId('statsFocusTotal'),
  statsSessions: byId('statsSessions'),
  statsActiveDays: byId('statsActiveDays'),
  statsStreak: byId('statsStreak'),
  statsBestDay: byId('statsBestDay'),
  statsChartSub: byId('statsChartSub'),
  statsChart: byId('statsChart'),
  statsChartHint: byId('statsChartHint'),
  statsSubjectBreakdown: byId('statsSubjectBreakdown'),
  statsSubjectEmpty: byId('statsSubjectEmpty'),
  statsTasksValue: byId('statsTasksValue'),
  statsTasksBar: byId('statsTasksBar'),
  statsTasksNote: byId('statsTasksNote'),

  // Settings
  settingsForm: byId('settingsForm'),
  settingsDailyGoal: byId('settingsDailyGoal'),
  settingsDailyGoalError: byId('settingsDailyGoalError'),
  settingsDefaultFocus: byId('settingsDefaultFocus'),
  settingsDefaultFocusError: byId('settingsDefaultFocusError'),
  settingsStorageNote: byId('settingsStorageNote'),
  resetAllBtn: byId('resetAllBtn'),
  aboutVersion: byId('aboutVersion'),

  // Timer pill
  timerPill: byId('timerPill'),
  timerPillOpen: byId('timerPillOpen'),
  timerPillDot: byId('timerPillDot'),
  timerPillSubject: byId('timerPillSubject'),
  timerPillState: byId('timerPillState'),
  timerPillTime: byId('timerPillTime'),
  timerPillToggle: byId('timerPillToggle'),
  timerPillToggleIcon: byId('timerPillToggleIcon'),

  // Toast
  toast: byId('toast'),
  toastIconUse: byId('toastIconUse'),
  toastMessage: byId('toastMessage'),
  toastAction: byId('toastAction'),

  // Dialogs
  taskDialog: byId('taskDialog'),
  taskDialogEyebrow: byId('taskDialogEyebrow'),
  taskDialogTitle: byId('taskDialogTitle'),
  taskForm: byId('taskForm'),
  taskTitle: byId('taskTitle'),
  taskTitleError: byId('taskTitleError'),
  taskSubjectSelect: byId('taskSubjectSelect'),
  taskSubjectError: byId('taskSubjectError'),
  taskEstimate: byId('taskEstimate'),
  taskEstimateError: byId('taskEstimateError'),
  taskDateLabel: byId('taskDateLabel'),
  closeTaskDialogBtn: byId('closeTaskDialogBtn'),
  cancelTaskBtn: byId('cancelTaskBtn'),
  saveTaskLabel: byId('saveTaskLabel'),

  subjectRenameDialog: byId('subjectRenameDialog'),
  subjectRenameForm: byId('subjectRenameForm'),
  subjectRenameInput: byId('subjectRenameInput'),
  subjectRenameError: byId('subjectRenameError'),
  closeSubjectRenameBtn: byId('closeSubjectRenameBtn'),
  cancelSubjectRenameBtn: byId('cancelSubjectRenameBtn'),

  subjectDeleteDialog: byId('subjectDeleteDialog'),
  subjectDeleteForm: byId('subjectDeleteForm'),
  subjectDeleteText: byId('subjectDeleteText'),
  subjectDeleteTarget: byId('subjectDeleteTarget'),
  cancelDeleteSubjectBtn: byId('cancelDeleteSubjectBtn'),

  confirmDialog: byId('confirmDialog'),
  confirmIconUse: byId('confirmIconUse'),
  confirmTitle: byId('confirmTitle'),
  confirmText: byId('confirmText'),
  confirmOkLabel: byId('confirmOkLabel'),
  cancelConfirmBtn: byId('cancelConfirmBtn'),
  confirmOkBtn: byId('confirmOkBtn'),

  resetDialog: byId('resetDialog'),
  resetForm: byId('resetForm'),
  resetConfirmInput: byId('resetConfirmInput'),
  resetConfirmBtn: byId('resetConfirmBtn'),
  cancelResetBtn: byId('cancelResetBtn'),

  taskItemTemplate: byId('taskItemTemplate'),
  subjectItemTemplate: byId('subjectItemTemplate'),
};

/* --------------------------- App-level state ----------------------------- */

let state;
let storageOk = true;
let currentScreen = 'today';
let currentSubjectId = null;

let todayKey = toDateKey();
let viewedDateKey = todayKey;

let taskFilter = 'all';
let statsRange = 'week';
let statsAnchorKey = todayKey;

let selectedFocusSubjectId = '';
let selectedFocusTaskId = '';
let focusSetupMinutes = 25;
let focusDurationMode = 'preset'; // 'preset' | 'custom'
let focusCustomValue = '';
let focusCompleteVisible = false;
let lastCompletedSessionId = null;

let tickerId = null;
let toastTimer = null;
let toastActionHandler = null;
let taskDialogState = null;
let renameSubjectId = null;
let pendingConfirm = null;

/* ------------------------------ Formatters ------------------------------- */

const fmtFullDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});
const fmtFullDateYear = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});
const fmtShortDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const fmtShortDateYear = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const fmtMonthYear = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const fmtMonthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmtClock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

const HOUR_MS = 60 * 60 * 1000;

function formatLongDate(dateKey, { withYear = false } = {}) {
  const date = fromDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return '';
  if (withYear || date.getFullYear() !== new Date().getFullYear()) {
    return fmtFullDateYear.format(date);
  }
  return fmtFullDate.format(date);
}

function formatTaskDate(dateKey) {
  const date = fromDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return dateKey;
  if (date.getFullYear() !== new Date().getFullYear()) return fmtShortDateYear.format(date);
  return fmtShortDate.format(date);
}

function taskDateLabel(dateKey) {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, -1)) return 'Yesterday';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  return formatTaskDate(dateKey);
}

function formatTimeRange(startKey, endKey) {
  return `${fmtMonthDay.format(fromDateKey(startKey))} – ${fmtMonthDay.format(fromDateKey(endKey))}`;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function subjectLabel(subjectId) {
  return getSubjectById(state.subjects, subjectId)?.name ?? UNCATEGORIZED_LABEL;
}

function setSubjectHue(element, subjectId) {
  const hue = subjectHue(subjectId);
  element.style.setProperty('--subject-hue', String(hue));
  return hue;
}

/* -------------------------------- Toast ---------------------------------- */

const TOAST_ICONS = {
  success: '#icon-check',
  info: '#icon-info',
  danger: '#icon-x',
};

function hideToast() {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastActionHandler = null;
  dom.toast.hidden = true;
  dom.toastAction.hidden = true;
}

function showToast(message, options = {}) {
  const { actionLabel = null, onAction = null, type = 'success', duration = 3600 } = options;
  const wasHidden = dom.toast.hidden;
  if (toastTimer) clearTimeout(toastTimer);

  dom.toastMessage.textContent = message;
  dom.toast.classList.toggle('is-danger', type === 'danger');
  dom.toast.classList.toggle('is-info', type === 'info');
  dom.toastIconUse.setAttribute('href', TOAST_ICONS[type] ?? TOAST_ICONS.success);

  toastActionHandler = typeof onAction === 'function' ? onAction : null;
  dom.toastAction.hidden = !toastActionHandler;
  dom.toastAction.textContent = actionLabel ?? 'Undo';

  if (wasHidden) {
    dom.toast.hidden = false;
  }
  // No forced reflow: re-showing an already visible toast just swaps content.
  toastTimer = setTimeout(
    () => {
      hideToast();
    },
    toastActionHandler ? Math.max(duration, 5200) : duration,
  );
}

/* ------------------------------ Persistence ------------------------------ */

function refreshStorageStatus() {
  const note = storageOk
    ? 'Saved privately on this device'
    : 'Storage unavailable—changes may not be saved after closing.';
  dom.storageNote.textContent = note;
  dom.settingsStorageNote.textContent = note;
  dom.settingsStorageNote.classList.toggle('is-warning', !storageOk);
}

function persist() {
  const ok = saveState(localStorage, state);
  if (!ok && storageOk) {
    storageOk = false;
    refreshStorageStatus();
  }
  return ok;
}

function persistOrWarn() {
  const ok = persist();
  if (!ok) showToast('Could not save on this device. Storage may be full.', { type: 'danger' });
  return ok;
}

/* ------------------------------- Routing --------------------------------- */

function screenFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [screen, ...rest] = raw.split('/');
  const name = ['today', 'subjects', 'focus', 'stats', 'settings'].includes(screen)
    ? screen
    : 'today';
  let detail = null;
  if (name === 'subjects' && rest.length > 0) {
    try {
      detail = decodeURIComponent(rest.join('/'));
    } catch {
      detail = null;
    }
  }
  return { screen: name, detail };
}

function updateNavActive(screen) {
  for (const link of [...dom.sidebarLinks, ...dom.tabLinks]) {
    const target = link.dataset.nav;
    const active = target === screen;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function navigate(screen, detail = null) {
  const hash =
    screen === 'subjects' && detail ? `#/subjects/${encodeURIComponent(detail)}` : `#/${screen}`;
  if (window.location.hash === hash) {
    applyRoute();
  } else {
    window.location.hash = hash;
  }
}

function applyRoute() {
  const dateChanged = refreshCurrentDateKeys();
  const { screen, detail } = screenFromHash();
  const previousScreen = currentScreen;
  const previousSubjectId = currentSubjectId;
  const screenChanged = screen !== currentScreen;

  if (previousScreen === 'focus' && screen !== 'focus') {
    focusCompleteVisible = false;
    lastCompletedSessionId = null;
  }

  if (screen === 'subjects' && detail) {
    const subject = getSubjectById(state.subjects, detail);
    if (!subject) {
      navigate('subjects');
      return;
    }
    currentSubjectId = detail;
  } else if (screen === 'subjects') {
    currentSubjectId = null;
  }

  const detailChanged = screen === 'subjects' && (detail ?? null) !== (previousSubjectId ?? null);
  currentScreen = screen;

  for (const [name, element] of Object.entries(dom.screens)) {
    element.hidden = name !== screen;
  }
  updateNavActive(screen);

  if (screenChanged || detailChanged || dateChanged) {
    // Intentional instant jump to the top of a newly selected tab/route. Global
    // smooth scrolling is deliberately disabled so this cannot animate.
    try {
      window.scrollTo(0, 0);
    } catch {
      // Non-layout environments (e.g. unit tests) may not implement scrolling.
    }
  }

  renderScreen(screen);
}

function renderScreen(screen) {
  if (screen === 'today') renderTodayScreen();
  else if (screen === 'subjects') renderSubjectsScreen();
  else if (screen === 'focus') renderFocusScreen();
  else if (screen === 'stats') renderStatsScreen();
  else if (screen === 'settings') renderSettingsScreen();
}

function refreshVisibleScreen() {
  renderScreen(currentScreen);
}

/* ------------------------- Date rollover + timer ------------------------- */

function refreshCurrentDateKeys() {
  const nowKey = toDateKey();
  if (nowKey === todayKey) return false;
  const previousToday = todayKey;
  todayKey = nowKey;
  if (viewedDateKey === previousToday) viewedDateKey = nowKey;
  if (statsAnchorKey === previousToday) statsAnchorKey = nowKey;
  return true;
}

function startTicker() {
  if (tickerId !== null) return;
  tickerId = setInterval(tickTimer, 250);
}

function stopTicker() {
  if (tickerId !== null) {
    clearInterval(tickerId);
    tickerId = null;
  }
}

function syncTicker() {
  if (state.timer && state.timer.status === 'running') startTicker();
  else stopTicker();
}

function tickTimer() {
  if (!state.timer) {
    stopTicker();
    updateTimerPill();
    return;
  }
  const now = Date.now();
  if (state.timer.status === 'running' && isTimerExpired(state.timer, now)) {
    completeActiveTimer(now);
    return;
  }
  updateTimerDisplays(now);
}

function completeActiveTimer(now = Date.now()) {
  const result = completeExpiredFocus(state, now);
  if (!result.completed) return false;
  state = result.state;
  lastCompletedSessionId = result.session?.id ?? null;
  focusCompleteVisible = Boolean(result.session) && currentScreen === 'focus';
  persist();
  syncTicker();
  updateTimerPill();
  if (currentScreen === 'focus') renderFocusScreen();
  if (result.session) {
    showToast(`Focus session saved: ${formatDuration(result.session.durationSec)}`, {
      type: 'success',
    });
  }
  return true;
}

function reconcileTimerOnResume() {
  if (!state.timer) return;
  if (state.timer.status === 'running' && isTimerExpired(state.timer, Date.now())) {
    completeActiveTimer();
  } else {
    syncTicker();
    updateTimerDisplays();
  }
}

/* ------------------------- Shared task rendering ------------------------- */

function fillSubjectOptions(select, selectedValue, { includeNone = true, noneLabel = 'No subject' } = {}) {
  const fragment = document.createDocumentFragment();
  if (includeNone) {
    const none = document.createElement('option');
    none.value = '';
    none.textContent = noneLabel;
    fragment.appendChild(none);
  }
  for (const subject of state.subjects) {
    const option = document.createElement('option');
    option.value = subject.id;
    option.textContent = subject.name;
    fragment.appendChild(option);
  }
  select.replaceChildren(fragment);
  const allowed = new Set(['', ...state.subjects.map((subject) => subject.id)]);
  select.value = allowed.has(selectedValue) ? selectedValue : '';
}

function createTaskElement(task, dateKey, { showDate = false } = {}) {
  const fragment = dom.taskItemTemplate.content.cloneNode(true);
  const article = fragment.querySelector('.task-item');
  article.dataset.taskId = task.id;
  article.dataset.dateKey = dateKey;
  article.classList.toggle('is-done', task.completed === true);

  const check = article.querySelector('[data-action="toggle"]');
  check.setAttribute('aria-pressed', task.completed ? 'true' : 'false');
  check.setAttribute(
    'aria-label',
    `${task.completed ? 'Mark as to do' : 'Complete'}: ${task.title}`,
  );

  article.querySelector('.task-item__title').textContent = task.title;

  const subjectChip = article.querySelector('.task-subject');
  const subject = getSubjectById(state.subjects, task.subjectId);
  if (task.subjectId === null || task.subjectId === undefined) {
    subjectChip.hidden = true;
  } else {
    subjectChip.classList.toggle('is-unassigned', !subject);
    article.querySelector('.task-subject__name').textContent = subject
      ? subject.name
      : UNCATEGORIZED_LABEL;
    setSubjectHue(article, subject ? subject.id : null);
  }

  const dateEl = article.querySelector('.task-date');
  if (showDate) {
    dateEl.hidden = false;
    dateEl.textContent = taskDateLabel(dateKey);
  } else {
    dateEl.hidden = true;
  }

  const estimate = article.querySelector('.task-estimate');
  if (Number.isFinite(task.estimateMin) && task.estimateMin > 0) {
    estimate.hidden = false;
    article.querySelector('.task-estimate__text').textContent = `${task.estimateMin}m`;
  } else {
    estimate.hidden = true;
  }

  const editBtn = article.querySelector('[data-action="edit"]');
  editBtn.setAttribute('aria-label', `Edit to-do: ${task.title}`);
  const deleteBtn = article.querySelector('[data-action="delete"]');
  deleteBtn.setAttribute('aria-label', `Delete to-do: ${task.title}`);

  return article;
}

function renderTaskList(container, tasks, { showDate = false, dateKey = null, emptyText = null } = {}) {
  const fragment = document.createDocumentFragment();
  for (const task of tasks) {
    fragment.appendChild(createTaskElement(task, task.dateKey ?? dateKey, { showDate }));
  }
  if (tasks.length === 0 && emptyText) {
    const empty = document.createElement('p');
    empty.className = 'inline-empty';
    empty.textContent = emptyText;
    fragment.appendChild(empty);
  }
  container.replaceChildren(fragment);
}

/* ------------------------------ Today view ------------------------------- */

function syncQuickAddSubjects() {
  const previous = dom.quickAddSubject.value;
  const valid = state.subjects.some((subject) => subject.id === previous);
  fillSubjectOptions(dom.quickAddSubject, valid ? previous : '', {
    includeNone: true,
    noneLabel: state.subjects.length > 0 ? 'No subject' : 'No subjects yet',
  });
}

function updateDateNav() {
  dom.dateNavLabel.textContent = taskDateLabel(viewedDateKey);
  dom.jumpTodayBtn.hidden = viewedDateKey === todayKey;
  dom.nextDayBtn.setAttribute('aria-label', `Next day: ${taskDateLabel(addDays(viewedDateKey, 1))}`);
  dom.prevDayBtn.setAttribute(
    'aria-label',
    `Previous day: ${taskDateLabel(addDays(viewedDateKey, -1))}`,
  );
}

function renderTodayHeader() {
  dom.topbarDateText.textContent = formatTaskDate(todayKey);
  dom.todayDate.textContent = formatLongDate(todayKey, { withYear: true });
  dom.todayEyebrow.textContent = 'Today';
}

function renderTodaySummary() {
  const goalMin = state.settings.dailyGoalMin;
  const goalSec = goalMin * 60;
  const day = getDayStats(state, todayKey);
  const percentRaw = goalSec > 0 ? (day.focusSec / goalSec) * 100 : 0;
  let percent = Math.min(100, Math.round(percentRaw));
  if (day.focusSec > 0 && percent === 0) percent = 1;

  dom.todayRingPercent.textContent = String(percent);
  dom.todayRingCaption.textContent = `of ${formatMinutes(goalMin)} goal`;
  dom.todayRingCircle.style.strokeDashoffset = String(100 - percent);
  dom.todayRing.setAttribute('aria-valuenow', String(percent));
  dom.todayRing.setAttribute(
    'aria-valuetext',
    `${Math.round(day.focusSec / 60)} of ${goalMin} minutes focused today`,
  );
  dom.todayHero.classList.toggle('is-complete', percent >= 100);

  if (percent >= 100) {
    dom.todayMilestone.textContent = 'Daily focus goal complete. Anything more is a bonus.';
  } else if (percent >= 50) {
    dom.todayMilestone.textContent = "You're over halfway to today's goal.";
  } else if (percent > 0) {
    dom.todayMilestone.textContent = "You're building momentum. Keep going.";
  } else {
    dom.todayMilestone.textContent = 'Start with just a few minutes.';
  }

  dom.todayNoSubjects.hidden = state.subjects.length > 0;

  if (state.timer) {
    const timerSubject = getSubjectById(state.subjects, state.timer.subjectId);
    const verb = state.timer.status === 'paused' ? 'Paused' : 'Focusing';
    dom.todayStatus.textContent = `${verb} on ${timerSubject?.name ?? UNCATEGORIZED_LABEL}. Your timer keeps running across tabs.`;
  } else if (state.subjects.length === 0) {
    dom.todayStatus.textContent =
      'Create your first subject to start focusing. To-dos are completely optional.';
  } else if (day.focusSec > 0) {
    dom.todayStatus.textContent = `${formatDuration(day.focusSec)} focused today. Start another session whenever you're ready—to-dos stay optional.`;
  } else {
    dom.todayStatus.textContent =
      'Pick a subject and start a focus session. To-dos are optional.';
  }

  dom.statFocusToday.textContent = formatDuration(day.focusSec);
  dom.statTasksDone.textContent = `${day.completed}/${day.total}`;
  const streak = calculateStreak(state, todayKey);
  dom.statStreak.textContent = `${streak} ${streak === 1 ? 'day' : 'days'}`;

  renderTodayWeekSummary();
}

function renderTodayWeekSummary() {
  const week = getWeekFocusSummary(state, todayKey);
  dom.todayWeekRange.textContent = formatTimeRange(week.startKey, week.endKey);
  dom.todayWeekTotal.textContent = formatDuration(week.totalFocusSec);
  dom.todayWeekActive.textContent = String(week.activeDays);

  const fragment = document.createDocumentFragment();
  week.days.forEach((day, index) => {
    const item = document.createElement('div');
    item.className = 'mini-day';
    item.classList.toggle('is-empty', day.focusSec <= 0);
    item.classList.toggle('is-today', day.dateKey === todayKey);
    item.title = `${day.weekday}: ${formatDuration(day.focusSec)}`;

    const track = document.createElement('div');
    track.className = 'mini-day__track';
    const fill = document.createElement('span');
    fill.className = 'mini-day__fill';
    const level = week.maxFocusSec > 0 ? day.focusSec / week.maxFocusSec : 0;
    fill.style.setProperty('--level', String(Math.max(0, Math.min(1, level))));
    track.appendChild(fill);

    const label = document.createElement('span');
    label.className = 'mini-day__label';
    label.textContent = WEEKDAYS[index];

    item.append(track, label);
    fragment.appendChild(item);
  });
  dom.todayWeekChart.replaceChildren(fragment);
  dom.todayWeekChart.setAttribute(
    'aria-label',
    `Daily focus this week: ${formatDuration(week.totalFocusSec)} across ${plural(week.activeDays, 'active day')}.`,
  );
}

function renderTodayTasks() {
  const allTasks = getTasksForDate(state, viewedDateKey);
  const pending = allTasks.filter((task) => !task.completed);
  const done = allTasks.filter((task) => task.completed);
  const counts = { all: allTasks.length, pending: pending.length, done: done.length };

  dom.todayTaskCount.textContent = plural(allTasks.length, 'to-do', 'to-dos');
  for (const button of dom.taskFilters.querySelectorAll('[data-filter]')) {
    const filter = button.dataset.filter;
    const active = filter === taskFilter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    const count = button.querySelector('[data-count]');
    if (count) count.textContent = String(counts[filter] ?? 0);
  }

  let visible;
  let emptyText;
  if (taskFilter === 'pending') {
    visible = pending;
    emptyText =
      allTasks.length > 0
        ? 'All to-dos for this day are done.'
        : 'No to-dos for this day. They are optional—focus time comes first.';
  } else if (taskFilter === 'done') {
    visible = done;
    emptyText =
      allTasks.length > 0
        ? 'Nothing completed for this day yet.'
        : 'No to-dos for this day. They are optional—focus time comes first.';
  } else {
    visible = allTasks;
    emptyText = 'No to-dos for this day yet. Add one above, or just start focusing—to-dos are optional.';
  }

  renderTaskList(dom.taskList, visible, {
    showDate: false,
    dateKey: viewedDateKey,
    emptyText,
  });
}

function renderTodayScreen() {
  renderTodayHeader();
  syncQuickAddSubjects();
  updateDateNav();
  renderTodaySummary();
  renderTodayTasks();
}

function clearFieldError(input, errorEl) {
  errorEl.textContent = '';
  input.classList.remove('is-invalid');
  input.removeAttribute('aria-invalid');
}

/* ------------------------ Task dialog & changes -------------------------- */

function openTaskDialog({ dateKey = todayKey, task = null, subjectId = null } = {}) {
  if (!isValidDateKey(dateKey)) dateKey = todayKey;
  const editing = Boolean(task);
  taskDialogState = {
    mode: editing ? 'edit' : 'add',
    dateKey,
    taskId: task?.id ?? null,
  };

  dom.taskDialogEyebrow.textContent = editing ? 'Edit to-do' : 'New to-do';
  dom.taskDialogTitle.textContent = editing ? 'Edit to-do' : 'Add a to-do';
  dom.saveTaskLabel.textContent = editing ? 'Save changes' : 'Save to-do';
  dom.taskTitle.value = task?.title ?? '';
  dom.taskEstimate.value =
    Number.isFinite(task?.estimateMin) && task.estimateMin > 0 ? String(task.estimateMin) : '';
  fillSubjectOptions(dom.taskSubjectSelect, editing ? task.subjectId ?? '' : subjectId ?? '', {
    includeNone: true,
    noneLabel: 'No subject',
  });
  dom.taskDateLabel.textContent = `For ${taskDateLabel(dateKey)}`;

  clearFieldError(dom.taskTitle, dom.taskTitleError);
  clearFieldError(dom.taskSubjectSelect, dom.taskSubjectError);
  clearFieldError(dom.taskEstimate, dom.taskEstimateError);

  if (!dom.taskDialog.open) dom.taskDialog.showModal();
  dom.taskTitle.focus();
}

function closeTaskDialog() {
  if (dom.taskDialog.open) dom.taskDialog.close();
  taskDialogState = null;
}

function refreshAfterTaskChange() {
  if (currentScreen === 'today') {
    renderTodaySummary();
    renderTodayTasks();
  } else if (currentScreen === 'subjects') {
    renderSubjectsScreen();
  } else if (currentScreen === 'stats') {
    renderStatsScreen();
  }
}

function restoreTasksSnapshot(snapshot) {
  const validIds = new Set(state.subjects.map((subject) => subject.id));
  const restored = {};
  for (const [dateKey, list] of Object.entries(snapshot ?? {})) {
    if (!Array.isArray(list)) continue;
    restored[dateKey] = list.map((task) =>
      task.subjectId === null || validIds.has(task.subjectId)
        ? task
        : { ...task, subjectId: null },
    );
  }
  state = { ...state, tasksByDate: restored };
}

function focusTaskAction(taskId, action) {
  for (const item of document.querySelectorAll('.task-item')) {
    if (item.dataset.taskId !== taskId) continue;
    const button = item.querySelector(`[data-action="${action}"]`);
    if (button) button.focus({ preventScroll: true });
    return;
  }
}

function handleTaskListClick(event) {
  const actionButton = event.target.closest('[data-action]');
  const item = event.target.closest('.task-item');
  if (!actionButton || !item) return;

  const action = actionButton.dataset.action;
  const taskId = item.dataset.taskId;
  const dateKey = item.dataset.dateKey;
  if (!taskId || !dateKey) return;

  if (action === 'toggle') {
    const before = state.tasksByDate;
    const nextByDate = toggleTask(state.tasksByDate, dateKey, taskId, new Date().toISOString());
    const toggled = nextByDate[dateKey]?.find((task) => task.id === taskId);
    if (!toggled) return;
    state = { ...state, tasksByDate: nextByDate };
    persistOrWarn();
    refreshAfterTaskChange();
    focusTaskAction(taskId, 'toggle');
    showToast(toggled.completed ? 'To-do completed' : 'Marked as to do', {
      onAction: () => {
        restoreTasksSnapshot(before);
        persist();
        refreshAfterTaskChange();
        hideToast();
      },
    });
    return;
  }

  if (action === 'edit') {
    const task = state.tasksByDate?.[dateKey]?.find((entry) => entry.id === taskId);
    if (task) openTaskDialog({ dateKey, task });
    return;
  }

  if (action === 'delete') {
    const before = state.tasksByDate;
    state = { ...state, tasksByDate: deleteTask(state.tasksByDate, dateKey, taskId) };
    persistOrWarn();
    refreshAfterTaskChange();
    showToast('To-do deleted', {
      type: 'info',
      onAction: () => {
        restoreTasksSnapshot(before);
        persist();
        refreshAfterTaskChange();
        hideToast();
      },
    });
  }
}

/* ------------------------------ Subjects --------------------------------- */

function renderSubjectsScreen() {
  if (currentSubjectId) {
    const subject = getSubjectById(state.subjects, currentSubjectId);
    if (subject) {
      dom.subjectsListView.hidden = true;
      dom.subjectDetailView.hidden = false;
      renderSubjectDetail(subject);
      return;
    }
    currentSubjectId = null;
  }
  dom.subjectsListView.hidden = false;
  dom.subjectDetailView.hidden = true;
  renderSubjectsList();
}

function renderSubjectsList() {
  const hasSubjects = state.subjects.length > 0;
  dom.subjectsEmpty.hidden = hasSubjects;
  dom.subjectList.hidden = !hasSubjects;

  const week = getWeekFocusSummary(state, todayKey);
  const fragment = document.createDocumentFragment();

  state.subjects.forEach((subject, index) => {
    const node = dom.subjectItemTemplate.content.cloneNode(true);
    const card = node.querySelector('.subject-card');
    card.dataset.subjectId = subject.id;
    setSubjectHue(card, subject.id);

    card.querySelector('.subject-card__name').textContent = subject.name;
    const weekSec = getSubjectFocusInRange(
      state.sessions,
      subject.id,
      week.startKey,
      week.endKey,
    );
    card.querySelector('.subject-card__week').textContent = `${formatDuration(weekSec)} this week`;
    const pending = listOpenTasksForSubject(state, subject.id).length;
    card.querySelector('.subject-card__pending').textContent = `${pending} open`;

    const mainBtn = card.querySelector('[data-action="open-subject"]');
    mainBtn.setAttribute('aria-label', `Open ${subject.name}`);
    const focusBtn = card.querySelector('[data-action="quick-focus"]');
    focusBtn.setAttribute('aria-label', `Start focus on ${subject.name}`);
    const upBtn = card.querySelector('[data-action="move-up"]');
    upBtn.disabled = index === 0;
    upBtn.setAttribute('aria-label', `Move ${subject.name} up`);
    const downBtn = card.querySelector('[data-action="move-down"]');
    downBtn.disabled = index === state.subjects.length - 1;
    downBtn.setAttribute('aria-label', `Move ${subject.name} down`);
    card
      .querySelector('[data-action="rename-subject"]')
      .setAttribute('aria-label', `Rename ${subject.name}`);
    card
      .querySelector('[data-action="delete-subject"]')
      .setAttribute('aria-label', `Delete ${subject.name}`);

    fragment.appendChild(node);
  });
  dom.subjectList.replaceChildren(fragment);
}

function renderSubjectDetail(subject) {
  setSubjectHue(dom.detailDot, subject.id);
  dom.detailName.textContent = subject.name;

  const week = getWeekFocusSummary(state, todayKey);
  const totalSec = getSubjectFocusSec(state.sessions, subject.id);
  const weekSec = getSubjectFocusInRange(state.sessions, subject.id, week.startKey, week.endKey);
  const subjectTasks = listTasksForSubject(state, subject.id);
  const openCount = subjectTasks.filter((task) => !task.completed).length;
  const sessions = state.sessions
    .filter((session) => session.subjectId === subject.id)
    .slice()
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));

  dom.detailTotalFocus.textContent = formatDuration(totalSec);
  dom.detailWeekFocus.textContent = formatDuration(weekSec);
  dom.detailPending.textContent = String(openCount);
  dom.detailSessionsCount.textContent = String(sessions.length);

  dom.detailTasksEmpty.hidden = subjectTasks.length > 0;
  renderTaskList(dom.detailTaskList, subjectTasks, { showDate: true });

  dom.detailSessionsEmpty.hidden = sessions.length > 0;
  const maxSessions = 30;
  const sessionFragment = document.createDocumentFragment();
  for (const session of sessions.slice(0, maxSessions)) {
    const row = document.createElement('div');
    row.className = 'session-row';

    const dateWrap = document.createElement('div');
    dateWrap.className = 'session-row__date';
    const day = document.createElement('span');
    day.className = 'session-row__day';
    day.textContent = taskDateLabel(session.dateKey);
    const time = document.createElement('span');
    time.className = 'session-row__time';
    const started = new Date(session.startedAt);
    const startedLabel = Number.isNaN(started.getTime()) ? '' : fmtClock.format(started);
    time.textContent = `${formatTaskDate(session.dateKey)}${startedLabel ? ` · ${startedLabel}` : ''}`;
    dateWrap.append(day, time);

    const duration = document.createElement('span');
    const plannedSec = Math.max(1, Number(session.plannedMin) || 0) * 60;
    const early = session.durationSec + 1 < plannedSec;
    duration.className = `session-row__duration${early ? ' is-early' : ''}`;
    duration.textContent = early
      ? `${formatDuration(session.durationSec)} of ${session.plannedMin}m`
      : formatDuration(session.durationSec);

    row.append(dateWrap, duration);
    sessionFragment.appendChild(row);
  }
  if (sessions.length > maxSessions) {
    const more = document.createElement('p');
    more.className = 'inline-empty';
    more.textContent = `Showing the latest ${maxSessions} of ${sessions.length} sessions.`;
    sessionFragment.appendChild(more);
  }
  dom.detailSessionList.replaceChildren(sessionFragment);
}

function openRenameSubjectDialog(subjectId) {
  const subject = getSubjectById(state.subjects, subjectId);
  if (!subject) return;
  renameSubjectId = subjectId;
  dom.subjectRenameInput.value = subject.name;
  clearFieldError(dom.subjectRenameInput, dom.subjectRenameError);
  if (!dom.subjectRenameDialog.open) dom.subjectRenameDialog.showModal();
  dom.subjectRenameInput.focus();
  dom.subjectRenameInput.select();
}

function openDeleteSubjectDialog(subjectId) {
  const subject = getSubjectById(state.subjects, subjectId);
  if (!subject) return;
  const taskCount = listTasksForSubject(state, subject.id).length;
  const sessionCount = state.sessions.filter((session) => session.subjectId === subject.id).length;
  dom.subjectDeleteDialog.dataset.subjectId = subject.id;
  dom.subjectDeleteText.textContent =
    `Deleting “${subject.name}” keeps its history. ` +
    `${plural(taskCount, 'to-do', 'to-dos')} and ${plural(sessionCount, 'session')} ` +
    'will move to the subject you choose below.';

  const others = state.subjects.filter((item) => item.id !== subject.id);
  const fragment = document.createDocumentFragment();
  for (const other of others) {
    const option = document.createElement('option');
    option.value = other.id;
    option.textContent = other.name;
    fragment.appendChild(option);
  }
  const uncategorized = document.createElement('option');
  uncategorized.value = 'uncategorized';
  uncategorized.textContent = UNCATEGORIZED_LABEL;
  fragment.appendChild(uncategorized);
  dom.subjectDeleteTarget.replaceChildren(fragment);
  dom.subjectDeleteTarget.value = others[0]?.id ?? 'uncategorized';

  if (!dom.subjectDeleteDialog.open) dom.subjectDeleteDialog.showModal();
}

function handleSubjectListClick(event) {
  const actionButton = event.target.closest('[data-action]');
  const card = event.target.closest('.subject-card');
  if (!actionButton || !card) return;
  const subjectId = card.dataset.subjectId;
  const action = actionButton.dataset.action;
  if (!subjectId) return;

  if (action === 'open-subject') {
    navigate('subjects', subjectId);
    return;
  }
  if (action === 'quick-focus') {
    beginFocus(subjectId, null, state.settings.defaultFocusMin);
    return;
  }
  if (action === 'move-up' || action === 'move-down') {
    const direction = action === 'move-up' ? -1 : 1;
    const result = moveSubject(state, subjectId, direction);
    if (!result.moved) return;
    state = result.state;
    persistOrWarn();
    renderSubjectsList();
    // Keep keyboard focus on the reordered item's move controls.
    const movedCard = Array.from(dom.subjectList.querySelectorAll('.subject-card')).find(
      (entry) => entry.dataset.subjectId === subjectId,
    );
    if (movedCard) {
      const same = movedCard.querySelector(`[data-action="${action}"]`);
      const other = movedCard.querySelector(
        `[data-action="${action === 'move-up' ? 'move-down' : 'move-up'}"]`,
      );
      if (same && !same.disabled) same.focus();
      else if (other && !other.disabled) other.focus();
    }
    return;
  }
  if (action === 'rename-subject') {
    openRenameSubjectDialog(subjectId);
    return;
  }
  if (action === 'delete-subject') {
    openDeleteSubjectDialog(subjectId);
  }
}

/* -------------------------------- Focus ---------------------------------- */

function setFocusDuration(minutes) {
  focusSetupMinutes = minutes;
  if (FOCUS_PRESETS.includes(minutes)) {
    focusDurationMode = 'preset';
    focusCustomValue = '';
  } else {
    focusDurationMode = 'custom';
    focusCustomValue = String(minutes);
  }
}

function plannedFocusPreviewMinutes() {
  if (focusDurationMode === 'preset') return focusSetupMinutes;
  const validation = validateFocusMinutes(focusCustomValue);
  return validation.valid ? validation.value : null;
}

function updateFocusDurationUI() {
  for (const button of dom.focusPresets.querySelectorAll('[data-focus-minutes]')) {
    const selected =
      focusDurationMode === 'preset' && Number(button.dataset.focusMinutes) === focusSetupMinutes;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
  dom.focusCustomMinutes.value = focusDurationMode === 'custom' ? focusCustomValue : '';
  const minutes = plannedFocusPreviewMinutes();
  dom.focusPreviewTime.textContent = minutes ? formatClock(minutes * 60) : '--:--';
}

function syncFocusSubjectOptions() {
  const hasSubjects = state.subjects.length > 0;
  let chosen = selectedFocusSubjectId;
  if (!hasSubjects) {
    chosen = '';
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'No subjects yet';
    dom.focusSubjectSelect.replaceChildren(option);
    dom.focusSubjectSelect.disabled = true;
  } else {
    if (!getSubjectById(state.subjects, chosen)) {
      chosen =
        (getSubjectById(state.subjects, state.settings.lastSubjectId)?.id) ?? state.subjects[0].id;
    }
    fillSubjectOptions(dom.focusSubjectSelect, chosen, {
      includeNone: false,
      noneLabel: '',
    });
    dom.focusSubjectSelect.disabled = false;
  }
  selectedFocusSubjectId = chosen;
  dom.focusSubjectHint.textContent = hasSubjects
    ? 'Choose any subject, or create a new one inline.'
    : 'Starting focus needs a subject. Create your first one inline—it only takes a name.';
}

function syncFocusTaskOptions() {
  const subjectId = selectedFocusSubjectId;
  const openTasks = [];
  if (subjectId) {
    for (const [dateKey, list] of Object.entries(state.tasksByDate ?? {})) {
      if (!Array.isArray(list)) continue;
      for (const task of list) {
        if (!task || task.completed) continue;
        if (task.subjectId === subjectId || task.subjectId === null || task.subjectId === undefined) {
          openTasks.push({ ...task, dateKey });
        }
      }
    }
  }
  openTasks.sort(
    (a, b) =>
      b.dateKey.localeCompare(a.dateKey) ||
      String(a.createdAt).localeCompare(String(b.createdAt)),
  );

  const fragment = document.createDocumentFragment();
  const none = document.createElement('option');
  none.value = '';
  none.textContent = openTasks.length > 0 ? 'No to-do linked' : 'No open to-dos for this subject';
  fragment.appendChild(none);
  for (const task of openTasks) {
    const option = document.createElement('option');
    option.value = task.id;
    option.textContent = `${task.title} · ${taskDateLabel(task.dateKey)}`;
    fragment.appendChild(option);
  }
  dom.focusTaskSelect.replaceChildren(fragment);
  const valid = openTasks.some((task) => task.id === selectedFocusTaskId);
  selectedFocusTaskId = valid ? selectedFocusTaskId : '';
  dom.focusTaskSelect.value = selectedFocusTaskId;
  dom.focusTaskSelect.disabled = openTasks.length === 0;
}

function syncFocusSetupFields() {
  dom.focusNewSubjectForm.hidden = true;
  dom.focusNewSubjectInput.value = '';
  clearFieldError(dom.focusNewSubjectInput, dom.focusNewSubjectError);
  dom.focusSetupError.textContent = '';
  dom.focusCustomMinutes.classList.remove('is-invalid');
  dom.focusCustomMinutes.removeAttribute('aria-invalid');
  syncFocusSubjectOptions();
  syncFocusTaskOptions();
  updateFocusDurationUI();
}

function renderFocusScreen() {
  const active = Boolean(state.timer);
  const completed = lastCompletedSessionId
    ? state.sessions.find((session) => session.id === lastCompletedSessionId) ?? null
    : null;
  const showComplete = !active && focusCompleteVisible && Boolean(completed);

  dom.focusSetup.hidden = active || showComplete;
  dom.focusActive.hidden = !active;
  dom.focusComplete.hidden = !showComplete;

  if (active) {
    renderFocusActive();
    updateTimerDisplays();
  } else if (showComplete) {
    renderFocusComplete(completed);
  } else {
    syncFocusSetupFields();
  }
}

function renderFocusActive() {
  const timer = state.timer;
  if (!timer) return;
  const paused = timer.status === 'paused';
  const subject = getSubjectById(state.subjects, timer.subjectId);
  const subjectName = subject?.name ?? UNCATEGORIZED_LABEL;

  dom.focusActive.classList.toggle('is-paused', paused);
  dom.focusActiveEyebrow.textContent = paused ? 'Session paused' : 'Session in progress';
  setSubjectHue(dom.focusActiveDot, subject?.id ?? null);
  dom.focusActiveSubject.textContent = subjectName;
  dom.focusTimerStatus.textContent = paused ? 'Paused' : 'Focusing';
  dom.focusPauseLabel.textContent = paused ? 'Resume' : 'Pause';
  dom.focusPauseBtn
    .querySelector('use')
    ?.setAttribute('href', paused ? '#icon-play' : '#icon-pause');

  const linked = findTaskById(state.tasksByDate, timer.taskId);
  if (timer.taskId && linked) {
    dom.focusActiveTask.hidden = false;
    dom.focusActiveTask.textContent = linked.task.completed
      ? `${linked.task.title} · done`
      : linked.task.title;
  } else {
    dom.focusActiveTask.hidden = true;
    dom.focusActiveTask.textContent = '';
  }
  updateTimerDisplays();
}

function updateTimerDisplays(now = Date.now()) {
  const timer = state.timer;
  if (!timer) return;
  const elapsedMs = timerElapsedMs(timer, now);
  const remainingMs = timerRemainingMs(timer, now);
  const plannedMs = Math.max(1, Number(timer.plannedMin) || 0) * 60000;
  const elapsedFraction = Math.min(1, Math.max(0, elapsedMs / plannedMs));
  const clock = formatClock(remainingMs / 1000);

  if (currentScreen === 'focus' && !dom.focusActive.hidden) {
    if (dom.focusTimerDisplay.textContent !== clock) dom.focusTimerDisplay.textContent = clock;
    dom.focusTimerCircle.style.strokeDashoffset = String(elapsedFraction * 100);
    const meta = `${formatClock(elapsedMs / 1000)} focused of ${timer.plannedMin}m planned`;
    if (dom.focusActiveMeta.textContent !== meta) dom.focusActiveMeta.textContent = meta;
  }
  updateTimerPill(now);
}

function updateTimerPill() {
  const timer = state.timer;
  if (!timer) {
    dom.timerPill.hidden = true;
    return;
  }
  const paused = timer.status === 'paused';
  const subject = getSubjectById(state.subjects, timer.subjectId);
  const subjectName = subject?.name ?? UNCATEGORIZED_LABEL;
  const clock = formatClock(timerRemainingMs(timer, Date.now()) / 1000);

  dom.timerPill.hidden = false;
  dom.timerPill.classList.toggle('is-paused', paused);
  setSubjectHue(dom.timerPill, subject?.id ?? null);
  if (dom.timerPillSubject.textContent !== subjectName) {
    dom.timerPillSubject.textContent = subjectName;
  }
  const stateLabel = paused ? 'Paused' : 'Focusing';
  if (dom.timerPillState.textContent !== stateLabel) dom.timerPillState.textContent = stateLabel;
  if (dom.timerPillTime.textContent !== clock) dom.timerPillTime.textContent = clock;
  dom.timerPillToggleIcon.setAttribute('href', paused ? '#icon-play' : '#icon-pause');
  dom.timerPillToggle.setAttribute('aria-label', paused ? 'Resume focus' : 'Pause focus');
  dom.timerPillOpen.setAttribute('aria-label', `Open focus timer for ${subjectName}`);
}

function renderFocusComplete(session) {
  const subject = getSubjectById(state.subjects, session.subjectId);
  dom.focusCompleteSummary.textContent = subject
    ? `${formatDuration(session.durationSec)} focused on ${subject.name}.`
    : `${formatDuration(session.durationSec)} of focus saved.`;

  const linked = findTaskById(state.tasksByDate, session.taskId);
  if (session.taskId && linked) {
    dom.focusCompleteTask.hidden = false;
    dom.focusCompleteTaskTitle.textContent = linked.task.title;
    dom.focusCompleteTaskDoneBtn.hidden = linked.task.completed === true;
  } else {
    dom.focusCompleteTask.hidden = true;
    dom.focusCompleteTaskTitle.textContent = '';
  }
}

function beginFocus(subjectId, taskId = null, plannedMin = state.settings.defaultFocusMin, errorEl = null) {
  const result = startFocus(state, { subjectId, taskId, plannedMin }, Date.now());
  if (result.error) {
    if (errorEl) {
      errorEl.textContent = result.error;
      showToast(result.error, { type: 'info' });
    } else {
      showToast(result.error, { type: 'info' });
      navigate('focus');
    }
    return false;
  }
  state = result.state;
  selectedFocusSubjectId = subjectId;
  selectedFocusTaskId = taskId ?? '';
  focusCompleteVisible = false;
  lastCompletedSessionId = null;
  persistOrWarn();
  syncTicker();
  updateTimerPill();
  navigate('focus');
  if (currentScreen === 'focus') renderFocusScreen();
  return true;
}

function toggleTimerPause() {
  if (!state.timer) return;
  const now = Date.now();
  const wasRunning = state.timer.status === 'running';
  state = wasRunning ? pauseFocus(state, now) : resumeFocus(state, now);
  persistOrWarn();
  syncTicker();
  if (currentScreen === 'focus') renderFocusActive();
  else updateTimerDisplays(now);
  updateTimerPill();
}

function finishFocusEarly() {
  if (!state.timer) return;
  const now = Date.now();
  if (timerElapsedMs(state.timer, now) < 1000) {
    showToast('Focus for at least a second before finishing.', { type: 'info' });
    return;
  }
  const result = finalizeFocus(state, now);
  state = result.state;
  lastCompletedSessionId = result.session?.id ?? null;
  focusCompleteVisible = Boolean(result.session);
  persistOrWarn();
  stopTicker();
  updateTimerPill();
  renderFocusScreen();
  if (result.session) {
    showToast(`Focus session saved: ${formatDuration(result.session.durationSec)}`);
  }
}

function discardFocusSession() {
  if (!state.timer) return;
  openConfirm({
    title: 'Discard focus session?',
    text: 'This session will not be saved to your stats or history.',
    confirmLabel: 'Discard',
    icon: '#icon-x',
    onConfirm: () => {
      state = discardFocus(state);
      persistOrWarn();
      stopTicker();
      updateTimerPill();
      focusCompleteVisible = false;
      renderFocusScreen();
      showToast('Focus session discarded', { type: 'info' });
    },
  });
}

/* -------------------------------- Stats ---------------------------------- */

function periodLabelFor(period) {
  if (period.range === 'month') {
    return fmtMonthYear.format(fromDateKey(period.anchorKey));
  }
  const start = fromDateKey(period.startKey);
  const end = fromDateKey(period.endKey);
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();
  const currentYear = new Date().getFullYear();
  const base = `${fmtMonthDay.format(start)} – ${fmtMonthDay.format(end)}`;
  if (startYear !== endYear) {
    return `${fmtMonthDay.format(start)}, ${startYear} – ${fmtMonthDay.format(end)}, ${endYear}`;
  }
  return startYear === currentYear ? base : `${base}, ${endYear}`;
}

function renderStatsScreen() {
  const period = getPeriodStats(state, statsRange, statsAnchorKey, todayKey);
  const currentPeriod = getPeriodStats(state, statsRange, todayKey, todayKey);

  for (const button of dom.statsRangeControl.querySelectorAll('[data-stats-range]')) {
    const active = button.dataset.statsRange === statsRange;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  dom.statsPeriodLabel.textContent = periodLabelFor(period);
  const isCurrent =
    period.startKey === currentPeriod.startKey && period.endKey === currentPeriod.endKey;
  dom.statsTodayBtn.disabled = isCurrent;

  dom.statsFocusTotal.textContent = formatDuration(period.totalFocusSec);
  dom.statsSessions.textContent = String(period.sessionCount);
  dom.statsActiveDays.textContent = String(period.activeDays);
  dom.statsStreak.textContent = String(period.streak);
  dom.statsBestDay.textContent = period.bestDay
    ? `Best ${formatDuration(period.bestDay.focusSec)}`
    : '—';
  if (period.bestDay) {
    dom.statsBestDay.title = `${formatLongDate(period.bestDay.dateKey)}: ${formatDuration(period.bestDay.focusSec)}`;
  } else {
    dom.statsBestDay.removeAttribute('title');
  }

  dom.statsChartSub.textContent =
    statsRange === 'month'
      ? 'Focus time for each day this month'
      : 'Focus time for each day this week';
  dom.statsChartHint.textContent =
    statsRange === 'month'
      ? 'Tap any day to open its to-dos. Bars scroll sideways on small screens.'
      : 'Tap any day to open its to-dos.';

  const maxFocus = period.days.reduce((max, day) => Math.max(max, day.focusSec), 0);
  const chartFragment = document.createDocumentFragment();
  for (const day of period.days) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chart-day';
    button.dataset.date = day.dateKey;
    button.classList.toggle('is-empty', day.focusSec <= 0);
    button.classList.toggle('is-today', day.dateKey === todayKey);
    const labelDate = formatLongDate(day.dateKey);
    const accessible = `${labelDate}: ${formatDuration(day.focusSec)} focus, ${plural(day.sessionCount, 'session')}`;
    button.setAttribute('aria-label', accessible);
    button.title = `${labelDate}: ${formatDuration(day.focusSec)}`;

    const plot = document.createElement('span');
    plot.className = 'chart-day__plot';
    const bar = document.createElement('span');
    bar.className = 'chart-day__bar';
    const level = maxFocus > 0 ? day.focusSec / maxFocus : 0;
    bar.style.setProperty('--level', String(Math.max(0, Math.min(1, level))));
    plot.appendChild(bar);

    const label = document.createElement('span');
    label.className = 'chart-day__label';
    label.textContent = statsRange === 'month' ? String(day.dayNumber) : day.weekday;

    button.append(plot, label);
    chartFragment.appendChild(button);
  }
  dom.statsChart.replaceChildren(chartFragment);

  const hasSubjectsBreakdown = period.subjects.length > 0;
  dom.statsSubjectEmpty.hidden = hasSubjectsBreakdown;
  dom.statsSubjectBreakdown.hidden = !hasSubjectsBreakdown;
  const breakdownFragment = document.createDocumentFragment();
  for (const entry of period.subjects) {
    const subject = getSubjectById(state.subjects, entry.subjectId);
    const row = document.createElement('div');
    row.className = 'breakdown-row';
    setSubjectHue(row, subject?.id ?? null);

    const top = document.createElement('div');
    top.className = 'breakdown-row__top';
    const name = document.createElement('span');
    name.className = 'breakdown-row__name';
    const dot = document.createElement('span');
    dot.className = 'subject-dot';
    dot.setAttribute('aria-hidden', 'true');
    const nameText = document.createElement('span');
    nameText.textContent = subject ? subject.name : UNCATEGORIZED_LABEL;
    name.append(dot, nameText);
    const value = document.createElement('span');
    value.className = 'breakdown-row__value';
    value.textContent = `${formatDuration(entry.focusSec)} · ${entry.percent}%`;
    top.append(name, value);

    const track = document.createElement('div');
    track.className = 'breakdown-row__track';
    const fill = document.createElement('span');
    fill.className = 'breakdown-row__fill';
    fill.style.width = `${Math.max(2, entry.percent)}%`;
    track.appendChild(fill);

    const meta = document.createElement('span');
    meta.className = 'breakdown-row__meta';
    meta.textContent = `${plural(entry.sessions, 'session')} · ${entry.percent}% of focused time`;

    row.append(top, track, meta);
    breakdownFragment.appendChild(row);
  }
  dom.statsSubjectBreakdown.replaceChildren(breakdownFragment);

  dom.statsTasksValue.textContent = `${period.tasksCompleted}/${period.tasksTotal}`;
  dom.statsTasksBar.style.width = `${period.tasksPercent}%`;
  dom.statsTasksNote.textContent =
    period.tasksTotal === 0
      ? 'No to-dos in this period. That is completely fine—focus time stands on its own.'
      : `${period.tasksCompleted} of ${period.tasksTotal} to-dos completed in this period. To-dos are optional and never replace focus time.`;
}

/* ------------------------------- Settings -------------------------------- */

function renderSettingsScreen() {
  dom.settingsDailyGoal.value = String(state.settings.dailyGoalMin);
  dom.settingsDefaultFocus.value = String(state.settings.defaultFocusMin);
  clearFieldError(dom.settingsDailyGoal, dom.settingsDailyGoalError);
  clearFieldError(dom.settingsDefaultFocus, dom.settingsDefaultFocusError);
  dom.aboutVersion.textContent = `Version ${APP_VERSION}`;
  refreshStorageStatus();
}

function openResetDialog() {
  dom.resetConfirmInput.value = '';
  dom.resetConfirmBtn.disabled = true;
  if (!dom.resetDialog.open) dom.resetDialog.showModal();
  dom.resetConfirmInput.focus();
}

/* ----------------------------- Confirm dialog ---------------------------- */

function openConfirm({ title, text, confirmLabel = 'Delete', icon = '#icon-trash', onConfirm }) {
  pendingConfirm = typeof onConfirm === 'function' ? onConfirm : null;
  dom.confirmTitle.textContent = title;
  dom.confirmText.textContent = text;
  dom.confirmIconUse.setAttribute('href', icon);
  dom.confirmOkLabel.textContent = confirmLabel;
  if (!dom.confirmDialog.open) dom.confirmDialog.showModal();
  dom.cancelConfirmBtn.focus();
}

function closeConfirmDialog() {
  pendingConfirm = null;
  if (dom.confirmDialog.open) dom.confirmDialog.close();
}

/* ------------------------------ Event wiring ----------------------------- */

function bindEventListeners() {
  // Navigation
  window.addEventListener('hashchange', applyRoute);

  document.addEventListener('click', (event) => {
    const navTarget = event.target.closest('[data-nav]');
    if (!navTarget) return;
    if (navTarget.tagName === 'A' && navTarget.getAttribute('href')) return;
    event.preventDefault();
    navigate(navTarget.dataset.nav);
  });

  // Today — subjects & quick add
  dom.todaySubjectInput.addEventListener('input', () =>
    clearFieldError(dom.todaySubjectInput, dom.todaySubjectError),
  );
  dom.todaySubjectForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = addSubject(state, dom.todaySubjectInput.value);
    if (result.error) {
      dom.todaySubjectError.textContent = result.error;
      dom.todaySubjectInput.classList.add('is-invalid');
      dom.todaySubjectInput.setAttribute('aria-invalid', 'true');
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.todaySubjectInput.value = '';
    clearFieldError(dom.todaySubjectInput, dom.todaySubjectError);
    renderTodayScreen();
    showToast('Subject added');
  });

  dom.todayStartFocusBtn.addEventListener('click', () => {
    navigate('focus');
  });

  dom.todayQuickAddBtn.addEventListener('click', () => {
    dom.quickAddTitle.focus({ preventScroll: true });
    if (typeof dom.quickAddTitle.scrollIntoView === 'function') {
      dom.quickAddTitle.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  });

  dom.todayTaskDetailsBtn.addEventListener('click', () => {
    openTaskDialog({ dateKey: viewedDateKey });
  });

  dom.quickAddTitle.addEventListener('input', () =>
    clearFieldError(dom.quickAddTitle, dom.quickAddError),
  );
  dom.quickAddForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const validation = validateTaskInput(
      {
        title: dom.quickAddTitle.value,
        subjectId: dom.quickAddSubject.value || null,
        estimateMin: null,
      },
      { subjects: state.subjects },
    );
    if (!validation.valid) {
      dom.quickAddError.textContent = validation.errors.title ?? '';
      dom.quickAddTitle.classList.toggle('is-invalid', Boolean(validation.errors.title));
      if (validation.errors.title) dom.quickAddTitle.setAttribute('aria-invalid', 'true');
      return;
    }
    const result = addTask(state, viewedDateKey, validation.value);
    if (result.errors) {
      dom.quickAddError.textContent =
        result.errors.date ?? result.errors.subjectId ?? result.errors.title ?? '';
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.quickAddTitle.value = '';
    clearFieldError(dom.quickAddTitle, dom.quickAddError);
    renderTodayTasks();
    renderTodaySummary();
    showToast('To-do added');
  });

  dom.prevDayBtn.addEventListener('click', () => {
    viewedDateKey = addDays(viewedDateKey, -1);
    updateDateNav();
    renderTodayTasks();
  });
  dom.nextDayBtn.addEventListener('click', () => {
    viewedDateKey = addDays(viewedDateKey, 1);
    updateDateNav();
    renderTodayTasks();
  });
  dom.jumpTodayBtn.addEventListener('click', () => {
    viewedDateKey = todayKey;
    updateDateNav();
    renderTodayTasks();
  });

  dom.taskFilters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    const next = button.dataset.filter;
    if (!['all', 'pending', 'done'].includes(next) || next === taskFilter) return;
    taskFilter = next;
    renderTodayTasks();
  });

  dom.taskList.addEventListener('click', handleTaskListClick);
  dom.detailTaskList.addEventListener('click', handleTaskListClick);

  // Subjects
  dom.newSubjectName.addEventListener('input', () =>
    clearFieldError(dom.newSubjectName, dom.subjectFormError),
  );
  dom.addSubjectForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = addSubject(state, dom.newSubjectName.value);
    if (result.error) {
      dom.subjectFormError.textContent = result.error;
      dom.newSubjectName.classList.add('is-invalid');
      dom.newSubjectName.setAttribute('aria-invalid', 'true');
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.newSubjectName.value = '';
    clearFieldError(dom.newSubjectName, dom.subjectFormError);
    renderSubjectsScreen();
    showToast('Subject added');
  });

  dom.subjectList.addEventListener('click', handleSubjectListClick);

  dom.detailBackBtn.addEventListener('click', () => navigate('subjects'));
  dom.detailStartFocusBtn.addEventListener('click', () => {
    if (!currentSubjectId) return;
    beginFocus(currentSubjectId, null, state.settings.defaultFocusMin);
  });
  dom.detailAddTaskBtn.addEventListener('click', () => {
    if (!currentSubjectId) return;
    openTaskDialog({ dateKey: todayKey, subjectId: currentSubjectId });
  });
  dom.detailRenameBtn.addEventListener('click', () => {
    if (currentSubjectId) openRenameSubjectDialog(currentSubjectId);
  });
  dom.detailDeleteBtn.addEventListener('click', () => {
    if (currentSubjectId) openDeleteSubjectDialog(currentSubjectId);
  });

  // Rename subject dialog
  dom.subjectRenameInput.addEventListener('input', () =>
    clearFieldError(dom.subjectRenameInput, dom.subjectRenameError),
  );
  dom.subjectRenameForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!renameSubjectId) return;
    const result = renameSubject(state, renameSubjectId, dom.subjectRenameInput.value);
    if (result.error) {
      dom.subjectRenameError.textContent = result.error;
      dom.subjectRenameInput.classList.add('is-invalid');
      dom.subjectRenameInput.setAttribute('aria-invalid', 'true');
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.subjectRenameDialog.close();
    renameSubjectId = null;
    updateTimerPill();
    if (currentScreen === 'subjects') renderSubjectsScreen();
    showToast('Subject renamed');
  });
  dom.closeSubjectRenameBtn.addEventListener('click', () => dom.subjectRenameDialog.close());
  dom.cancelSubjectRenameBtn.addEventListener('click', () => dom.subjectRenameDialog.close());
  dom.subjectRenameDialog.addEventListener('close', () => {
    renameSubjectId = null;
  });

  // Delete subject dialog
  dom.cancelDeleteSubjectBtn.addEventListener('click', () => dom.subjectDeleteDialog.close());
  dom.subjectDeleteDialog.addEventListener('close', () => {
    dom.subjectDeleteDialog.dataset.subjectId = '';
  });
  dom.subjectDeleteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const subjectId = dom.subjectDeleteDialog.dataset.subjectId;
    if (!subjectId) return;
    const targetValue = dom.subjectDeleteTarget.value;
    const moveTo = targetValue === 'uncategorized' ? null : targetValue;
    const result = deleteSubject(state, subjectId, { moveTo });
    if (result.error) {
      showToast(result.error, { type: 'danger' });
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.subjectDeleteDialog.close();
    currentSubjectId = null;
    updateTimerPill();
    const targetName =
      moveTo === null ? UNCATEGORIZED_LABEL : subjectLabel(moveTo);
    navigate('subjects');
    showToast(`Subject deleted. History moved to ${targetName}.`);
  });

  // Task dialog
  dom.taskTitle.addEventListener('input', () => clearFieldError(dom.taskTitle, dom.taskTitleError));
  dom.taskEstimate.addEventListener('input', () =>
    clearFieldError(dom.taskEstimate, dom.taskEstimateError),
  );
  dom.taskSubjectSelect.addEventListener('change', () =>
    clearFieldError(dom.taskSubjectSelect, dom.taskSubjectError),
  );
  dom.closeTaskDialogBtn.addEventListener('click', closeTaskDialog);
  dom.cancelTaskBtn.addEventListener('click', closeTaskDialog);
  dom.taskDialog.addEventListener('close', () => {
    taskDialogState = null;
  });
  dom.taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!taskDialogState) return;
    const validation = validateTaskInput(
      {
        title: dom.taskTitle.value,
        subjectId: dom.taskSubjectSelect.value || null,
        estimateMin: dom.taskEstimate.value,
      },
      { subjects: state.subjects },
    );

    const showError = (input, errorEl, message) => {
      errorEl.textContent = message ?? '';
      input.classList.toggle('is-invalid', Boolean(message));
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    };
    showError(dom.taskTitle, dom.taskTitleError, validation.errors.title);
    showError(dom.taskSubjectSelect, dom.taskSubjectError, validation.errors.subjectId);
    showError(dom.taskEstimate, dom.taskEstimateError, validation.errors.estimateMin);
    if (!validation.valid) {
      if (validation.errors.title) dom.taskTitle.focus();
      else if (validation.errors.estimateMin) dom.taskEstimate.focus();
      return;
    }

    if (taskDialogState.mode === 'edit') {
      const { dateKey, taskId } = taskDialogState;
      state = {
        ...state,
        tasksByDate: updateTask(state.tasksByDate, dateKey, taskId, validation.value),
      };
      persistOrWarn();
      const editedTaskId = taskId;
      closeTaskDialog();
      refreshAfterTaskChange();
      focusTaskAction(editedTaskId, 'edit');
      showToast('To-do updated');
    } else {
      const { dateKey } = taskDialogState;
      const result = addTask(state, dateKey, validation.value);
      if (result.errors) {
        if (result.errors.title) {
          showError(dom.taskTitle, dom.taskTitleError, result.errors.title);
        }
        return;
      }
      state = result.state;
      persistOrWarn();
      closeTaskDialog();
      refreshAfterTaskChange();
      showToast('To-do added');
    }
  });

  // Focus setup
  dom.focusSubjectSelect.addEventListener('change', () => {
    selectedFocusSubjectId = dom.focusSubjectSelect.value;
    selectedFocusTaskId = '';
    dom.focusSetupError.textContent = '';
    dom.focusSubjectSelect.classList.remove('is-invalid');
    syncFocusTaskOptions();
  });

  dom.focusAddSubjectToggle.addEventListener('click', () => {
    const opening = dom.focusNewSubjectForm.hidden;
    dom.focusNewSubjectForm.hidden = !opening;
    if (opening) {
      clearFieldError(dom.focusNewSubjectInput, dom.focusNewSubjectError);
      dom.focusNewSubjectInput.focus();
    }
  });

  dom.focusNewSubjectInput.addEventListener('input', () =>
    clearFieldError(dom.focusNewSubjectInput, dom.focusNewSubjectError),
  );
  dom.focusNewSubjectForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = addSubject(state, dom.focusNewSubjectInput.value);
    if (result.error) {
      dom.focusNewSubjectError.textContent = result.error;
      dom.focusNewSubjectInput.classList.add('is-invalid');
      dom.focusNewSubjectInput.setAttribute('aria-invalid', 'true');
      return;
    }
    state = result.state;
    persistOrWarn();
    dom.focusNewSubjectInput.value = '';
    clearFieldError(dom.focusNewSubjectInput, dom.focusNewSubjectError);
    dom.focusNewSubjectForm.hidden = true;
    selectedFocusSubjectId = result.subject.id;
    selectedFocusTaskId = '';
    dom.focusSetupError.textContent = '';
    syncFocusSubjectOptions();
    syncFocusTaskOptions();
    showToast('Subject added');
  });

  dom.focusTaskSelect.addEventListener('change', () => {
    selectedFocusTaskId = dom.focusTaskSelect.value;
  });

  dom.focusPresets.addEventListener('click', (event) => {
    const button = event.target.closest('[data-focus-minutes]');
    if (!button) return;
    focusDurationMode = 'preset';
    focusSetupMinutes = Number(button.dataset.focusMinutes);
    focusCustomValue = '';
    dom.focusSetupError.textContent = '';
    dom.focusCustomMinutes.classList.remove('is-invalid');
    dom.focusCustomMinutes.removeAttribute('aria-invalid');
    updateFocusDurationUI();
  });

  dom.focusCustomMinutes.addEventListener('input', () => {
    focusDurationMode = 'custom';
    focusCustomValue = dom.focusCustomMinutes.value;
    dom.focusSetupError.textContent = '';
    dom.focusCustomMinutes.classList.remove('is-invalid');
    dom.focusCustomMinutes.removeAttribute('aria-invalid');
    updateFocusDurationUI();
  });

  dom.focusStartBtn.addEventListener('click', () => {
    dom.focusSetupError.textContent = '';
    dom.focusSubjectSelect.classList.remove('is-invalid');
    dom.focusCustomMinutes.classList.remove('is-invalid');
    if (!selectedFocusSubjectId || !getSubjectById(state.subjects, selectedFocusSubjectId)) {
      dom.focusSetupError.textContent = 'Create or choose a subject before starting focus.';
      dom.focusSubjectSelect.classList.add('is-invalid');
      return;
    }
    let plannedMin;
    if (focusDurationMode === 'preset') {
      plannedMin = focusSetupMinutes;
    } else {
      const validation = validateFocusMinutes(focusCustomValue);
      if (!validation.valid) {
        dom.focusSetupError.textContent = validation.error;
        dom.focusCustomMinutes.classList.add('is-invalid');
        dom.focusCustomMinutes.setAttribute('aria-invalid', 'true');
        dom.focusCustomMinutes.focus();
        return;
      }
      plannedMin = validation.value;
    }
    beginFocus(
      selectedFocusSubjectId,
      selectedFocusTaskId || null,
      plannedMin,
      dom.focusSetupError,
    );
  });

  // Active focus
  dom.focusPauseBtn.addEventListener('click', toggleTimerPause);
  dom.focusFinishBtn.addEventListener('click', finishFocusEarly);
  dom.focusDiscardBtn.addEventListener('click', discardFocusSession);

  dom.focusCompleteTaskDoneBtn.addEventListener('click', () => {
    const session = lastCompletedSessionId
      ? state.sessions.find((entry) => entry.id === lastCompletedSessionId)
      : null;
    const linked = session?.taskId ? findTaskById(state.tasksByDate, session.taskId) : null;
    if (!linked || linked.task.completed) return;
    state = {
      ...state,
      tasksByDate: toggleTask(
        state.tasksByDate,
        linked.dateKey,
        linked.task.id,
        new Date().toISOString(),
      ),
    };
    persistOrWarn();
    if (session) renderFocusComplete(session);
    showToast('To-do completed');
  });

  dom.focusAgainBtn.addEventListener('click', () => {
    const completed = lastCompletedSessionId
      ? state.sessions.find((session) => session.id === lastCompletedSessionId)
      : null;
    focusCompleteVisible = false;
    lastCompletedSessionId = null;
    if (completed && getSubjectById(state.subjects, completed.subjectId)) {
      selectedFocusSubjectId = completed.subjectId;
    }
    selectedFocusTaskId = '';
    renderFocusScreen();
  });

  // Timer pill
  dom.timerPillOpen.addEventListener('click', () => navigate('focus'));
  dom.timerPillToggle.addEventListener('click', toggleTimerPause);

  // Stats
  dom.statsRangeControl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-stats-range]');
    if (!button) return;
    const next = button.dataset.statsRange;
    if (next !== 'week' && next !== 'month') return;
    if (statsRange === next) return;
    statsRange = next;
    renderStatsScreen();
  });
  dom.statsPrevBtn.addEventListener('click', () => {
    statsAnchorKey = shiftPeriodKey(statsAnchorKey, statsRange, -1);
    renderStatsScreen();
  });
  dom.statsNextBtn.addEventListener('click', () => {
    statsAnchorKey = shiftPeriodKey(statsAnchorKey, statsRange, 1);
    renderStatsScreen();
  });
  dom.statsTodayBtn.addEventListener('click', () => {
    statsAnchorKey = todayKey;
    renderStatsScreen();
  });
  dom.statsChart.addEventListener('click', (event) => {
    const button = event.target.closest('.chart-day');
    if (!button || !button.dataset.date) return;
    if (!isValidDateKey(button.dataset.date)) return;
    viewedDateKey = button.dataset.date;
    taskFilter = 'all';
    navigate('today');
  });

  // Settings
  dom.settingsDailyGoal.addEventListener('input', () =>
    clearFieldError(dom.settingsDailyGoal, dom.settingsDailyGoalError),
  );
  dom.settingsDefaultFocus.addEventListener('input', () =>
    clearFieldError(dom.settingsDefaultFocus, dom.settingsDefaultFocusError),
  );
  dom.settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const validation = validateSettingsInput({
      dailyGoalMin: dom.settingsDailyGoal.value,
      defaultFocusMin: dom.settingsDefaultFocus.value,
    });
    const showError = (input, errorEl, message) => {
      errorEl.textContent = message ?? '';
      input.classList.toggle('is-invalid', Boolean(message));
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    };
    showError(dom.settingsDailyGoal, dom.settingsDailyGoalError, validation.errors.dailyGoalMin);
    showError(dom.settingsDefaultFocus, dom.settingsDefaultFocusError, validation.errors.defaultFocusMin);
    if (!validation.valid) {
      if (validation.errors.dailyGoalMin) dom.settingsDailyGoal.focus();
      else dom.settingsDefaultFocus.focus();
      return;
    }
    state = {
      ...state,
      settings: {
        ...state.settings,
        dailyGoalMin: validation.value.dailyGoalMin,
        defaultFocusMin: validation.value.defaultFocusMin,
      },
    };
    persistOrWarn();
    if (!state.timer) setFocusDuration(state.settings.defaultFocusMin);
    showToast('Settings saved');
  });

  dom.resetAllBtn.addEventListener('click', openResetDialog);
  dom.cancelResetBtn.addEventListener('click', () => dom.resetDialog.close());
  dom.resetConfirmInput.addEventListener('input', () => {
    dom.resetConfirmBtn.disabled = dom.resetConfirmInput.value.trim().toUpperCase() !== 'RESET';
  });
  dom.resetForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (dom.resetConfirmInput.value.trim().toUpperCase() !== 'RESET') return;
    const reset = resetStoredData(localStorage);
    state = reset.state;
    storageOk = reset.ok;
    stopTicker();
    todayKey = toDateKey();
    viewedDateKey = todayKey;
    statsRange = 'week';
    statsAnchorKey = todayKey;
    taskFilter = 'all';
    currentSubjectId = null;
    selectedFocusSubjectId = '';
    selectedFocusTaskId = '';
    lastCompletedSessionId = null;
    focusCompleteVisible = false;
    setFocusDuration(state.settings.defaultFocusMin);
    hideToast();
    dom.resetDialog.close();
    dom.quickAddTitle.value = '';
    dom.quickAddError.textContent = '';
    dom.newSubjectName.value = '';
    dom.subjectFormError.textContent = '';
    dom.todaySubjectInput.value = '';
    dom.todaySubjectError.textContent = '';
    refreshStorageStatus();
    updateTimerPill();
    navigate('today');
    showToast('All data reset');
  });

  // Confirm dialog
  dom.cancelConfirmBtn.addEventListener('click', closeConfirmDialog);
  dom.confirmDialog.addEventListener('close', () => {
    pendingConfirm = null;
  });
  dom.confirmOkBtn.addEventListener('click', () => {
    const callback = pendingConfirm;
    pendingConfirm = null;
    if (dom.confirmDialog.open) dom.confirmDialog.close();
    if (callback) callback();
  });

  // Backdrop taps close native dialogs without locking body scroll.
  for (const dialog of [
    dom.taskDialog,
    dom.subjectRenameDialog,
    dom.subjectDeleteDialog,
    dom.confirmDialog,
    dom.resetDialog,
  ]) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  // Toast action
  dom.toastAction.addEventListener('click', () => {
    const handler = toastActionHandler;
    toastActionHandler = null;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    dom.toastAction.hidden = true;
    if (handler) handler();
  });

  // Resume handling (tab/app switch) uses timestamps, never tick counters.
  const handleResume = () => {
    const dateChanged = refreshCurrentDateKeys();
    reconcileTimerOnResume();
    updateTimerPill();
    if (dateChanged) renderScreen(currentScreen);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      handleResume();
    } else {
      // Don't tick in the background; timestamps reconcile on return.
      stopTicker();
    }
  });
  window.addEventListener('pageshow', handleResume);
  window.addEventListener('focus', handleResume);
  window.addEventListener('pagehide', () => {
    stopTicker();
    hideToast();
  });
}

/* --------------------------------- Boot ---------------------------------- */

function boot() {
  const loaded = loadState(localStorage);
  state = loaded.state;
  storageOk = loaded.storageOk;
  todayKey = toDateKey();
  viewedDateKey = todayKey;
  statsAnchorKey = todayKey;
  setFocusDuration(state.settings.defaultFocusMin);

  refreshStorageStatus();
  dom.aboutVersion.textContent = `Version ${APP_VERSION}`;

  let savedOnBoot = null;
  if (state.timer && state.timer.status === 'running' && isTimerExpired(state.timer, Date.now())) {
    const result = completeExpiredFocus(state, Date.now());
    if (result.completed) {
      state = result.state;
      lastCompletedSessionId = result.session?.id ?? null;
      focusCompleteVisible = false;
      persist();
      savedOnBoot = result.session;
    }
  }

  if (!window.location.hash) {
    try {
      window.history.replaceState(null, '', '#/today');
    } catch {
      // Some embedded webviews restrict history replacement; hash routing still works.
    }
  }

  bindEventListeners();
  updateTimerPill();
  syncTicker();
  applyRoute();

  if (savedOnBoot) {
    showToast(`Focus session saved: ${formatDuration(savedOnBoot.durationSec)}`);
  } else if (loaded.source === 'v1-fallback') {
    showToast('Saved data was unreadable, so your previous tracker data was restored.', {
      type: 'info',
      duration: 5200,
    });
  } else if (loaded.migrated) {
    showToast('Your existing tracker data was migrated safely.', { duration: 4200 });
  } else if (loaded.corrupt) {
    showToast('Saved data could not be read. A backup was kept before anything changes.', {
      type: 'danger',
      duration: 5600,
    });
  } else if (!storageOk) {
    showToast('Storage is unavailable. StudyFlow is running without saving.', {
      type: 'danger',
      duration: 5000,
    });
  }
}

boot();

