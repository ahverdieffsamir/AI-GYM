export enum ExercisePhase {
  LFK = 'LFK',
  TRAINING = 'TRAINING',
}

export const PHASE_LABEL: Record<ExercisePhase, string> = {
  [ExercisePhase.LFK]: 'ЛФК',
  [ExercisePhase.TRAINING]: 'Тренировка',
};

export type FocusArea =
  | 'GENERAL'
  | 'LOWER_BACK'
  | 'NECK_SHOULDERS'
  | 'KNEE'
  | 'SHOULDER';

export const FOCUS_AREA_LABEL: Record<FocusArea, string> = {
  GENERAL: 'Общая реабилитация',
  LOWER_BACK: 'Поясница и кор',
  NECK_SHOULDERS: 'Шея и верх спины',
  KNEE: 'Колено',
  SHOULDER: 'Плечевой сустав',
};

export type ExerciseSchedule =
  | 'ANY'
  | 'DAILY'
  | 'MWF'
  | 'TTS'
  | 'BY_FEEL';

export const SCHEDULE_LABEL: Record<ExerciseSchedule, string> = {
  ANY: 'Любой день',
  DAILY: 'Каждый день',
  MWF: 'Пн / Ср / Пт',
  TTS: 'Вт / Чт / Сб',
  BY_FEEL: 'По самочувствию',
};

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface ReminderSettings {
  enabled: boolean;
  time: string; // HH:mm
  days: number[]; // 1=Mon .. 7=Sun
}

export type MovementRestriction =
  | 'HERNIATION_PROTRUSION'
  | 'HYPERTENSION'
  | 'OSTEOPOROSIS'
  | 'PREGNANCY'
  | 'NO_TWISTS'
  | 'NO_IMPACT'
  | 'NO_DEEP_SQUATS'
  | 'NO_OVERHEAD';

export const MOVEMENT_RESTRICTION_LABEL: Record<MovementRestriction, string> = {
  HERNIATION_PROTRUSION: 'Грыжа / протрузия позвоночника',
  HYPERTENSION: 'Гипертония / повышенное давление',
  OSTEOPOROSIS: 'Остеопороз',
  PREGNANCY: 'Беременность',
  NO_TWISTS: 'Запрет на скручивания',
  NO_IMPACT: 'Запрет на прыжки и ударную нагрузку',
  NO_DEEP_SQUATS: 'Запрет на глубокие приседания',
  NO_OVERHEAD: 'Запрет на подъёмы рук над головой',
};

export interface UserProfile {
  name: string;
  focusArea: FocusArea;
  weeklyGoal: number;
  painThreshold: number;
  defaultRestSeconds: number;
  limitations: string;
  movementRestrictions?: MovementRestriction[];
  onboardingDone: boolean;
  themeMode: ThemeMode;
  dayStartHour: number;
  dayEndHour: number;
  voiceEnabled: boolean;
  voiceRate: number;
  autoAdvance: boolean;
  reminders: ReminderSettings;
}

export interface Exercise {
  id: string;
  name: string;
  phase: ExercisePhase;
  sets: number;
  repsOrDuration: string;
  targetWeightKg?: number;
  notes: string;
  schedule?: ExerciseSchedule;
  imageUrl?: string;
  focusArea?: FocusArea;
}

export interface ExerciseResult {
  exerciseId: string;
  exerciseName: string;
  phase: ExercisePhase;
  targetSets: number;
  targetReps: string;
  completedSets: number;
  actualReps?: string;
  weightKg?: number;
  durationSec?: number;
  painLevel: number;
  comment: string;
  skipped?: boolean;
  skipReason?: string;
}

export interface WorkoutSession {
  id: string;
  dateIso: string; // yyyy-MM-dd
  timeIso: string; // HH:mm
  generalPainBefore: number;
  generalPainAfter: number;
  fatigueRpe: number;
  notes: string;
  results: ExerciseResult[];
}

export interface ExerciseDraft {
  completedSets: number;
  actualReps?: string;
  weightKg?: string;
  durationSec?: string;
  painLevel: number;
  comment: string;
  skipped?: boolean;
  skipReason?: string;
}

export interface WellnessEntry {
  dateIso: string; // yyyy-MM-dd
  sleepHours: number;
  sleepQuality: number; // 1..5
  stressLevel: number; // 1..10
  morningStiffness: number; // 0..10
  notes: string;
}

export interface MediaRecordMeta {
  id: string;
  dateIso: string;
  sessionId?: string;
  exerciseName?: string;
  kind: 'photo' | 'video';
  mimeType: string;
  fileName: string;
  note: string;
  createdAt: number;
}

export interface ProposedPlanExercise {
  sourceId?: string;
  name: string;
  phase: 'LFK' | 'TRAINING';
  sets: number;
  repsOrDuration: string;
  targetWeightKg?: number;
  notes: string;
  changeReason: string;
  custom?: boolean;
}

export interface AiAnalysisResult {
  summary: string;
  painTrend: string;
  recoveryInsight: string;
  warnings: string[];
  recommendations: string[];
  proposedPlan: ProposedPlanExercise[];
  hardStop?: boolean;
  strictReliefMode?: boolean;
  analyzedAt?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: number;
}

export enum AppTab {
  WORKOUT = 'WORKOUT',
  PLAN = 'PLAN',
  CALENDAR = 'CALENDAR',
  REPORT = 'REPORT',
  AI = 'AI',
}

export type ExerciseProgressStatus =
  | 'REDUCE'
  | 'PROGRESS'
  | 'SKIPPED'
  | 'HOLD';

export interface ExerciseWeeklyStat {
  exerciseId: string;
  name: string;
  phase: ExercisePhase;
  timesDone: number;
  timesSkipped: number;
  avgCompletion: number;
  maxPain: number;
  maxWeightKg: number;
  statusKey: ExerciseProgressStatus;
  statusText: string;
  comments: string[];
}

export type ReportPeriod = '7' | '14' | '30' | 'ALL';

export interface ReportOptions {
  includeProfile: boolean;
  includeBehavior: boolean;
  includeWellness: boolean;
  includeSessionLog: boolean;
  includeAgentPrompt: boolean;
}

export interface WeeklySummaryData {
  period: ReportPeriod;
  startDateIso: string;
  endDateIso: string;
  sessions: WorkoutSession[];
  avgPainBefore: number;
  avgPainAfter: number;
  maxPainAfter: number;
  avgRpe: number;
  lfkBlocksDone: number;
  trainingBlocksDone: number;
  exerciseStats: ExerciseWeeklyStat[];
}
