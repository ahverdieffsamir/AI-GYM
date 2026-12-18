import {
  AiAnalysisResult,
  AiChatMessage,
  Exercise,
  ExerciseDraft,
  ExercisePhase,
  ExerciseSchedule,
  FocusArea,
  MovementRestriction,
  ThemeMode,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from './types';
import { findLibraryImage } from './exerciseLibrary';

const KEY_EXERCISES = 'lfk_app_exercises_v1';
const KEY_SESSIONS = 'lfk_app_sessions_v1';
const KEY_DRAFT = 'lfk_app_workout_draft_v1';
const KEY_PROFILE = 'lfk_app_profile_v1';
const KEY_WELLNESS = 'lfk_app_wellness_v1';
const KEY_AI_ANALYSIS = 'lfk_app_ai_analysis_v1';
const KEY_AI_CHAT = 'lfk_app_ai_chat_v1';

const VALID_FOCUS: FocusArea[] = [
  'GENERAL',
  'LOWER_BACK',
  'NECK_SHOULDERS',
  'KNEE',
  'SHOULDER',
];

const VALID_SCHEDULES: ExerciseSchedule[] = [
  'ANY',
  'DAILY',
  'MWF',
  'TTS',
  'BY_FEEL',
];

const VALID_THEMES: ThemeMode[] = ['auto', 'light', 'dark'];

const VALID_RESTRICTIONS: MovementRestriction[] = [
  'HERNIATION_PROTRUSION',
  'HYPERTENSION',
  'OSTEOPOROSIS',
  'PREGNANCY',
  'NO_TWISTS',
  'NO_IMPACT',
  'NO_DEEP_SQUATS',
  'NO_OVERHEAD',
];

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getTodayIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeIso(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function defaultProfile(): UserProfile {
  return {
    name: '',
    focusArea: 'GENERAL',
    weeklyGoal: 3,
    painThreshold: 5,
    defaultRestSeconds: 60,
    limitations: '',
    movementRestrictions: [],
    onboardingDone: false,
    themeMode: 'auto',
    dayStartHour: 7,
    dayEndHour: 19,
    voiceEnabled: true,
    voiceRate: 1.0,
    autoAdvance: true,
    reminders: {
      enabled: false,
      time: '09:00',
      days: [1, 3, 5],
    },
  };
}

function normalizeProfile(obj: Record<string, unknown> | null | undefined): UserProfile {
  const base = defaultProfile();
  if (!obj || typeof obj !== 'object') return base;
  const rem =
    obj.reminders && typeof obj.reminders === 'object'
      ? (obj.reminders as Record<string, unknown>)
      : {};
  const days = Array.isArray(rem.days)
    ? rem.days
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    : base.reminders.days;

  return {
    name: typeof obj.name === 'string' ? obj.name : base.name,
    focusArea: VALID_FOCUS.includes(obj.focusArea as FocusArea)
      ? (obj.focusArea as FocusArea)
      : base.focusArea,
    weeklyGoal:
      typeof obj.weeklyGoal === 'number' && Number.isFinite(obj.weeklyGoal)
        ? Math.max(1, Math.min(7, Math.round(obj.weeklyGoal)))
        : base.weeklyGoal,
    painThreshold:
      typeof obj.painThreshold === 'number' && Number.isFinite(obj.painThreshold)
        ? Math.max(3, Math.min(8, Math.round(obj.painThreshold)))
        : base.painThreshold,
    defaultRestSeconds: [30, 45, 60, 90, 120].includes(
      Number(obj.defaultRestSeconds)
    )
      ? Number(obj.defaultRestSeconds)
      : base.defaultRestSeconds,
    limitations:
      typeof obj.limitations === 'string' ? obj.limitations : base.limitations,
    movementRestrictions: Array.isArray(obj.movementRestrictions)
      ? Array.from(
          new Set(
            obj.movementRestrictions.filter((r): r is MovementRestriction =>
              VALID_RESTRICTIONS.includes(r as MovementRestriction)
            )
          )
        )
      : [],
    onboardingDone: Boolean(obj.onboardingDone),
    themeMode: VALID_THEMES.includes(obj.themeMode as ThemeMode)
      ? (obj.themeMode as ThemeMode)
      : 'auto',
    dayStartHour:
      typeof obj.dayStartHour === 'number'
        ? Math.max(4, Math.min(11, Math.round(obj.dayStartHour)))
        : base.dayStartHour,
    dayEndHour:
      typeof obj.dayEndHour === 'number'
        ? Math.max(16, Math.min(23, Math.round(obj.dayEndHour)))
        : base.dayEndHour,
    voiceEnabled:
      typeof obj.voiceEnabled === 'boolean'
        ? obj.voiceEnabled
        : base.voiceEnabled,
    voiceRate:
      typeof obj.voiceRate === 'number'
        ? Math.max(0.8, Math.min(1.4, obj.voiceRate))
        : base.voiceRate,
    autoAdvance:
      typeof obj.autoAdvance === 'boolean' ? obj.autoAdvance : base.autoAdvance,
    reminders: {
      enabled: Boolean(rem.enabled),
      time:
        typeof rem.time === 'string' && /^\d{2}:\d{2}$/.test(rem.time)
          ? rem.time
          : base.reminders.time,
      days: days.length > 0 ? days : base.reminders.days,
    },
  };
}

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(KEY_PROFILE);
    if (!raw) return defaultProfile();
    return normalizeProfile(JSON.parse(raw));
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(KEY_PROFILE, JSON.stringify(profile));
  } catch {
    // Ignore quota errors
  }
}

export function defaultExercises(): Exercise[] {
  return [
    {
      id: 'default-cat-cow',
      name: 'Кошка–корова',
      phase: ExercisePhase.LFK,
      sets: 2,
      repsOrDuration: '10 раз',
      notes: 'Плавно, без резкой боли, в такт дыханию',
      schedule: 'DAILY',
      focusArea: 'LOWER_BACK',
      imageUrl: findLibraryImage('Кошка–корова'),
    },
    {
      id: 'default-glute-bridge',
      name: 'Ягодичный мостик',
      phase: ExercisePhase.LFK,
      sets: 3,
      repsOrDuration: '12 раз',
      notes: 'Пауза 2 сек в верхней точке',
      schedule: 'ANY',
      focusArea: 'LOWER_BACK',
      imageUrl: findLibraryImage('Ягодичный мостик'),
    },
    {
      id: 'default-bird-dog',
      name: 'Птица–собака (Bird-Dog)',
      phase: ExercisePhase.LFK,
      sets: 3,
      repsOrDuration: '8 раз на сторону',
      notes: 'Держать поясницу нейтральной',
      schedule: 'ANY',
      focusArea: 'LOWER_BACK',
      imageUrl: findLibraryImage('Птица–собака (Bird-Dog)'),
    },
    {
      id: 'default-dead-bug',
      name: 'Мёртвый жук (Dead Bug)',
      phase: ExercisePhase.TRAINING,
      sets: 3,
      repsOrDuration: '8 раз на сторону',
      notes: 'Поясница прижата к полу',
      schedule: 'MWF',
      focusArea: 'GENERAL',
      imageUrl: findLibraryImage('Мёртвый жук (Dead Bug)'),
    },
    {
      id: 'default-breathing',
      name: 'Диафрагмальное дыхание',
      phase: ExercisePhase.LFK,
      sets: 2,
      repsOrDuration: '60 сек',
      notes: 'Медленный выдох, расслабление',
      schedule: 'DAILY',
      focusArea: 'GENERAL',
    },
  ];
}

export function loadExercises(): Exercise[] {
  try {
    const raw = localStorage.getItem(KEY_EXERCISES);
    if (!raw) {
      const defaults = defaultExercises();
      saveExercises(defaults);
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultExercises();
    return parsed.map((obj) => {
      const name = typeof obj.name === 'string' ? obj.name : 'Упражнение';
      return {
        id: typeof obj.id === 'string' && obj.id ? obj.id : createId(),
        name,
        phase:
          obj.phase === ExercisePhase.TRAINING
            ? ExercisePhase.TRAINING
            : ExercisePhase.LFK,
        sets:
          typeof obj.sets === 'number' && Number.isFinite(obj.sets)
            ? Math.max(1, Math.min(20, Math.round(obj.sets)))
            : 3,
        repsOrDuration:
          typeof obj.repsOrDuration === 'string' && obj.repsOrDuration.trim()
            ? obj.repsOrDuration
            : '10 раз',
        targetWeightKg:
          typeof obj.targetWeightKg === 'number' && obj.targetWeightKg > 0
            ? obj.targetWeightKg
            : undefined,
        notes: typeof obj.notes === 'string' ? obj.notes : '',
        schedule: VALID_SCHEDULES.includes(obj.schedule) ? obj.schedule : 'ANY',
        focusArea: VALID_FOCUS.includes(obj.focusArea)
          ? obj.focusArea
          : undefined,
        imageUrl:
          typeof obj.imageUrl === 'string' && obj.imageUrl
            ? obj.imageUrl
            : findLibraryImage(name),
      };
    });
  } catch {
    return defaultExercises();
  }
}

export function saveExercises(exercises: Exercise[]): void {
  try {
    localStorage.setItem(KEY_EXERCISES, JSON.stringify(exercises));
  } catch {
    // Ignore
  }
}

const KEY_PREV_EXERCISES = 'lfk_app_prev_exercises_v1';
const KEY_PREV_EXERCISES_HISTORY = 'lfk_app_prev_exercises_history_v1';
export const MAX_PLAN_SNAPSHOTS = 3;

export interface PlanSnapshot {
  savedAt: string;
  exercises: Exercise[];
}

export function loadPreviousPlanHistory(): PlanSnapshot[] {
  try {
    const rawHistory = localStorage.getItem(KEY_PREV_EXERCISES_HISTORY);
    if (rawHistory) {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (item): item is PlanSnapshot =>
              Boolean(
                item &&
                  typeof item.savedAt === 'string' &&
                  Array.isArray(item.exercises) &&
                  item.exercises.length > 0
              )
          )
          .slice(0, MAX_PLAN_SNAPSHOTS);
      }
    }
    const legacyRaw = localStorage.getItem(KEY_PREV_EXERCISES);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (Array.isArray(legacy) && legacy.length > 0) {
        return [{ savedAt: new Date().toISOString(), exercises: legacy }];
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function savePreviousPlanHistory(history: PlanSnapshot[]): void {
  try {
    const trimmed = history.slice(0, MAX_PLAN_SNAPSHOTS);
    localStorage.setItem(KEY_PREV_EXERCISES_HISTORY, JSON.stringify(trimmed));
    if (trimmed.length > 0) {
      localStorage.setItem(
        KEY_PREV_EXERCISES,
        JSON.stringify(trimmed[0].exercises)
      );
    } else {
      localStorage.removeItem(KEY_PREV_EXERCISES);
    }
  } catch {
    // Ignore
  }
}

export function clearPreviousPlanHistory(): void {
  try {
    localStorage.removeItem(KEY_PREV_EXERCISES_HISTORY);
    localStorage.removeItem(KEY_PREV_EXERCISES);
  } catch {
    // Ignore
  }
}

export function loadPreviousExercises(): Exercise[] | null {
  const history = loadPreviousPlanHistory();
  return history.length > 0 ? history[0].exercises : null;
}

export function savePreviousExercises(exercises: Exercise[]): void {
  const history = loadPreviousPlanHistory();
  savePreviousPlanHistory([
    { savedAt: new Date().toISOString(), exercises },
    ...history,
  ]);
}

export function clearPreviousExercises(): void {
  clearPreviousPlanHistory();
}

export function loadSessions(): WorkoutSession[] {
  try {
    const raw = localStorage.getItem(KEY_SESSIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((obj) => ({
        id: typeof obj.id === 'string' && obj.id ? obj.id : createId(),
        dateIso:
          typeof obj.dateIso === 'string' ? obj.dateIso : getTodayIso(),
        timeIso: typeof obj.timeIso === 'string' ? obj.timeIso : '00:00',
        generalPainBefore: Number(obj.generalPainBefore) || 0,
        generalPainAfter: Number(obj.generalPainAfter) || 0,
        fatigueRpe: Number(obj.fatigueRpe) || 0,
        notes: typeof obj.notes === 'string' ? obj.notes : '',
        results: Array.isArray(obj.results)
          ? obj.results.map((r: Record<string, unknown>) => ({
              exerciseId: String(r.exerciseId ?? ''),
              exerciseName: String(r.exerciseName ?? ''),
              phase:
                r.phase === ExercisePhase.TRAINING
                  ? ExercisePhase.TRAINING
                  : ExercisePhase.LFK,
              targetSets: Number(r.targetSets) || 3,
              targetReps: String(r.targetReps ?? ''),
              completedSets: Number(r.completedSets) || 0,
              actualReps:
                typeof r.actualReps === 'string' && r.actualReps
                  ? r.actualReps
                  : undefined,
              weightKg:
                typeof r.weightKg === 'number' && r.weightKg > 0
                  ? r.weightKg
                  : undefined,
              durationSec:
                typeof r.durationSec === 'number' && r.durationSec > 0
                  ? r.durationSec
                  : undefined,
              painLevel: Number(r.painLevel) || 0,
              comment: String(r.comment ?? ''),
              skipped: Boolean(r.skipped),
              skipReason:
                typeof r.skipReason === 'string' ? r.skipReason : undefined,
            }))
          : [],
      }))
      .sort((a, b) =>
        `${b.dateIso} ${b.timeIso}`.localeCompare(`${a.dateIso} ${a.timeIso}`)
      );
  } catch {
    return [];
  }
}

export function saveSessions(sessions: WorkoutSession[]): void {
  try {
    localStorage.setItem(KEY_SESSIONS, JSON.stringify(sessions));
  } catch {
    // Ignore
  }
}

export function loadWellnessEntries(): Record<string, WellnessEntry> {
  try {
    const raw = localStorage.getItem(KEY_WELLNESS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export function saveWellnessEntries(
  entries: Record<string, WellnessEntry>
): void {
  try {
    localStorage.setItem(KEY_WELLNESS, JSON.stringify(entries));
  } catch {
    // Ignore
  }
}

export function loadAiAnalysis(): AiAnalysisResult | null {
  try {
    const raw = localStorage.getItem(KEY_AI_ANALYSIS);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || typeof obj.summary !== 'string') {
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

export function saveAiAnalysis(analysis: AiAnalysisResult | null): void {
  try {
    if (!analysis) localStorage.removeItem(KEY_AI_ANALYSIS);
    else localStorage.setItem(KEY_AI_ANALYSIS, JSON.stringify(analysis));
  } catch {
    // Ignore
  }
}

export function loadAiChat(): AiChatMessage[] {
  try {
    const raw = localStorage.getItem(KEY_AI_CHAT);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-40);
  } catch {
    return [];
  }
}

export function saveAiChat(messages: AiChatMessage[]): void {
  try {
    localStorage.setItem(KEY_AI_CHAT, JSON.stringify(messages.slice(-40)));
  } catch {
    // Ignore
  }
}

export interface PersistedWorkoutDraft {
  dateIso?: string;
  timeIso?: string;
  painBefore: number;
  painAfter: number;
  fatigueRpe: number;
  sessionNotes: string;
  drafts: Record<string, ExerciseDraft>;
}

export function loadWorkoutDraft(): PersistedWorkoutDraft | null {
  try {
    const raw = localStorage.getItem(KEY_DRAFT);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    return {
      dateIso: typeof obj.dateIso === 'string' ? obj.dateIso : undefined,
      timeIso: typeof obj.timeIso === 'string' ? obj.timeIso : undefined,
      painBefore: Number(obj.painBefore) || 0,
      painAfter: Number(obj.painAfter) || 0,
      fatigueRpe: typeof obj.fatigueRpe === 'number' ? obj.fatigueRpe : 4,
      sessionNotes: typeof obj.sessionNotes === 'string' ? obj.sessionNotes : '',
      drafts:
        obj.drafts && typeof obj.drafts === 'object' ? obj.drafts : {},
    };
  } catch {
    return null;
  }
}

export function saveWorkoutDraft(draft: PersistedWorkoutDraft): void {
  try {
    localStorage.setItem(KEY_DRAFT, JSON.stringify(draft));
  } catch {
    // Ignore
  }
}

export function clearWorkoutDraft(): void {
  try {
    localStorage.removeItem(KEY_DRAFT);
  } catch {
    // Ignore
  }
}

export interface BackupPayload {
  version: 2;
  exportedAt: string;
  profile: UserProfile;
  exercises: Exercise[];
  sessions: WorkoutSession[];
  wellness: Record<string, WellnessEntry>;
}

export function createBackupJson(
  profile: UserProfile,
  exercises: Exercise[],
  sessions: WorkoutSession[],
  wellness: Record<string, WellnessEntry>
): string {
  const payload: BackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile,
    exercises,
    sessions,
    wellness,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): BackupPayload | null {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    if (!Array.isArray(obj.exercises) || !Array.isArray(obj.sessions)) {
      return null;
    }
    return {
      version: 2,
      exportedAt:
        typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
      profile: normalizeProfile(obj.profile),
      exercises: obj.exercises,
      sessions: obj.sessions,
      wellness:
        obj.wellness && typeof obj.wellness === 'object' ? obj.wellness : {},
    };
  } catch {
    return null;
  }
}

export function parsePlanFromText(rawText: string): Exercise[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.includes('|'));

  const parsed: Exercise[] = [];

  for (const line of lines) {
    const cleaned = line.replace(/^\s*(?:\d+[.)]\s*|[-*•]\s*)/, '').trim();
    const parts = cleaned.split('|').map((p) => p.trim());
    if (parts.length < 2) continue;

    const name = parts[0];
    if (
      name.toLowerCase() === 'название' &&
      parts[1].toLowerCase().includes('лфк')
    ) {
      continue;
    }
    if (!name) continue;

    const phaseRaw = (parts[1] ?? '').toLowerCase();
    const phase =
      phaseRaw.includes('трен') || phaseRaw.includes('train')
        ? ExercisePhase.TRAINING
        : ExercisePhase.LFK;

    const setsMatch = (parts[2] ?? '').match(/\d+/);
    const sets = setsMatch
      ? Math.max(1, Math.min(20, Number(setsMatch[0])))
      : 3;

    const repsOrDuration = parts[3]?.trim() || '10 раз';
    const notes = parts.slice(4).join(' | ').trim();

    parsed.push({
      id: createId(),
      name,
      phase,
      sets,
      repsOrDuration,
      notes,
      schedule: 'ANY',
      imageUrl: findLibraryImage(name),
    });
  }

  return parsed;
}
