import { Exercise, ExercisePhase, ReportPeriod, WorkoutSession } from './types';

const KEY_ADAPTIVE = 'lfk_app_adaptive_v1';
const MAX_EVENTS = 600;

export type AdaptiveEventType =
  | 'SET_INC'
  | 'SET_DEC'
  | 'COMPLETE_ALL'
  | 'SKIP_EXERCISE'
  | 'UNSKIP_EXERCISE'
  | 'PAIN_CHANGE'
  | 'RPE_CHANGE'
  | 'TIMER_START'
  | 'TIMER_ADJUST'
  | 'COMMENT_EDIT'
  | 'SESSION_SAVE'
  | 'TAB_SWITCH'
  | 'PERIOD_SELECT'
  | 'QUICK_BACKTRACK';

export interface AdaptiveEvent {
  type: AdaptiveEventType;
  ts: number;
  value?: number;
  text?: string;
  exerciseId?: string;
}

export interface AdaptivePreferences {
  autoAdapt: boolean;
  compactCards: boolean;
  largeControls: boolean;
  preferredPeriod: ReportPeriod;
  dismissedIds: string[];
}

export interface AdaptiveState {
  events: AdaptiveEvent[];
  prefs: AdaptivePreferences;
  workoutStartedAt: number | null;
  completedSessionDurationsMin: number[];
  restPresetCounts: Record<number, number>;
  restAdjustSum: number;
  restAdjustCount: number;
  hourBuckets: { morning: number; day: number; evening: number };
  lastActionTs: number | null;
  lastActionType: AdaptiveEventType | null;
  lastActionExerciseId: string | null;
}

export interface AdaptiveSuggestion {
  id: string;
  title: string;
  reason: string;
  actionLabel: string;
  kind:
    | 'COMPACT_ON'
    | 'COMPACT_OFF'
    | 'LARGE_CONTROLS_ON'
    | 'REST_PRESET'
    | 'SKIP_REVIEW'
    | 'EASY_PROGRESS'
    | 'PAIN_LIGHTEN';
  numericValue?: number;
  exerciseId?: string;
  exerciseName?: string;
}

export interface AdaptiveSummary {
  totalEvents: number;
  avgSetIntervalSec: number | null;
  avgSessionMin: number | null;
  paceLabel: 'быстрый' | 'спокойный' | 'вдумчивый' | 'мало данных';
  completeAllRatio: number;
  backtrackCount: number;
  topRestPreset: number | null;
  preferredTimeOfDay: 'утро' | 'день' | 'вечер' | 'пока не определено';
  topKeywords: { word: string; count: number }[];
  suggestions: AdaptiveSuggestion[];
}

export function defaultAdaptiveState(): AdaptiveState {
  return {
    events: [],
    prefs: {
      autoAdapt: true,
      compactCards: false,
      largeControls: false,
      preferredPeriod: '7',
      dismissedIds: [],
    },
    workoutStartedAt: null,
    completedSessionDurationsMin: [],
    restPresetCounts: {},
    restAdjustSum: 0,
    restAdjustCount: 0,
    hourBuckets: { morning: 0, day: 0, evening: 0 },
    lastActionTs: null,
    lastActionType: null,
    lastActionExerciseId: null,
  };
}

export function loadAdaptiveState(): AdaptiveState {
  try {
    const raw = localStorage.getItem(KEY_ADAPTIVE);
    if (!raw) return defaultAdaptiveState();
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return defaultAdaptiveState();
    const base = defaultAdaptiveState();
    return {
      events: Array.isArray(obj.events) ? obj.events.slice(-MAX_EVENTS) : [],
      prefs: {
        autoAdapt:
          typeof obj.prefs?.autoAdapt === 'boolean'
            ? obj.prefs.autoAdapt
            : base.prefs.autoAdapt,
        compactCards: Boolean(obj.prefs?.compactCards),
        largeControls: Boolean(obj.prefs?.largeControls),
        preferredPeriod: ['7', '14', '30', 'ALL'].includes(
          obj.prefs?.preferredPeriod
        )
          ? obj.prefs.preferredPeriod
          : '7',
        dismissedIds: Array.isArray(obj.prefs?.dismissedIds)
          ? obj.prefs.dismissedIds.filter((s: unknown) => typeof s === 'string')
          : [],
      },
      workoutStartedAt:
        typeof obj.workoutStartedAt === 'number' ? obj.workoutStartedAt : null,
      completedSessionDurationsMin: Array.isArray(
        obj.completedSessionDurationsMin
      )
        ? obj.completedSessionDurationsMin.slice(-40)
        : [],
      restPresetCounts:
        obj.restPresetCounts && typeof obj.restPresetCounts === 'object'
          ? obj.restPresetCounts
          : {},
      restAdjustSum: Number(obj.restAdjustSum) || 0,
      restAdjustCount: Number(obj.restAdjustCount) || 0,
      hourBuckets: {
        morning: Number(obj.hourBuckets?.morning) || 0,
        day: Number(obj.hourBuckets?.day) || 0,
        evening: Number(obj.hourBuckets?.evening) || 0,
      },
      lastActionTs:
        typeof obj.lastActionTs === 'number' ? obj.lastActionTs : null,
      lastActionType:
        typeof obj.lastActionType === 'string'
          ? (obj.lastActionType as AdaptiveEventType)
          : null,
      lastActionExerciseId:
        typeof obj.lastActionExerciseId === 'string'
          ? obj.lastActionExerciseId
          : null,
    };
  } catch {
    return defaultAdaptiveState();
  }
}

export function saveAdaptiveState(state: AdaptiveState): void {
  try {
    localStorage.setItem(KEY_ADAPTIVE, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function getBucketForHour(hour: number): 'morning' | 'day' | 'evening' {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'day';
  return 'evening';
}

export function recordAdaptiveEvent(
  prev: AdaptiveState,
  event: Omit<AdaptiveEvent, 'ts'>
): AdaptiveState {
  const ts = Date.now();
  const nextEvents: AdaptiveEvent[] = [...prev.events, { ...event, ts }];

  let workoutStartedAt = prev.workoutStartedAt;
  const completedSessionDurationsMin = [...prev.completedSessionDurationsMin];
  const restPresetCounts = { ...prev.restPresetCounts };
  let restAdjustSum = prev.restAdjustSum;
  let restAdjustCount = prev.restAdjustCount;
  const hourBuckets = { ...prev.hourBuckets };

  // Detect rapid backtrack / mis-tap (e.g. SET_INC followed quickly by SET_DEC on same exercise)
  const isRapidReverse =
    prev.lastActionTs !== null &&
    ts - prev.lastActionTs < 3500 &&
    prev.lastActionExerciseId === (event.exerciseId ?? null) &&
    ((prev.lastActionType === 'SET_INC' && event.type === 'SET_DEC') ||
      (prev.lastActionType === 'SET_DEC' && event.type === 'SET_INC') ||
      (prev.lastActionType === 'SKIP_EXERCISE' &&
        event.type === 'UNSKIP_EXERCISE'));

  if (isRapidReverse) {
    nextEvents.push({
      type: 'QUICK_BACKTRACK',
      ts,
      exerciseId: event.exerciseId,
    });
  }

  // Track start of workout session on first interactive workout event
  if (
    workoutStartedAt === null &&
    (event.type === 'SET_INC' ||
      event.type === 'COMPLETE_ALL' ||
      event.type === 'PAIN_CHANGE' ||
      event.type === 'TIMER_START')
  ) {
    workoutStartedAt = ts;
  }

  if (event.type === 'TIMER_START' && typeof event.value === 'number') {
    restPresetCounts[event.value] = (restPresetCounts[event.value] ?? 0) + 1;
  }

  if (event.type === 'TIMER_ADJUST' && typeof event.value === 'number') {
    restAdjustSum += event.value;
    restAdjustCount += 1;
  }

  if (event.type === 'SESSION_SAVE') {
    if (workoutStartedAt !== null) {
      const durationMin = Math.round(((ts - workoutStartedAt) / 60000) * 10) / 10;
      if (durationMin >= 0.5 && durationMin <= 180) {
        completedSessionDurationsMin.push(durationMin);
      }
    }
    workoutStartedAt = null;
    const bucket = getBucketForHour(new Date(ts).getHours());
    hourBuckets[bucket] += 1;
  }

  return {
    ...prev,
    events: nextEvents.slice(-MAX_EVENTS),
    workoutStartedAt,
    completedSessionDurationsMin: completedSessionDurationsMin.slice(-40),
    restPresetCounts,
    restAdjustSum,
    restAdjustCount,
    hourBuckets,
    lastActionTs: ts,
    lastActionType: event.type,
    lastActionExerciseId: event.exerciseId ?? null,
  };
}

const KEYWORD_GROUPS: { label: string; stems: string[] }[] = [
  { label: 'легко / запас', stems: ['легк', 'прост', 'уверен', 'запас', 'комфорт'] },
  { label: 'тяжело / устал', stems: ['тяжел', 'устал', 'сложн', 'тяжк', 'выдох'] },
  { label: 'тянет / скованность', stems: ['тянет', 'тянул', 'скован', 'зажат', 'туг'] },
  { label: 'боль / дискомфорт', stems: ['бол', 'резк', 'прострел', 'ноет', 'дискомф'] },
  { label: 'хруст / щелчки', stems: ['хруст', 'щелк', 'щёлк', 'щелч'] },
  { label: 'темп / спешка', stems: ['быстр', 'спеш', 'медлен', 'пауз', 'отдых'] },
  { label: 'прогресс / лучше', stems: ['лучш', 'прогресс', 'прибав', 'больше', 'глубж'] },
];

export function analyzeAdaptiveBehavior(
  state: AdaptiveState,
  exercises: Exercise[],
  sessions: WorkoutSession[],
  currentRestDefault: number,
  painThreshold: number
): AdaptiveSummary {
  const { events, prefs } = state;

  // 1. Pace: intervals between set increments / complete-all clicks (1s .. 10min)
  const setClicks = events.filter(
    (e) => e.type === 'SET_INC' || e.type === 'COMPLETE_ALL'
  );
  const intervals: number[] = [];
  for (let i = 1; i < setClicks.length; i++) {
    const diffSec = (setClicks[i].ts - setClicks[i - 1].ts) / 1000;
    if (diffSec >= 1 && diffSec <= 600) {
      intervals.push(diffSec);
    }
  }
  const avgSetIntervalSec =
    intervals.length >= 2
      ? Math.round(
          (intervals.reduce((a, b) => a + b, 0) / intervals.length) * 10
        ) / 10
      : null;

  let paceLabel: AdaptiveSummary['paceLabel'] = 'мало данных';
  if (avgSetIntervalSec !== null) {
    if (avgSetIntervalSec < 12) paceLabel = 'быстрый';
    else if (avgSetIntervalSec <= 45) paceLabel = 'спокойный';
    else paceLabel = 'вдумчивый';
  }

  // 2. Average session duration
  const avgSessionMin =
    state.completedSessionDurationsMin.length > 0
      ? Math.round(
          (state.completedSessionDurationsMin.reduce((a, b) => a + b, 0) /
            state.completedSessionDurationsMin.length) *
            10
        ) / 10
      : null;

  // 3. Complete-all vs single-step ratio
  const completeAllCount = events.filter((e) => e.type === 'COMPLETE_ALL').length;
  const incCount = events.filter((e) => e.type === 'SET_INC').length;
  const totalSetActions = completeAllCount + incCount;
  const completeAllRatio =
    totalSetActions > 0 ? Math.round((completeAllCount / totalSetActions) * 100) : 0;

  // 4. Rapid backtracks (mis-tap / hesitation signals)
  const backtrackCount = events.filter((e) => e.type === 'QUICK_BACKTRACK').length;

  // 5. Most-used rest timer preset
  let topRestPreset: number | null = null;
  let topRestCount = 0;
  for (const [secStr, cnt] of Object.entries(state.restPresetCounts)) {
    if (cnt > topRestCount) {
      topRestCount = cnt;
      topRestPreset = Number(secStr);
    }
  }

  // 6. Preferred time of day
  const { morning, day, evening } = state.hourBuckets;
  const maxBucket = Math.max(morning, day, evening);
  const preferredTimeOfDay: AdaptiveSummary['preferredTimeOfDay'] =
    maxBucket === 0
      ? 'пока не определено'
      : morning >= day && morning >= evening
        ? 'утро'
        : day >= evening
          ? 'день'
          : 'вечер';

  // 7. Keyword analysis from session notes & exercise comments
  const allTexts: string[] = [];
  for (const s of sessions) {
    if (s.notes.trim()) allTexts.push(s.notes.toLowerCase());
    for (const r of s.results) {
      if (r.comment.trim()) allTexts.push(r.comment.toLowerCase());
    }
  }
  const keywordCounts: { word: string; count: number }[] = [];
  for (const group of KEYWORD_GROUPS) {
    let count = 0;
    for (const txt of allTexts) {
      if (group.stems.some((stem) => txt.includes(stem))) count += 1;
    }
    if (count > 0) keywordCounts.push({ word: group.label, count });
  }
  keywordCounts.sort((a, b) => b.count - a.count);
  const topKeywords = keywordCounts.slice(0, 4);

  // 8. Generate concrete, honest, reversible suggestions
  const suggestions: AdaptiveSuggestion[] = [];
  const dismissed = new Set(prefs.dismissedIds);

  if (
    !prefs.compactCards &&
    completeAllCount >= 3 &&
    completeAllRatio >= 55 &&
    !dismissed.has('compact-on')
  ) {
    suggestions.push({
      id: 'compact-on',
      title: 'Включить компактный режим карточек',
      reason: `Вы часто отмечаете упражнения целиком (${completeAllRatio}% действий). Компактный вид ускорит заполнение.`,
      actionLabel: 'Сделать компактнее',
      kind: 'COMPACT_ON',
    });
  }

  if (
    !prefs.largeControls &&
    backtrackCount >= 3 &&
    !dismissed.has('large-controls')
  ) {
    suggestions.push({
      id: 'large-controls',
      title: 'Увеличить кнопки подходов',
      reason: `Замечено ${backtrackCount} быстрых отмен/поправок. Крупные кнопки снизят число случайных нажатий.`,
      actionLabel: 'Увеличить кнопки',
      kind: 'LARGE_CONTROLS_ON',
    });
  }

  if (
    topRestPreset !== null &&
    topRestCount >= 3 &&
    topRestPreset !== currentRestDefault &&
    !dismissed.has(`rest-${topRestPreset}`)
  ) {
    suggestions.push({
      id: `rest-${topRestPreset}`,
      title: `Сделать отдых ${topRestPreset} сек по умолчанию`,
      reason: `Вы чаще всего запускали таймер на ${topRestPreset} сек (${topRestCount} раз) вместо ${currentRestDefault} сек.`,
      actionLabel: `Поставить ${topRestPreset}с`,
      kind: 'REST_PRESET',
      numericValue: topRestPreset,
    });
  }

  // Per-exercise behavioral patterns from real session history
  const recentSessions = sessions.slice(0, 6);
  for (const ex of exercises) {
    const records = recentSessions.flatMap((s) =>
      s.results.filter(
        (r) => r.exerciseId === ex.id || r.exerciseName === ex.name
      )
    );
    if (records.length === 0) continue;

    const skippedCount = records.filter((r) => r.skipped).length;
    if (skippedCount >= 2 && !dismissed.has(`skip-${ex.id}`)) {
      suggestions.push({
        id: `skip-${ex.id}`,
        title: `Пересмотреть «${ex.name}»`,
        reason: `Пропущено ${skippedCount} из последних ${records.length} раз. Можно снизить объём или перевести в «По самочувствию».`,
        actionLabel: 'Облегчить (-1 подх.)',
        kind: 'SKIP_REVIEW',
        exerciseId: ex.id,
        exerciseName: ex.name,
      });
      continue;
    }

    const doneRecords = records.filter((r) => !r.skipped && r.completedSets > 0);
    const maxPain =
      doneRecords.length > 0
        ? Math.max(...doneRecords.map((r) => r.painLevel))
        : 0;

    const easyComment = doneRecords.some((r) =>
      ['легк', 'запас', 'прост', 'лучш'].some((stem) =>
        r.comment.toLowerCase().includes(stem)
      )
    );
    const painComment = doneRecords.some((r) =>
      ['тянет', 'резк', 'бол', 'щелк', 'хруст'].some((stem) =>
        r.comment.toLowerCase().includes(stem)
      )
    );

    if (
      (maxPain >= painThreshold || (painComment && maxPain >= painThreshold - 1)) &&
      ex.sets > 1 &&
      !dismissed.has(`pain-${ex.id}`)
    ) {
      suggestions.push({
        id: `pain-${ex.id}`,
        title: `Снизить нагрузку в «${ex.name}»`,
        reason: `По данным боли (до ${maxPain}/10) и заметок упражнение даётся с дискомфортом.`,
        actionLabel: 'Уменьшить на 1 подх.',
        kind: 'PAIN_LIGHTEN',
        exerciseId: ex.id,
        exerciseName: ex.name,
      });
    } else if (
      ex.phase === ExercisePhase.LFK &&
      doneRecords.length >= 2 &&
      maxPain <= 2 &&
      easyComment &&
      !dismissed.has(`easy-${ex.id}`)
    ) {
      suggestions.push({
        id: `easy-${ex.id}`,
        title: `«${ex.name}» готово к росту`,
        reason: `Вы отмечали лёгкость в комментариях, а боль не превышала ${maxPain}/10.`,
        actionLabel: 'В «Тренировка»',
        kind: 'EASY_PROGRESS',
        exerciseId: ex.id,
        exerciseName: ex.name,
      });
    }
  }

  return {
    totalEvents: events.length,
    avgSetIntervalSec,
    avgSessionMin,
    paceLabel,
    completeAllRatio,
    backtrackCount,
    topRestPreset,
    preferredTimeOfDay,
    topKeywords,
    suggestions,
  };
}

export function formatBehaviorSummaryForReport(
  summary: AdaptiveSummary
): string[] {
  const lines: string[] = [];
  lines.push('[ПОВЕДЕНИЕ И ТЕМП ЗАНЯТИЙ]');
  lines.push(`Зафиксировано действий в приложении: ${summary.totalEvents}`);
  if (summary.avgSetIntervalSec !== null) {
    lines.push(
      `Темп отметок подходов: ${summary.paceLabel} (~${summary.avgSetIntervalSec} сек между кликами)`
    );
  }
  if (summary.avgSessionMin !== null) {
    lines.push(`Средняя длительность занятия: ~${summary.avgSessionMin} мин`);
  }
  if (summary.preferredTimeOfDay !== 'пока не определено') {
    lines.push(`Чаще всего тренируется: ${summary.preferredTimeOfDay}`);
  }
  if (summary.topRestPreset !== null) {
    lines.push(`Часто выбираемый отдых: ${summary.topRestPreset} сек`);
  }
  if (summary.completeAllRatio > 0) {
    lines.push(`Доля отметки «всё сразу»: ${summary.completeAllRatio}%`);
  }
  if (summary.backtrackCount > 0) {
    lines.push(`Быстрых поправок/отмен кликов: ${summary.backtrackCount}`);
  }
  if (summary.topKeywords.length > 0) {
    lines.push(
      `Повторяющиеся темы в заметках: ${summary.topKeywords
        .map((k) => `${k.word} (${k.count})`)
        .join(', ')}`
    );
  }
  return lines;
}
