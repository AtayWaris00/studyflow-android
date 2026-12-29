/**
 * StudyFlow — browser controller.
 * Keeps all persistence (localStorage), rendering and interactions in one place.
 */
import {
  STATE_VERSION,
  STORAGE_KEY,
  SUBJECT_SUGGESTIONS,
  addDays,
  calculateStreak,
  createSampleState,
  createTask,
  dayStats,
  deleteTask,
  formatMinutes,
  fromDateKey,
  generateId,
  getWeekStats,
  insertTask,
  isValidDateKey,
  parseStoredState,
  pluralize,
  toDateKey,
  toggleTask,
  updateTask,
  validateTaskInput,
} from './logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const FMT = {
  longDate: new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
  shortDate: new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }),
  monthShort: new Intl.DateTimeFormat('en-GB', { month: 'short' }),
  weekdayLong: new Intl.DateTimeFormat('en-GB', { weekday: 'long' }),
  weekdayShort: new Intl.DateTimeFormat('en-GB', { weekday: 'short' }),
};

const SUBJECT_HUES = {
  physics: 195,
  chemistry: 154,
  mathematics: 264,
  maths: 264,
  biology: 334,
  english: 42,
  'computer science': 216,
  accountancy: 24,
  'business studies': 184,
  economics: 232,
  history: 14,
  geography: 172,
  'political science': 286,
  'physical education': 128,
  other: 220,
};

const els = {};
const state = {
  data: { version: STATE_VERSION, tasks: {} },
  selectedDate: '',
  filter: 'all',
  editingId: null,
  deleteTarget: null,
  taskDialogTrigger: null,
  confirmDialogTrigger: null,
  skipRestoreTaskDialog: false,
  skipRestoreConfirmDialog: false,
  toastTimer: null,
  toastHideTimer: null,
  toastAction: null,
  percentFrame: null,
  storageWarned: false,
  initialized: false,
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function $(id) {
  return document.getElementById(id);
}

function todayKey() {
  return toDateKey(new Date());
}

function isDialogOpen(dialog) {
  return Boolean(dialog && (dialog.open || dialog.hasAttribute('open')));
}

function createIcon(name, className = 'icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.appendChild(use);
  return svg;
}

function subjectHue(subject) {
  const key = String(subject).trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(SUBJECT_HUES, key)) return SUBJECT_HUES[key];
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash;
}

function formatWeekRange(startKey, endKey) {
  const start = fromDateKey(startKey);
  const end = fromDateKey(endKey);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  if (sameMonth) {
    return `${start.getDate()} – ${end.getDate()} ${FMT.monthShort.format(end)} ${end.getFullYear()}`;
  }
  if (sameYear) {
    return `${start.getDate()} ${FMT.monthShort.format(start)} – ${end.getDate()} ${FMT.monthShort.format(end)} ${end.getFullYear()}`;
  }
  return `${start.getDate()} ${FMT.monthShort.format(start)} ${start.getFullYear()} – ${end.getDate()} ${FMT.monthShort.format(end)} ${end.getFullYear()}`;
}

function greetingFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function prefersReducedMotion() {
  try {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function getTasks(dateKey) {
  const list = state.data.tasks[dateKey];
  return Array.isArray(list) ? list : [];
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

function setStorageNote(kind) {
  if (!els.storageNote) return;
  if (kind === 'unavailable') {
    els.storageNote.textContent = 'Storage unavailable · changes last for this session';
    return;
  }
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
  els.storageNote.textContent = `Saved on this device · ${time}`;
}

function saveData({ quiet = false } = {}) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: STATE_VERSION, tasks: state.data.tasks }),
    );
    setStorageNote('saved');
    return true;
  } catch {
    setStorageNote('unavailable');
    if (!quiet && !state.storageWarned) {
      state.storageWarned = true;
      setTimeout(() => {
        showToast('Storage is blocked — changes last only for this session.', {
          icon: 'lock',
          duration: 5200,
        });
      }, 80);
    }
    return false;
  }
}

function loadInitialData() {
  let raw = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }

  if (raw === null) {
    // First launch: seed a realistic two-day sample plan (never overwrites real data).
    state.data = createSampleState(new Date());
    saveData({ quiet: true });
    return;
  }
  state.data = parseStoredState(raw);
}

/* ------------------------------------------------------------------ */
/* Dialogs                                                             */
/* ------------------------------------------------------------------ */

function openDialog(dialog) {
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  document.body.classList.add('is-locked');
}

function closeDialog(dialog) {
  if (typeof dialog.close === 'function') {
    if (dialog.open) dialog.close();
  } else if (dialog.hasAttribute('open')) {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  }
}

function releaseBodyLock() {
  if (!isDialogOpen(els.taskDialog) && !isDialogOpen(els.confirmDialog)) {
    document.body.classList.remove('is-locked');
  }
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

function hideToast() {
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastHideTimer);
  state.toastTimer = null;
  if (!els.toast) return;
  els.toast.classList.remove('is-visible');
  // Keep the action alive while the toast fades out, so a late click on
  // Undo during the 240ms exit animation still works. It is cleared once
  // the toast is fully hidden (or replaced by the next showToast call).
  state.toastHideTimer = setTimeout(() => {
    els.toast.hidden = true;
    els.toastAction.hidden = true;
    els.toastAction.textContent = '';
    state.toastAction = null;
    state.toastHideTimer = null;
  }, 240);
}

function showToast(message, { icon = 'check', actionLabel = null, onAction = null, duration = 3200 } = {}) {
  if (!els.toast) return;
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastHideTimer);
  state.toastHideTimer = null;
  state.toastAction = typeof onAction === 'function' ? onAction : null;

  els.toastIcon.replaceChildren(createIcon(icon));
  els.toastMessage.textContent = message;

  if (actionLabel && state.toastAction) {
    els.toastAction.hidden = false;
    els.toastAction.textContent = actionLabel;
  } else {
    els.toastAction.hidden = true;
    els.toastAction.textContent = '';
  }

  els.toast.hidden = false;
  els.toast.classList.remove('is-visible');
  // Force a reflow so re-showing the same toast still animates in.
  void els.toast.offsetWidth;
  els.toast.classList.add('is-visible');

  state.toastTimer = setTimeout(hideToast, duration);
}

/* ------------------------------------------------------------------ */
/* Progress ring                                                       */
/* ------------------------------------------------------------------ */

function setProgress(percent, animate = true) {
  const target = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  els.progressRing.setAttribute('aria-valuenow', String(target));
  els.progressCircle.style.strokeDashoffset = String(100 - target);

  if (state.percentFrame && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(state.percentFrame);
  }
  state.percentFrame = null;

  const from = Number(els.progressNumber.textContent) || 0;
  const canAnimate =
    animate &&
    from !== target &&
    typeof globalThis.requestAnimationFrame === 'function' &&
    !prefersReducedMotion();

  if (!canAnimate) {
    els.progressNumber.textContent = String(target);
    return;
  }

  const start = performance.now();
  const duration = 520;
  const tick = () => {
    const elapsed = performance.now() - start;
    const progress = Math.min(1, Math.max(0, elapsed / duration));
    const eased = 1 - Math.pow(1 - progress, 3);
    els.progressNumber.textContent = String(Math.round(from + (target - from) * eased));
    if (progress < 1) {
      state.percentFrame = globalThis.requestAnimationFrame(tick);
    } else {
      els.progressNumber.textContent = String(target);
      state.percentFrame = null;
    }
  };
  state.percentFrame = globalThis.requestAnimationFrame(tick);
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function renderAll({ animateList = false, animateProgress = true } = {}) {
  const today = todayKey();
  if (!isValidDateKey(state.selectedDate)) state.selectedDate = today;
  renderTodayChip(today);
  renderHero(today, animateProgress);
  renderStats(today);
  renderTasks({ animate: animateList });
  renderWeek(today);
}

function renderTodayChip(today) {
  els.todayChipText.textContent = `Today · ${FMT.shortDate.format(fromDateKey(today))}`;
}

function renderHero(today, animateProgress) {
  const dateKey = state.selectedDate;
  const isToday = dateKey === today;
  const date = fromDateKey(dateKey);
  const tasks = getTasks(dateKey);
  const stats = dayStats(tasks);
  const allDone = stats.total > 0 && stats.percent === 100;

  let eyebrow;
  if (isToday) eyebrow = `${greetingFor()} · Today`;
  else if (dateKey > today) eyebrow = 'Planning ahead';
  else eyebrow = 'Looking back';

  let milestone;
  if (stats.total === 0) milestone = 'Fresh start — add your first study block.';
  else if (allDone) milestone = 'All done. Outstanding discipline!';
  else if (stats.percent >= 75) milestone = 'Home stretch — one last push.';
  else if (stats.percent >= 50) milestone = 'Over halfway there. Keep the rhythm.';
  else if (stats.percent > 0) milestone = 'Momentum is building. Next task up.';
  else milestone = 'Fresh start — pick one task.';

  els.heroEyebrow.textContent = eyebrow;
  els.heroTitle.textContent = isToday ? "Today's focus" : 'Study plan';
  els.heroDate.textContent = FMT.longDate.format(date);
  els.heroStatus.textContent =
    stats.total === 0
      ? 'No tasks planned yet — build your day.'
      : `${stats.completed} of ${stats.total} tasks complete · ${formatMinutes(stats.completedMinutes)} focused of ${formatMinutes(stats.plannedMinutes)} planned`;
  els.heroMilestone.textContent = milestone;
  els.heroSection.classList.toggle('is-complete', allDone);
  els.progressRing.classList.toggle('is-complete', allDone);
  els.progressCaption.textContent = allDone ? 'all done' : 'complete';
  els.jumpTodayBtn.hidden = isToday;

  setProgress(stats.percent, animateProgress);
}

function renderStats(today) {
  const stats = dayStats(getTasks(state.selectedDate));
  const streak = calculateStreak(state.data.tasks, today);

  els.statTasks.textContent = `${stats.completed}/${stats.total}`;
  els.statFocus.textContent = formatMinutes(stats.completedMinutes);
  els.statFocus.title = `${formatMinutes(stats.completedMinutes)} focused out of ${formatMinutes(stats.plannedMinutes)} planned`;
  els.statStreak.textContent = pluralize(streak, 'day');
}

function renderFilterButtons(allTasks) {
  const counts = {
    all: allTasks.length,
    pending: allTasks.filter((task) => !task.completed).length,
    done: allTasks.filter((task) => task.completed).length,
  };
  for (const button of els.filterButtons) {
    const filter = button.dataset.filter;
    const active = filter === state.filter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    const count = button.querySelector('.filter__count');
    if (count) count.textContent = String(counts[filter] ?? 0);
  }
}

function buildEmptyState(allTasks) {
  const node = els.emptyStateTemplate.content.firstElementChild.cloneNode(true);
  const title = node.querySelector('.empty-state__title');
  const text = node.querySelector('.empty-state__text');
  const button = node.querySelector('.empty-state__btn');
  const label = node.querySelector('.empty-state__btn-label');
  const use = button.querySelector('use');
  let icon = 'plus';

  if (allTasks.length === 0) {
    title.textContent = 'A fresh page.';
    text.textContent =
      'No study blocks planned for this day yet. Add your first task and make it count.';
    button.dataset.action = 'add';
    label.textContent = 'Add study task';
  } else if (state.filter === 'pending') {
    title.textContent = "Everything's done!";
    text.textContent =
      "You've cleared this day's plan. Take a breath — or add a stretch goal.";
    button.dataset.action = 'add';
    label.textContent = 'Add another task';
  } else {
    title.textContent = 'Nothing ticked off yet.';
    text.textContent =
      'Completed tasks will land here. Pick one small thing and build momentum.';
    button.dataset.action = 'show-all';
    label.textContent = 'Show all tasks';
    icon = 'list';
  }

  use.setAttribute('href', `#icon-${icon}`);
  return node;
}

function renderTasks({ animate = false } = {}) {
  const dateKey = state.selectedDate;
  const today = todayKey();
  const allTasks = getTasks(dateKey);
  const filtered =
    state.filter === 'pending'
      ? allTasks.filter((task) => !task.completed)
      : state.filter === 'done'
        ? allTasks.filter((task) => task.completed)
        : allTasks;

  els.taskCount.textContent = pluralize(allTasks.length, 'task');
  els.dateNavLabel.textContent = FMT.shortDate.format(fromDateKey(dateKey));
  els.tasksEyebrow.textContent =
    dateKey === today ? 'Daily plan' : dateKey > today ? 'Upcoming plan' : 'Past plan';
  renderFilterButtons(allTasks);

  els.taskList.classList.remove('is-entering');
  els.taskList.replaceChildren();

  if (filtered.length === 0) {
    els.taskList.appendChild(buildEmptyState(allTasks));
    if (animate) {
      void els.taskList.offsetWidth;
      els.taskList.classList.add('is-entering');
    }
    return;
  }

  const fragment = document.createDocumentFragment();
  filtered.forEach((task, index) => {
    const node = els.taskItemTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.id = task.id;
    node.classList.toggle('is-done', task.completed);
    node.style.setProperty('--i', String(Math.min(index, 8)));

    const hue = subjectHue(task.subject);
    node.style.setProperty('--subject-color', `hsl(${hue} 85% 68%)`);
    node.style.setProperty('--subject-bg', `hsl(${hue} 85% 65% / 0.13)`);
    node.style.setProperty('--subject-border', `hsl(${hue} 85% 68% / 0.24)`);

    const check = node.querySelector('[data-action="toggle"]');
    check.setAttribute('aria-pressed', String(task.completed));
    check.setAttribute(
      'aria-label',
      task.completed ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`,
    );

    node.querySelector('.task-item__title').textContent = task.title;
    node.querySelector('.task-subject__name').textContent = task.subject;
    node.querySelector('.task-minutes__text').textContent = `${task.minutes} min`;

    const edit = node.querySelector('[data-action="edit"]');
    edit.setAttribute('aria-label', `Edit task: ${task.title}`);
    const remove = node.querySelector('[data-action="delete"]');
    remove.setAttribute('aria-label', `Delete task: ${task.title}`);

    fragment.appendChild(node);
  });

  els.taskList.appendChild(fragment);
  if (animate) {
    void els.taskList.offsetWidth; // restart the staggered entrance animation
    els.taskList.classList.add('is-entering');
  }
}

function renderWeek(today) {
  const week = getWeekStats(state.data.tasks, state.selectedDate);
  const range = els.weekRange;
  range.textContent = formatWeekRange(week.days[0].dateKey, week.days[6].dateKey);

  els.weekScore.textContent = `${week.percent}%`;
  els.weekScore.setAttribute('aria-label', `Weekly completion ${week.percent}%`);
  els.weekScore.classList.toggle('is-complete', week.total > 0 && week.percent === 100);

  els.weekCompleted.textContent = `${week.completed}/${week.total}`;
  els.weekMinutes.textContent = formatMinutes(week.completedMinutes);
  els.weekBest.textContent = week.bestDay ? week.bestDay.weekday : '—';
  els.weekBest.title = week.bestDay
    ? `${week.bestDay.weekday}: ${formatMinutes(week.bestDay.completedMinutes)} focused`
    : 'No completed tasks this week yet';

  if (week.bestDay) {
    const dayName = FMT.weekdayLong.format(fromDateKey(week.bestDay.dateKey));
    els.weekHint.textContent = `Best day: ${dayName} with ${formatMinutes(week.bestDay.completedMinutes)} focused. Tap a bar to open a day.`;
  } else if (week.total > 0) {
    els.weekHint.textContent = 'Tick off a task to start your weekly momentum.';
  } else {
    els.weekHint.textContent = 'No tasks this week yet — add one to start the graph.';
  }

  els.weekChart.replaceChildren();
  const fragment = document.createDocumentFragment();

  week.days.forEach((day, index) => {
    const node = els.weekDayTemplate.content.firstElementChild.cloneNode(true);
    const isSelected = day.dateKey === state.selectedDate;
    const isToday = day.dateKey === today;
    const complete = day.total > 0 && day.percent === 100;

    node.dataset.weekDate = day.dateKey;
    node.classList.toggle('is-selected', isSelected);
    node.classList.toggle('is-today', isToday);
    node.classList.toggle('is-complete', complete);
    node.classList.toggle('is-empty', day.total === 0);
    node.setAttribute('aria-pressed', String(isSelected));
    node.style.setProperty('--level', String(day.percent / 100));
    node.style.setProperty('--bar-delay', `${index * 45}ms`);
    node.title = `${day.weekday}: ${day.percent}% complete`;

    const date = fromDateKey(day.dateKey);
    const summary =
      day.total === 0
        ? 'no tasks'
        : `${day.completed} of ${day.total} tasks done, ${day.percent}% complete`;
    node.setAttribute(
      'aria-label',
      `${FMT.weekdayLong.format(date)} ${date.getDate()} ${FMT.monthShort.format(date)}: ${summary}${isToday ? '. Today' : ''}${isSelected ? '. Selected' : ''}`,
    );

    node.querySelector('.week-day__percent').textContent = `${day.percent}%`;
    node.querySelector('.week-day__label').textContent = day.weekday;
    node.querySelector('.week-day__date').textContent = String(day.dayNumber);

    fragment.appendChild(node);
  });

  els.weekChart.appendChild(fragment);
}

/* ------------------------------------------------------------------ */
/* Task interactions                                                   */
/* ------------------------------------------------------------------ */

function getTaskById(taskId) {
  return getTasks(state.selectedDate).find((task) => task.id === taskId) ?? null;
}

function findTaskElement(taskId) {
  return Array.from(els.taskList.querySelectorAll('.task-item')).find(
    (item) => item.dataset.id === taskId,
  ) ?? null;
}

function focusTaskAction(taskId, action) {
  const item = findTaskElement(taskId);
  const target = item?.querySelector(`[data-action="${action}"]`);
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
    return true;
  }
  return false;
}

/** When a filtered task disappears, keep keyboard focus inside the task section. */
function focusAfterTaskLeaves() {
  const fallback =
    els.taskList.querySelector('.empty-state__btn') ||
    els.filters.querySelector('.filter.is-active') ||
    els.addTaskBtn;
  if (fallback && typeof fallback.focus === 'function') fallback.focus({ preventScroll: true });
}

function selectDate(dateKey, { animateList = true, focusTasks = false } = {}) {
  if (!isValidDateKey(dateKey)) return;
  state.selectedDate = dateKey;
  state.filter = 'all';
  renderAll({ animateList, animateProgress: true });

  if (focusTasks) {
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (window.innerWidth < 960 && els.tasksSection && typeof els.tasksSection.scrollIntoView === 'function') {
      els.tasksSection.scrollIntoView({ behavior, block: 'start' });
    }
  }
}

function handleToggleTask(taskId) {
  const task = getTaskById(taskId);
  if (!task) return;
  const dateKey = state.selectedDate;
  const becomingDone = !task.completed;

  state.data.tasks = toggleTask(state.data.tasks, dateKey, taskId, new Date().toISOString());
  saveData();
  renderAll({ animateList: false, animateProgress: true });
  if (!focusTaskAction(taskId, 'toggle')) focusAfterTaskLeaves();

  if (becomingDone) {
    const stats = dayStats(getTasks(dateKey));
    if (stats.total > 0 && stats.percent === 100) {
      showToast('All tasks complete — outstanding focus!', { icon: 'trophy', duration: 4200 });
    }
  }
}

function handleTaskListClick(event) {
  const target =
    event.target && typeof event.target.closest === 'function'
      ? event.target.closest('[data-action]')
      : null;
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'add') {
    openTaskDialog(null, target);
    return;
  }
  if (action === 'show-all') {
    state.filter = 'all';
    renderTasks({ animate: true });
    const firstTaskToggle = els.taskList.querySelector('.task-item [data-action="toggle"]');
    if (firstTaskToggle && typeof firstTaskToggle.focus === 'function') {
      firstTaskToggle.focus({ preventScroll: true });
    }
    return;
  }

  const item = target.closest('.task-item');
  const taskId = item?.dataset.id;
  if (!taskId) return;

  if (action === 'toggle') handleToggleTask(taskId);
  else if (action === 'edit') openTaskDialog(taskId, target);
  else if (action === 'delete') openDeleteConfirm(taskId, target);
}

function handleFilterClick(event) {
  const button =
    event.target && typeof event.target.closest === 'function'
      ? event.target.closest('[data-filter]')
      : null;
  if (!button) return;
  const filter = button.dataset.filter;
  if (!['all', 'pending', 'done'].includes(filter) || filter === state.filter) return;
  state.filter = filter;
  renderTasks({ animate: true });
}

function handleWeekClick(event) {
  const button =
    event.target && typeof event.target.closest === 'function'
      ? event.target.closest('[data-week-date]')
      : null;
  if (!button) return;
  const dateKey = button.dataset.weekDate;
  if (!dateKey || dateKey === state.selectedDate) return;

  selectDate(dateKey, { animateList: true, focusTasks: true });
  const replacement = Array.from(els.weekChart.querySelectorAll('[data-week-date]')).find(
    (node) => node.dataset.weekDate === dateKey,
  );
  if (replacement && typeof replacement.focus === 'function') {
    replacement.focus({ preventScroll: true });
  }
}

/* ------------------------------------------------------------------ */
/* Add / edit task dialog                                              */
/* ------------------------------------------------------------------ */

function getFormInputs() {
  return {
    title: els.taskTitle,
    subject: els.taskSubject,
    minutes: els.taskMinutes,
  };
}

function setFormError(field, message) {
  const input = getFormInputs()[field];
  const errorEl = { title: els.titleError, subject: els.subjectError, minutes: els.minutesError }[field];
  if (!input || !errorEl) return;
  errorEl.textContent = message || '';
  input.classList.toggle('is-invalid', Boolean(message));
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function clearFormErrors() {
  setFormError('title', '');
  setFormError('subject', '');
  setFormError('minutes', '');
}

function updateTitleCount() {
  const length = els.taskTitle.value.length;
  els.titleCount.textContent = String(length);
  els.titleCount.parentElement?.classList.toggle('is-near', length >= 70);
}

function syncMinuteChips() {
  const text = els.taskMinutes.value.trim();
  const numeric = text === '' ? NaN : Number(text);
  for (const chip of els.minuteChips) {
    const active = Number.isFinite(numeric) && Number(chip.dataset.minutes) === numeric;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  }
}

function openTaskDialog(taskId = null, trigger = null) {
  const task = taskId ? getTaskById(taskId) : null;
  if (taskId && !task) return;

  state.editingId = task ? task.id : null;
  state.skipRestoreTaskDialog = false;
  state.taskDialogTrigger =
    trigger ||
    (document.activeElement &&
    typeof document.activeElement.focus === 'function' &&
    document.activeElement !== document.body
      ? document.activeElement
      : null);

  els.taskForm.reset();
  els.taskTitle.value = task ? task.title : '';
  els.taskSubject.value = task ? task.subject : '';
  els.taskMinutes.value = task ? String(task.minutes) : '30';
  clearFormErrors();
  updateTitleCount();
  syncMinuteChips();

  els.taskDialogEyebrow.textContent = task ? 'Edit study block' : 'New study block';
  els.taskDialogTitle.textContent = task ? 'Edit study task' : 'Add a study task';
  els.saveTaskLabel.textContent = task ? 'Save changes' : 'Save task';

  openDialog(els.taskDialog);
  els.taskTitle.focus();
  if (task && typeof els.taskTitle.select === 'function') els.taskTitle.select();
}

function closeTaskDialog() {
  if (!isDialogOpen(els.taskDialog)) return;
  closeDialog(els.taskDialog);
}

function handleTaskFormSubmit(event) {
  event.preventDefault();
  const result = validateTaskInput({
    title: els.taskTitle.value,
    subject: els.taskSubject.value,
    minutes: els.taskMinutes.value,
  });

  if (!result.valid) {
    clearFormErrors();
    for (const [field, message] of Object.entries(result.errors)) setFormError(field, message);
    if (result.errors.title) els.taskTitle.focus();
    else if (result.errors.subject) els.taskSubject.focus();
    else if (result.errors.minutes) els.taskMinutes.focus();
    return;
  }

  const editingId = state.editingId;
  state.skipRestoreTaskDialog = true;
  closeTaskDialog();

  if (editingId) {
    // The task may have been removed in another tab while this dialog was
    // open. Never claim an update that could not be applied.
    if (!getTaskById(editingId)) {
      renderAll({ animateList: false, animateProgress: true });
      focusAfterTaskLeaves();
      showToast('That task was already removed in another tab.', {
        icon: 'trash',
        duration: 4200,
      });
      return;
    }
    state.data.tasks = updateTask(state.data.tasks, state.selectedDate, editingId, result.value);
    saveData();
    renderAll({ animateList: false, animateProgress: true });
    focusTaskAction(editingId, 'edit');
    showToast('Task updated', { icon: 'check' });
    return;
  }

  const newTask = createTask(result.value, {
    id: generateId(),
    now: new Date().toISOString(),
  });
  state.data.tasks = insertTask(state.data.tasks, state.selectedDate, newTask);
  state.filter = 'all';
  saveData();
  renderAll({ animateList: true, animateProgress: true });
  focusTaskAction(newTask.id, 'toggle');
  showToast('Task added to your plan', { icon: 'plus' });
}

/* ------------------------------------------------------------------ */
/* Delete confirmation + undo                                          */
/* ------------------------------------------------------------------ */

function openDeleteConfirm(taskId, trigger = null) {
  const task = getTaskById(taskId);
  if (!task) return;

  state.deleteTarget = { id: task.id, dateKey: state.selectedDate };
  state.skipRestoreConfirmDialog = false;
  state.confirmDialogTrigger =
    trigger ||
    (document.activeElement &&
    typeof document.activeElement.focus === 'function' &&
    document.activeElement !== document.body
      ? document.activeElement
      : null);

  els.confirmText.textContent = `"${task.title}" (${task.subject} · ${task.minutes} min) will be removed from this day's plan. You can undo right after.`;
  openDialog(els.confirmDialog);
  els.cancelDeleteBtn.focus();
}

function closeConfirmDialog() {
  if (!isDialogOpen(els.confirmDialog)) return;
  closeDialog(els.confirmDialog);
}

function handleConfirmDelete() {
  const target = state.deleteTarget;
  if (!target) {
    closeConfirmDialog();
    return;
  }

  const list = getTasks(target.dateKey);
  const index = list.findIndex((task) => task.id === target.id);
  const task = index >= 0 ? list[index] : null;

  state.skipRestoreConfirmDialog = true;
  closeConfirmDialog();
  if (!task) return;

  state.data.tasks = deleteTask(state.data.tasks, target.dateKey, target.id);
  saveData();
  renderAll({ animateList: false, animateProgress: true });

  const nextFocus =
    els.taskList.querySelector('.task-item [data-action="toggle"]') ||
    els.taskList.querySelector('.empty-state__btn') ||
    els.addTaskBtn;
  if (typeof nextFocus.focus === 'function') nextFocus.focus({ preventScroll: true });

  showToast('Task deleted', {
    icon: 'trash',
    actionLabel: 'Undo',
    duration: 6500,
    onAction: () => {
      state.data.tasks = insertTask(state.data.tasks, target.dateKey, task, index);
      state.selectedDate = target.dateKey;
      state.filter = 'all';
      saveData();
      renderAll({ animateList: true, animateProgress: true });
      focusTaskAction(task.id, 'toggle');
      showToast('Task restored', { icon: 'check' });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Static listeners                                                    */
/* ------------------------------------------------------------------ */

function bindEvents() {
  els.addTaskBtn.addEventListener('click', (event) => openTaskDialog(null, event.currentTarget));
  els.fabAddBtn.addEventListener('click', (event) => openTaskDialog(null, event.currentTarget));

  els.jumpTodayBtn.addEventListener('click', () => {
    selectDate(todayKey(), { animateList: true });
    els.addTaskBtn.focus({ preventScroll: true });
  });

  els.prevDayBtn.addEventListener('click', () => {
    selectDate(addDays(state.selectedDate, -1), { animateList: true });
  });
  els.nextDayBtn.addEventListener('click', () => {
    selectDate(addDays(state.selectedDate, 1), { animateList: true });
  });

  els.filters.addEventListener('click', handleFilterClick);
  els.taskList.addEventListener('click', handleTaskListClick);
  els.weekChart.addEventListener('click', handleWeekClick);

  // Task dialog
  els.taskForm.addEventListener('submit', handleTaskFormSubmit);
  els.taskForm.addEventListener('input', (event) => {
    const name = event.target?.name;
    if (name === 'title') {
      updateTitleCount();
      setFormError('title', '');
    } else if (name === 'subject') {
      setFormError('subject', '');
    } else if (name === 'minutes') {
      setFormError('minutes', '');
      syncMinuteChips();
    }
  });

  for (const chip of els.minuteChips) {
    chip.addEventListener('click', () => {
      els.taskMinutes.value = chip.dataset.minutes;
      setFormError('minutes', '');
      syncMinuteChips();
    });
  }

  els.closeTaskDialogBtn.addEventListener('click', closeTaskDialog);
  els.cancelTaskBtn.addEventListener('click', closeTaskDialog);
  els.taskDialog.addEventListener('click', (event) => {
    if (event.target === els.taskDialog) closeTaskDialog();
  });
  els.taskDialog.addEventListener('close', () => {
    state.editingId = null;
    const trigger = state.taskDialogTrigger;
    const restore = !state.skipRestoreTaskDialog && trigger && trigger.isConnected;
    state.skipRestoreTaskDialog = false;
    state.taskDialogTrigger = null;
    releaseBodyLock();
    if (restore && typeof trigger.focus === 'function') trigger.focus({ preventScroll: true });
  });

  // Delete dialog
  els.cancelDeleteBtn.addEventListener('click', closeConfirmDialog);
  els.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);
  els.confirmDialog.addEventListener('click', (event) => {
    if (event.target === els.confirmDialog) closeConfirmDialog();
  });
  els.confirmDialog.addEventListener('close', () => {
    state.deleteTarget = null;
    const trigger = state.confirmDialogTrigger;
    const restore = !state.skipRestoreConfirmDialog && trigger && trigger.isConnected;
    state.skipRestoreConfirmDialog = false;
    state.confirmDialogTrigger = null;
    releaseBodyLock();
    if (restore && typeof trigger.focus === 'function') trigger.focus({ preventScroll: true });
  });

  // Toast action (Undo)
  els.toastAction.addEventListener('click', () => {
    const action = state.toastAction;
    hideToast();
    if (action) action();
  });

  // Keep multiple tabs in sync. `key === null` means localStorage.clear()
  // was called in another tab (or storage was removed wholesale).
  window.addEventListener('storage', (event) => {
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    state.data =
      event.newValue === null
        ? { version: STATE_VERSION, tasks: {} }
        : parseStoredState(event.newValue);
    renderAll({ animateList: false, animateProgress: true });
  });
}

function populateSubjectOptions() {
  const fragment = document.createDocumentFragment();
  for (const subject of SUBJECT_SUGGESTIONS) {
    const option = document.createElement('option');
    option.value = subject;
    fragment.appendChild(option);
  }
  els.subjectList.replaceChildren(fragment);
}

function cacheElements() {
  Object.assign(els, {
    todayChipText: $('todayChipText'),
    heroSection: $('heroSection'),
    heroEyebrow: $('heroEyebrow'),
    heroTitle: $('heroTitle'),
    heroDate: $('heroDate'),
    heroStatus: $('heroStatus'),
    heroMilestone: $('heroMilestone'),
    addTaskBtn: $('addTaskBtn'),
    jumpTodayBtn: $('jumpTodayBtn'),
    progressRing: $('progressRing'),
    progressCircle: $('progressCircle'),
    progressNumber: $('progressNumber'),
    progressCaption: $('progressCaption'),
    statTasks: $('statTasks'),
    statFocus: $('statFocus'),
    statStreak: $('statStreak'),
    tasksSection: $('tasksSection'),
    tasksEyebrow: $('tasksEyebrow'),
    taskCount: $('taskCount'),
    prevDayBtn: $('prevDayBtn'),
    nextDayBtn: $('nextDayBtn'),
    dateNavLabel: $('dateNavLabel'),
    filters: document.querySelector('.filters'),
    filterButtons: Array.from(document.querySelectorAll('[data-filter]')),
    taskList: $('taskList'),
    weekSection: $('weekSection'),
    weekRange: $('weekRange'),
    weekScore: $('weekScore'),
    weekChart: $('weekChart'),
    weekCompleted: $('weekCompleted'),
    weekMinutes: $('weekMinutes'),
    weekBest: $('weekBest'),
    weekHint: $('weekHint'),
    storageNote: $('storageNote'),
    fabAddBtn: $('fabAddBtn'),
    toastWrap: $('toastWrap'),
    toast: $('toast'),
    toastIcon: $('toastIcon'),
    toastMessage: $('toastMessage'),
    toastAction: $('toastAction'),
    taskDialog: $('taskDialog'),
    taskDialogEyebrow: $('taskDialogEyebrow'),
    taskDialogTitle: $('taskDialogTitle'),
    closeTaskDialogBtn: $('closeTaskDialogBtn'),
    taskForm: $('taskForm'),
    taskTitle: $('taskTitle'),
    taskSubject: $('taskSubject'),
    taskMinutes: $('taskMinutes'),
    subjectList: $('subjectList'),
    titleCount: $('titleCount'),
    titleError: $('titleError'),
    subjectError: $('subjectError'),
    minutesError: $('minutesError'),
    minuteChips: Array.from(document.querySelectorAll('.chip[data-minutes]')),
    cancelTaskBtn: $('cancelTaskBtn'),
    saveTaskLabel: $('saveTaskLabel'),
    confirmDialog: $('confirmDialog'),
    confirmText: $('confirmText'),
    cancelDeleteBtn: $('cancelDeleteBtn'),
    confirmDeleteBtn: $('confirmDeleteBtn'),
    taskItemTemplate: $('taskItemTemplate'),
    weekDayTemplate: $('weekDayTemplate'),
    emptyStateTemplate: $('emptyStateTemplate'),
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function init() {
  if (state.initialized) return;
  state.initialized = true;

  cacheElements();
  populateSubjectOptions();
  // pathLength lets CSS animate the ring with normalized 0–100 units.
  els.progressCircle.setAttribute('pathLength', '100');
  els.progressCircle.style.strokeDasharray = '100';
  els.progressCircle.style.strokeDashoffset = '100';

  loadInitialData();
  bindEvents();

  state.selectedDate = todayKey();
  state.filter = 'all';
  renderAll({ animateList: true, animateProgress: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
