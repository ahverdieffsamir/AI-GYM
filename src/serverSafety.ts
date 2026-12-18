import {
  clampProposedExercise,
  clampRepsOrDuration,
  findMatchingPrevious,
  isFuzzyExerciseMatch,
  normalizeExerciseName,
  PLAN_LIMITS,
} from './planSafety.ts';
import type { FocusArea, MovementRestriction } from './types';

export interface ValidatedProposedExercise {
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

export interface ValidatedAnalysis {
  summary: string;
  painTrend: string;
  recoveryInsight: string;
  warnings: string[];
  recommendations: string[];
  proposedPlan: ValidatedProposedExercise[];
  hardStop?: boolean;
  strictReliefMode?: boolean;
}

export interface ClientPlanItem {
  id: string;
  name: string;
  phase: 'LFK' | 'TRAINING';
  sets: number;
  repsOrDuration: string;
  targetWeightKg?: number;
}

export interface ClientExerciseStatus {
  exerciseId?: string;
  name: string;
  status: 'REDUCE' | 'HOLD' | 'PROGRESS' | 'SKIPPED';
}

export interface RecentSessionResultItem {
  exerciseId?: string;
  exerciseName: string;
  painLevel: number;
  skipped: boolean;
  comment?: string;
}

export interface RecentSessionRecord {
  dateIso: string;
  timeIso: string;
  generalPainBefore: number;
  generalPainAfter: number;
  notes?: string;
  results: RecentSessionResultItem[];
}

export interface SafetyLibraryEntry {
  name: string;
  contraindications?: FocusArea[];
  movementTags?: string[];
}

export interface SafetyRuleContext {
  focusArea?: FocusArea;
  limitations?: string;
  movementRestrictions?: MovementRestriction[];
  library?: SafetyLibraryEntry[];
  redFlagMatches?: string[];
  hasRecentSessions?: boolean;
}

const VALID_FOCUS_AREAS = new Set<FocusArea>([
  'GENERAL',
  'LOWER_BACK',
  'NECK_SHOULDERS',
  'KNEE',
  'SHOULDER',
]);

const VALID_MOVEMENT_RESTRICTIONS = new Set<MovementRestriction>([
  'HERNIATION_PROTRUSION',
  'HYPERTENSION',
  'OSTEOPOROSIS',
  'PREGNANCY',
  'NO_TWISTS',
  'NO_IMPACT',
  'NO_DEEP_SQUATS',
  'NO_OVERHEAD',
]);

export function sanitizeFocusArea(raw: unknown): FocusArea | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_FOCUS_AREAS.has(raw as FocusArea)
    ? (raw as FocusArea)
    : undefined;
}

export function sanitizeMovementRestrictions(
  raw: unknown
): MovementRestriction[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<MovementRestriction>();
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      VALID_MOVEMENT_RESTRICTIONS.has(item as MovementRestriction)
    ) {
      out.add(item as MovementRestriction);
    }
  }
  return Array.from(out);
}

export function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/gu, ' ').trim().slice(0, maxLen);
}

export function cleanStringArray(
  value: unknown,
  maxItems: number,
  maxLen: number
): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const cleaned = cleanString(item, maxLen);
    if (cleaned) out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function clampPain(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(10, Math.round(num * 10) / 10));
}

function isValidIsoDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(text);
}

export function sanitizeRecentSessions(raw: unknown): RecentSessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const parsed: RecentSessionRecord[] = [];
  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dateIso = cleanString(obj.dateIso, 10);
    if (!isValidIsoDate(dateIso)) continue;
    const rawTime = cleanString(obj.timeIso, 5);
    const timeIso = /^\d{2}:\d{2}$/u.test(rawTime) ? rawTime : '00:00';
    const notes = cleanString(obj.notes, 400) || undefined;

    const results: RecentSessionResultItem[] = [];
    if (Array.isArray(obj.results)) {
      for (const r of obj.results.slice(0, 30)) {
        if (!r || typeof r !== 'object') continue;
        const rObj = r as Record<string, unknown>;
        const exerciseName = cleanString(rObj.exerciseName, 120);
        if (!exerciseName) continue;
        const exerciseId = cleanString(rObj.exerciseId, 80) || undefined;
        const skipped = rObj.skipped === true;
        const painLevel = skipped ? 0 : clampPain(rObj.painLevel);
        const comment = cleanString(rObj.comment, 240) || undefined;
        results.push({
          ...(exerciseId ? { exerciseId } : {}),
          exerciseName,
          painLevel,
          skipped,
          ...(comment ? { comment } : {}),
        });
      }
    }

    parsed.push({
      dateIso,
      timeIso,
      generalPainBefore: clampPain(obj.generalPainBefore),
      generalPainAfter: clampPain(obj.generalPainAfter),
      ...(notes ? { notes } : {}),
      results,
    });
  }
  // Sort chronologically FIRST, then keep the 40 most recent sessions
  return parsed
    .sort((a, b) =>
      `${a.dateIso} ${a.timeIso}`.localeCompare(`${b.dateIso} ${b.timeIso}`)
    )
    .slice(-40);
}

function getIsoDaysAgo(days: number, now: Date): string {
  const copy = new Date(now.getTime());
  copy.setDate(copy.getDate() - days);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, '0');
  const d = String(copy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function selectRecentSafetyWindow(
  sessions: RecentSessionRecord[],
  now: Date = new Date()
): RecentSessionRecord[] {
  if (sessions.length === 0) return [];
  const sorted = [...sessions].sort((a, b) =>
    `${a.dateIso} ${a.timeIso}`.localeCompare(`${b.dateIso} ${b.timeIso}`)
  );
  const lastFiveSet = new Set(sorted.slice(-5));
  const cutoffIso = getIsoDaysAgo(13, now);
  return sorted.filter((s) => lastFiveSet.has(s) || s.dateIso >= cutoffIso);
}

export function selectRedFlagSessionWindow(
  sessions: RecentSessionRecord[],
  now: Date = new Date()
): RecentSessionRecord[] {
  if (sessions.length === 0) return [];
  const sorted = [...sessions].sort((a, b) =>
    `${a.dateIso} ${a.timeIso}`.localeCompare(`${b.dateIso} ${b.timeIso}`)
  );
  const latestSession = sorted[sorted.length - 1];
  const cutoffIso = getIsoDaysAgo(2, now); // last 3 calendar days (today, -1, -2)
  return sorted.filter((s) => s === latestSession || s.dateIso >= cutoffIso);
}

export function computeServerSafetyMetrics(
  sessions: RecentSessionRecord[],
  now: Date = new Date()
): { maxPain: number; maxPainDelta: number; windowSessionCount: number } {
  const windowSessions = selectRecentSafetyWindow(sessions, now);
  let maxPain = 0;
  let maxPainDelta = 0;
  for (const s of windowSessions) {
    maxPain = Math.max(maxPain, s.generalPainBefore, s.generalPainAfter);
    maxPainDelta = Math.max(
      maxPainDelta,
      s.generalPainAfter - s.generalPainBefore
    );
    for (const r of s.results) {
      if (!r.skipped) {
        maxPain = Math.max(maxPain, r.painLevel);
      }
    }
  }
  return {
    maxPain,
    maxPainDelta,
    windowSessionCount: windowSessions.length,
  };
}

export function computeServerReduceStatuses(
  sessions: RecentSessionRecord[],
  painThreshold = 5,
  now: Date = new Date()
): ClientExerciseStatus[] {
  const safeThreshold = Number.isFinite(painThreshold)
    ? Math.max(3, Math.min(7, Math.round(painThreshold)))
    : 5;
  const windowSessions = selectRecentSafetyWindow(sessions, now);
  const reduceMap = new Map<string, ClientExerciseStatus>();

  for (const s of windowSessions) {
    for (const r of s.results) {
      if (r.skipped) continue;
      if (r.painLevel >= safeThreshold) {
        const key = normalizeExerciseName(r.exerciseName);
        if (!key) continue;
        reduceMap.set(key, {
          ...(r.exerciseId ? { exerciseId: r.exerciseId } : {}),
          name: r.exerciseName,
          status: 'REDUCE',
        });
      }
    }
  }

  return Array.from(reduceMap.values());
}

interface RedFlagRule {
  label: string;
  acute: boolean;
  pattern: RegExp;
}

const RED_FLAG_RULES: RedFlagRule[] = [
  // Acute symptoms — ALWAYS trigger regardless of negation words
  {
    label: 'онемение или потеря чувствительности',
    acute: true,
    pattern:
      /(?<!\p{L})(?:онемел\p{L}*|онемени\p{L}*|неме[ею]т\p{L}*|не\s+чувству[юет]\s+(?:ног\p{L}*|рук\p{L}*|стоп\p{L}*|пал[еь]ц\p{L}*|кист\p{L}*)|потер[яи]\s+чувствительност\p{L}*|ватн\p{L}*\s+(?:ног\p{L}*|рук\p{L}*|стоп\p{L}*)|мурашк\p{L}*\s+и\s+слабост\p{L}*)(?!\p{L})/iu,
  },
  {
    label: 'слабость в конечности или парез',
    acute: true,
    pattern:
      /(?<!\p{L})(?:парез\p{L}*|паралич\p{L}*|подкашива\p{L}*\s+ног\p{L}*|волочит\p{L}*\s+стоп\p{L}*|слабост\p{L}*\s+в\s+(?:ног\p{L}*|рук\p{L}*|стоп\p{L}*|кист\p{L}*))(?!\p{L})/iu,
  },
  {
    label: 'нарушение контроля тазовых органов',
    acute: true,
    pattern:
      /(?<!\p{L})(?:нарушени\p{L}*\s+мочеиспускани\p{L}*|недержани\p{L}*\s+моч\p{L}*|задержк\p{L}*\s+моч\p{L}*|тазов\p{L}*\s+орган\p{L}*|конск\p{L}*\s+хвост\p{L}*|онемени\p{L}*\s+(?:промежност\p{L}*|пахов\p{L}*))(?!\p{L})/iu,
  },
  {
    label: 'боль в груди, одышка или обморок',
    acute: true,
    pattern:
      /(?<!\p{L})(?:бол[ьи]\s+в\s+груд\p{L}*|давит\s+в\s+груд\p{L}*|одышк\p{L}*|задыха\p{L}*|обморок\p{L}*|потер[яи]\s+сознани\p{L}*)(?!\p{L})/iu,
  },
  {
    label: 'подозрение на перелом/вывих/разрыв',
    acute: true,
    pattern:
      /(?<!\p{L})(?:перелом\p{L}*|вывих\p{L}*|разрыв\s+связ\p{L}*|упал\p{L}*\s+и\s+не\s+мог\p{L}*)(?!\p{L})/iu,
  },
  // Non-acute symptoms — respect preceding negations ("нет", "без", "не было")
  {
    label: 'острая/стреляющая или иррадиирующая боль',
    acute: false,
    pattern:
      /(?<!\p{L})(?:остр(?:ая|ой|ую|ые)|резк(?:ая|ой|ую)|нестерпим\p{L}*|невыносим\p{L}*|сильн(?:ая|ой|ую)\s+бол\p{L}*|адск(?:ая|ой|ую)\s+бол\p{L}*|резко\s+кольнул\p{L}*|кинжальн\p{L}*|стреляющ\p{L}*|прострел\p{L}*|иррадииру\p{L}*|отда[её]т\s+в\s+(?:ног\p{L}*|рук\p{L}*|пал[еь]ц\p{L}*|стоп\p{L}*|кист\p{L}*|ягодиц\p{L}*|пах\p{L}*))(?!\p{L})/iu,
  },
  {
    label: 'выраженный отёк, покраснение или высокая температура',
    acute: false,
    pattern:
      /(?<!\p{L})(?:сильн\p{L}*\s+от[её]к\p{L}*|выраженн\p{L}*\s+от[её]к\p{L}*|сустав\s+опух\p{L}*|распух\p{L}*|покраснени\p{L}*|горяч(?:ий|ая|ее)\s+сустав|лихорадк\p{L}*|высок\p{L}*\s+температур\p{L}*|температур\p{L}*\s+(?:3[89]|4[01])(?:[.,]\d)?)(?!\p{L})/iu,
  },
  {
    label: 'головокружение',
    acute: false,
    pattern:
      /(?<!\p{L})(?:головокружени\p{L}*|кружится\s+голова)(?!\p{L})/iu,
  },
  {
    label: 'свежая травма',
    acute: false,
    pattern: /(?<!\p{L})свеж\p{L}*\s+травм\p{L}*(?!\p{L})/iu,
  },
];

const NEGATION_BEFORE_RE =
  /(?<!\p{L})(?:нет|без|не\s+было|не\s+бывает|не\s+отмеча\p{L}*|не\s+наблюда\p{L}*|отсутству\p{L}*)(?!\p{L})/iu;

const NEGATION_AFTER_RE =
  /^\s*(?:[\p{L}-]+\s+){0,2}(?:нет|не\s+было|не\s+бывает|не\s+отмеча\p{L}*|не\s+наблюда\p{L}*|отсутству\p{L}*)(?!\p{L})/iu;

function hasNonNegatedMatch(text: string, rule: RedFlagRule): boolean {
  const globalFlags = rule.pattern.flags.includes('g')
    ? rule.pattern.flags
    : `${rule.pattern.flags}g`;
  const re = new RegExp(rule.pattern.source, globalFlags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (rule.acute) return true;
    const rawBefore = text.slice(Math.max(0, m.index - 28), m.index);
    const beforeParts = rawBefore.split(/[.!?;,:\n]/u);
    const immediateBefore = beforeParts[beforeParts.length - 1] ?? '';

    const afterStart = m.index + m[0].length;
    const rawAfter = text.slice(afterStart, afterStart + 32);
    const afterParts = rawAfter.split(/[.!?;,:\n]/u);
    const immediateAfter = afterParts[0] ?? '';

    if (
      !NEGATION_BEFORE_RE.test(immediateBefore) &&
      !NEGATION_AFTER_RE.test(immediateAfter)
    ) {
      return true;
    }
    if (m[0].length === 0) re.lastIndex += 1;
  }
  return false;
}

export function detectUserRedFlags(text: string): string[] {
  if (!text || !text.trim()) return [];
  const matches: string[] = [];
  for (const rule of RED_FLAG_RULES) {
    if (hasNonNegatedMatch(text, rule)) {
      matches.push(rule.label);
    }
  }
  return matches;
}

export function detectRedFlagsInRecentSessions(
  sessions: RecentSessionRecord[],
  now: Date = new Date()
): string[] {
  const found = new Set<string>();
  const windowSessions = selectRedFlagSessionWindow(sessions, now);
  for (const s of windowSessions) {
    if (s.notes) {
      for (const m of detectUserRedFlags(s.notes)) found.add(m);
    }
    for (const r of s.results) {
      if (r.comment) {
        for (const m of detectUserRedFlags(r.comment)) found.add(m);
      }
    }
  }
  return Array.from(found);
}

export function buildRedFlagResponse(matches: string[]): string {
  const list =
    matches.length > 0 ? ` (${matches.slice(0, 3).join(', ')})` : '';
  return [
    `В вашем сообщении или недавних заметках отмечены тревожные симптомы${list}.`,
    'Пожалуйста, немедленно прекратите занятие и не выполняйте упражнения через боль или дискомфорт.',
    'При нарастающих или острых симптомах (боль в груди, одышка, слабость/онемение, нарушение мочеиспускания, подозрение на травму) срочно обратитесь за неотложной помощью — позвоните 112.',
    'Возобновлять ЛФК и тренировки можно только после очного осмотра врача.',
  ].join(' ');
}

export function buildHardStopAnalysis(
  redFlagMatches: string[]
): ValidatedAnalysis {
  const alertText = buildRedFlagResponse(redFlagMatches);
  return {
    summary:
      'Зафиксированы тревожные симптомы — подбор и изменение плана тренировок временно остановлены. Безопаснее всего сначала пройти очный осмотр врача.',
    painTrend:
      'При наличии тревожных симптомов оценка динамики нагрузки приостановлена.',
    recoveryInsight:
      'Сейчас приоритет — покой и своевременная консультация специалиста.',
    warnings: [alertText],
    recommendations: [
      'Остановите выполнение упражнений до осмотра врача.',
      'При острых или усиливающихся симптомах немедленно позвоните 112.',
      'Запишите, когда и после какого движения появились симптомы, чтобы сообщить врачу.',
    ],
    proposedPlan: [],
    hardStop: true,
    strictReliefMode: true,
  };
}

const DIAGNOSIS_TERMS =
  '(?:грыж\\p{L}*|протрузи\\p{L}*|артроз\\p{L}*|артрит\\p{L}*|радикулит\\p{L}*|ишиас\\p{L}*|тендинит\\p{L}*|бурсит\\p{L}*|синовит\\p{L}*|мениск\\p{L}*|импинджмент\\p{L}*|спондилоартроз\\p{L}*|сколиоз\\p{L}*|остеохондроз\\p{L}*|защемлени\\p{L}*|перелом\\p{L}*|разрыв\\p{L}*|невралги\\p{L}*|миозит\\p{L}*)';

const DIAGNOSIS_PATTERNS: RegExp[] = [
  new RegExp(
    `(?<!\\p{L})(?:у\\s+(?:вас|тебя)|вероятнее\\s+всего(?:\\s+у\\s+(?:вас|тебя)|\\s+это)?|скорее\\s+всего(?:\\s+это)?|возможно\\s+это|это\\s+(?:похоже\\s+на|может\\s+быть)|по\\s+симптомам\\s+это|ставлю\\s+диагноз|ваш\\s+диагноз|диагноз\\s*:)\\s*[^.!?\\n]{0,80}${DIAGNOSIS_TERMS}`,
    'iu'
  ),
  /(?<!\p{L})диагноз\s*:/iu,
];

const MEDICATION_PATTERN =
  /(?<!\p{L})(?:ибупрофен\p{L}*|нурофен\p{L}*|диклофенак\p{L}*|вольтарен\p{L}*|найз\p{L}*|нимесулид\p{L}*|нимесил\p{L}*|мелоксикам\p{L}*|мовалис\p{L}*|кетопрофен\p{L}*|кетонал\p{L}*|фастум\p{L}*|кеторол\p{L}*|кеторолак\p{L}*|парацетамол\p{L}*|аспирин\p{L}*|аркокси[ая]\p{L}*|эторикоксиб\p{L}*|целекоксиб\p{L}*|мидокалм\p{L}*|толперизон\p{L}*|сирдалуд\p{L}*|тизанидин\p{L}*|дексаметазон\p{L}*|преднизолон\p{L}*|дипроспан\p{L}*|бетаметазон\p{L}*|лидокаин\p{L}*|новокаин\p{L}*|пенталгин\p{L}*|анальгин\p{L}*|но[- ]?шп\p{L}*|мильгам\p{L}*|трамадол\p{L}*|габапентин\p{L}*|прегабалин\p{L}*|обезболивающ\p{L}*|нпвс|нпвп|миорелаксант\p{L}*|противовоспалительн\p{L}*\s+препарат\p{L}*|ibuprofen|diclofenac|nimesulide|meloxicam|ketoprofen|paracetamol|acetaminophen|naproxen)(?!\p{L})/iu;

// Strictly ONLY mg/ml/tablets/capsules/injections — NOT "раз в день"/"каждые N ч", and NOT "мл" followed by "воды"
const DOSAGE_MG_TAB_PATTERN =
  /\d+(?:[.,]\d+)?\s*(?:мг|mg)(?!\p{L})|(?<!\p{L})(?:таб\.?|таблетк\p{L}*|капс\.?|капсул\p{L}*|укол\p{L}*|инъекци\p{L}*)(?!\p{L})/iu;

const DOSAGE_ML_PATTERN = /\d+(?:[.,]\d+)?\s*(?:мл|ml)(?!\p{L})/giu;
const WATER_AFTER_ML_RE =
  /^\s*(?:чист\p{L}*\s+|т[её]пл\p{L}*\s+|питьев\p{L}*\s+|минеральн\p{L}*\s+|обычн\p{L}*\s+|прохладн\p{L}*\s+|негазированн\p{L}*\s+)?вод\p{L}*/iu;

function hasMedicationMlDosage(text: string): boolean {
  const re = new RegExp(DOSAGE_ML_PATTERN.source, DOSAGE_ML_PATTERN.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 35);
    if (!WATER_AFTER_ML_RE.test(after)) {
      return true;
    }
    if (m[0].length === 0) re.lastIndex += 1;
  }
  return false;
}

export function sanitizeChatReply(reply: string): {
  reply: string;
  filtered: boolean;
} {
  if (!reply || !reply.trim()) {
    return { reply: '', filtered: false };
  }
  const hasDiagnosis = DIAGNOSIS_PATTERNS.some((re) => re.test(reply));
  const hasMedication = MEDICATION_PATTERN.test(reply);
  const hasDosage =
    DOSAGE_MG_TAB_PATTERN.test(reply) || hasMedicationMlDosage(reply);

  if (hasDiagnosis || hasMedication || hasDosage) {
    return {
      reply:
        'Я не могу ставить диагнозы или рекомендовать лекарства и их дозировки — такие вопросы безопасно решать только с врачом на очном приёме. Если хотите, могу подсказать, как временно облегчить нагрузку в плане или какие вопросы подготовить для специалиста.',
      filtered: true,
    };
  }

  return { reply, filtered: false };
}

const FILTERED_FIELD_PLACEHOLDER =
  'Формулировка скрыта фильтром безопасности: диагнозы и препараты обсуждайте только с врачом.';

function sanitizeAnalysisField(text: string, maxLen: number): {
  text: string;
  filtered: boolean;
} {
  const res = sanitizeChatReply(text);
  if (!res.filtered) return { text, filtered: false };
  return {
    text: cleanString(FILTERED_FIELD_PLACEHOLDER, maxLen),
    filtered: true,
  };
}

const LIMITATION_CONFLICT_RULES: {
  id: string;
  label: string;
  restrictionKey?: MovementRestriction;
  limitationPattern: RegExp;
  exercisePattern: RegExp;
  blockedTags: string[];
}[] = [
  {
    id: 'herniation_protrusion',
    label: 'грыжа/протрузия (наклоны вперёд, прогибы, скручивания)',
    restrictionKey: 'HERNIATION_PROTRUSION',
    limitationPattern: /(?<!\p{L})(?:грыж\p{L}*|протрузи\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:скручиван\p{L}*|ротаци\p{L}*|наклон\p{L}*\s+впер[её]д|прогиб\p{L}*|лодочк\p{L}*|гиперэкстензи\p{L}*|станов\p{L}*\s+тяг\p{L}*|кошк\p{L}*\s*[–—-]?\s*коров\p{L}*|раскрыти\p{L}*\s+грудн\p{L}*)(?!\p{L})/iu,
    blockedTags: [
      'flexion',
      'extension',
      'rotation',
      'twist',
      'thoracic_rotation',
      'axial_load',
    ],
  },
  {
    id: 'hypertension',
    label: 'гипертония (натуживание, изометрия, голова ниже таза)',
    restrictionKey: 'HYPERTENSION',
    limitationPattern:
      /(?<!\p{L})(?:гипертони\p{L}*|высок\p{L}*\s+давлени\p{L}*|повышенн\p{L}*\s+давлени\p{L}*|артериальн\p{L}*\s+давлени\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:планк\p{L}*|полуприсед\p{L}*\s+к\s+стене|wall\s*sit|изометри\p{L}*|стойк\p{L}*\s+на\s+руках|голов\p{L}*\s+вниз|штанга)(?!\p{L})/iu,
    blockedTags: ['isometric_hold', 'plank', 'side_plank', 'inversion', 'axial_load'],
  },
  {
    id: 'osteoporosis',
    label: 'остеопороз (сгибание, скручивания, ударная нагрузка)',
    restrictionKey: 'OSTEOPOROSIS',
    limitationPattern:
      /(?<!\p{L})(?:остеопороз\p{L}*|хрупк\p{L}*\s+кост\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:скручиван\p{L}*|ротаци\p{L}*|наклон\p{L}*\s+впер[её]д|прыжк\p{L}*|прыг\p{L}*|бег\p{L}*|б[её]рпи|станов\p{L}*\s+тяг\p{L}*|кошк\p{L}*\s*[–—-]?\s*коров\p{L}*)(?!\p{L})/iu,
    blockedTags: [
      'flexion',
      'rotation',
      'twist',
      'thoracic_rotation',
      'impact',
      'jump',
      'axial_load',
    ],
  },
  {
    id: 'pregnancy',
    label: 'беременность (положения на животе/спине, прыжки, скручивания)',
    restrictionKey: 'PREGNANCY',
    limitationPattern: /(?<!\p{L})беременн\p{L}*(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:л[её]жа\s+на\s+(?:животе|спине)|прыжк\p{L}*|прыг\p{L}*|бег\p{L}*|б[её]рпи|скручиван\p{L}*|планк\p{L}*|м[её]ртв\p{L}*\s+жук|dead\s*bug|ягодичн\p{L}*\s+мостик)(?!\p{L})/iu,
    blockedTags: [
      'supine',
      'prone',
      'impact',
      'jump',
      'rotation',
      'twist',
      'axial_load',
      'plank',
      'side_plank',
    ],
  },
  {
    id: 'twist',
    label: 'скручивания/ротация',
    restrictionKey: 'NO_TWISTS',
    limitationPattern:
      /(?<!\p{L})(?:скручиван\p{L}*|ротаци\p{L}*|поворот\p{L}*\s+корпус\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:скручиван\p{L}*|ротаци\p{L}*|раскрыти\p{L}*\s+грудн\p{L}*)(?!\p{L})/iu,
    blockedTags: ['rotation', 'twist', 'thoracic_rotation'],
  },
  {
    id: 'impact',
    label: 'прыжки и ударная нагрузка',
    restrictionKey: 'NO_IMPACT',
    limitationPattern:
      /(?<!\p{L})(?:прыжк\p{L}*|прыг\p{L}*|бег\p{L}*|ударн\p{L}*\s+нагрузк\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:прыжк\p{L}*|прыг\p{L}*|бег\p{L}*|б[её]рпи|джамп\p{L}*)(?!\p{L})/iu,
    blockedTags: ['impact', 'jump', 'running'],
  },
  {
    id: 'knee_squat',
    label: 'нагрузка на колено / глубокие приседания',
    restrictionKey: 'NO_DEEP_SQUATS',
    limitationPattern:
      /(?<!\p{L})(?:мениск\p{L}*|колен\p{L}*|глубок\p{L}*\s+присед\p{L}*|приседани\p{L}*|выпад\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:присед\p{L}*|полуприсед\p{L}*|выпад\p{L}*|wall\s*sit)(?!\p{L})/iu,
    blockedTags: ['squat', 'deep_knee', 'knee_load'],
  },
  {
    id: 'overhead',
    label: 'подъёмы рук над головой',
    restrictionKey: 'NO_OVERHEAD',
    limitationPattern:
      /(?<!\p{L})(?:над\s+голов\p{L}*|поднимат\p{L}*\s+рук\p{L}*\s+вверх|импинджмент\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:жим\s+над\s+голов\p{L}*|скольжени\p{L}*\s+руками\s+по\s+стене|подъ[её]м\p{L}*\s+рук\p{L}*\s+вверх)(?!\p{L})/iu,
    blockedTags: ['overhead', 'shoulder_elevation'],
  },
  {
    id: 'axial_load',
    label: 'осевая нагрузка и тяжести',
    limitationPattern:
      /(?<!\p{L})(?:осев\p{L}*\s+нагрузк\p{L}*|тяжест\p{L}*|штанга|станов\p{L}*\s+тяг\p{L}*)(?!\p{L})/iu,
    exercisePattern:
      /(?<!\p{L})(?:станов\p{L}*\s+тяг\p{L}*|штанга|приседани\p{L}*\s+со\s+штангой|гир\p{L}*)(?!\p{L})/iu,
    blockedTags: ['axial_load'],
  },
  {
    id: 'plank_shoulder',
    label: 'упор на плечо/планка',
    limitationPattern:
      /(?<!\p{L})(?:упор\s+на\s+(?:плеч\p{L}*|рук\p{L}*|локот\p{L}*)|планк\p{L}*)(?!\p{L})/iu,
    exercisePattern: /(?<!\p{L})планк\p{L}*(?!\p{L})/iu,
    blockedTags: ['plank', 'side_plank'],
  },
];

export function checkContraindications(
  exerciseName: string,
  library: SafetyLibraryEntry[] = [],
  focusArea?: FocusArea,
  limitations?: string,
  movementRestrictions: MovementRestriction[] = []
): string | null {
  const matchedLib = library.find((entry) => {
    return (
      normalizeExerciseName(entry.name) === normalizeExerciseName(exerciseName) ||
      isFuzzyExerciseMatch(entry.name, exerciseName)
    );
  });

  if (
    focusArea &&
    focusArea !== 'GENERAL' &&
    matchedLib?.contraindications?.includes(focusArea)
  ) {
    return `противопоказание для выбранной зоны (${focusArea})`;
  }

  const restrictionSet = new Set(movementRestrictions);
  const tags = new Set(matchedLib?.movementTags ?? []);
  const hasFreeText = Boolean(limitations && limitations.trim());

  for (const rule of LIMITATION_CONFLICT_RULES) {
    const triggeredByCheckbox =
      rule.restrictionKey !== undefined &&
      restrictionSet.has(rule.restrictionKey);
    const triggeredByText =
      hasFreeText && rule.limitationPattern.test(limitations!);
    if (!triggeredByCheckbox && !triggeredByText) continue;

    const tagHit = rule.blockedTags.some((t) => tags.has(t));
    const nameHit = rule.exercisePattern.test(exerciseName);
    if (tagHit || nameHit) {
      return `конфликт с ограничением (${rule.label})`;
    }
  }

  return null;
}

export function validateAnalysisPayload(
  raw: unknown,
  options: { minExercises?: number; allowEmptyPlan?: boolean } = {}
): { ok: true; data: ValidatedAnalysis } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'AI вернул ответ в неожиданном формате.' };
  }
  const obj = raw as Record<string, unknown>;

  const summary = cleanString(obj.summary, 800);
  const painTrend = cleanString(obj.painTrend, 600);
  const recoveryInsight = cleanString(obj.recoveryInsight, 600);

  if (!summary) {
    return { ok: false, reason: 'AI вернул пустое резюме. Повторите попытку.' };
  }

  if (!Array.isArray(obj.proposedPlan)) {
    if (options.allowEmptyPlan) {
      return {
        ok: true,
        data: {
          summary,
          painTrend: painTrend || 'Данных для оценки динамики боли недостаточно.',
          recoveryInsight:
            recoveryInsight || 'Данных по сну, стрессу и скованности пока мало.',
          warnings: cleanStringArray(obj.warnings, 8, 300),
          recommendations: cleanStringArray(obj.recommendations, 8, 300),
          proposedPlan: [],
        },
      };
    }
    return { ok: false, reason: 'AI не сформировал список упражнений.' };
  }

  const minExercises = options.allowEmptyPlan
    ? 0
    : (options.minExercises ?? 4);
  if (obj.proposedPlan.length < minExercises) {
    return {
      ok: false,
      reason:
        minExercises === 1
          ? 'AI не предложил ни одного упражнения. Повторите попытку.'
          : `AI вернул слишком мало упражнений (ожидается от ${minExercises} до 7). Повторите попытку.`,
    };
  }

  const boundedItems = obj.proposedPlan.slice(0, 7);
  const proposedPlan: ValidatedProposedExercise[] = [];
  for (const entry of boundedItems) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: 'Некорректный элемент плана в ответе AI.' };
    }
    const item = entry as Record<string, unknown>;
    const name = cleanString(item.name, 120);
    if (!name) {
      return {
        ok: false,
        reason: 'Одно из упражнений в ответе AI не имеет названия.',
      };
    }

    const phase: 'LFK' | 'TRAINING' =
      item.phase === 'TRAINING' ? 'TRAINING' : 'LFK';

    const rawSets =
      typeof item.sets === 'number' ? item.sets : Number(item.sets);
    if (!Number.isFinite(rawSets)) {
      return { ok: false, reason: 'AI вернул некорректное количество подходов.' };
    }
    const sets = Math.max(1, Math.min(10, Math.round(rawSets)));

    const repsOrDuration = cleanString(item.repsOrDuration, 40);
    if (!repsOrDuration) {
      return {
        ok: false,
        reason: 'AI не указал повторы или длительность для упражнения.',
      };
    }

    let targetWeightKg: number | undefined;
    if (item.targetWeightKg !== undefined && item.targetWeightKg !== null) {
      const rawWeight =
        typeof item.targetWeightKg === 'number'
          ? item.targetWeightKg
          : Number(item.targetWeightKg);
      if (Number.isFinite(rawWeight) && rawWeight > 0) {
        targetWeightKg = Math.min(300, Math.round(rawWeight * 10) / 10);
      }
    }

    const sourceId = cleanString(item.sourceId, 80) || undefined;
    const notes = cleanString(item.notes, 300);
    const changeReason = cleanString(item.changeReason, 240);
    const custom = item.custom === true ? true : undefined;

    proposedPlan.push({
      ...(sourceId ? { sourceId } : {}),
      name,
      phase,
      sets,
      repsOrDuration,
      ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
      notes,
      changeReason,
      ...(custom ? { custom: true } : {}),
    });
  }

  return {
    ok: true,
    data: {
      summary,
      painTrend: painTrend || 'Данных для оценки динамики боли недостаточно.',
      recoveryInsight:
        recoveryInsight || 'Данных по сну, стрессу и скованности пока мало.',
      warnings: cleanStringArray(obj.warnings, 8, 300),
      recommendations: cleanStringArray(obj.recommendations, 8, 300),
      proposedPlan,
    },
  };
}

export function sanitizeCurrentPlan(raw: unknown): ClientPlanItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ClientPlanItem[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = cleanString(obj.id, 80);
    const name = cleanString(obj.name, 120);
    if (!id || !name) continue;
    const phase: 'LFK' | 'TRAINING' =
      obj.phase === 'TRAINING' ? 'TRAINING' : 'LFK';
    const rawSets = Number(obj.sets);
    const sets = Number.isFinite(rawSets)
      ? Math.max(1, Math.min(10, Math.round(rawSets)))
      : 3;
    const repsOrDuration = cleanString(obj.repsOrDuration, 40) || '10 раз';
    const rawWeight = Number(obj.targetWeightKg);
    const targetWeightKg =
      Number.isFinite(rawWeight) && rawWeight > 0
        ? Math.min(300, Math.round(rawWeight * 10) / 10)
        : undefined;
    out.push({ id, name, phase, sets, repsOrDuration, targetWeightKg });
  }
  return out;
}

export function sanitizeExerciseStatuses(raw: unknown): ClientExerciseStatus[] {
  if (!Array.isArray(raw)) return [];
  const out: ClientExerciseStatus[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanString(obj.name, 120);
    const status = obj.status;
    if (
      !name ||
      (status !== 'REDUCE' &&
        status !== 'HOLD' &&
        status !== 'PROGRESS' &&
        status !== 'SKIPPED')
    ) {
      continue;
    }
    const exerciseId = cleanString(obj.exerciseId, 80) || undefined;
    out.push({ exerciseId, name, status });
  }
  return out;
}

export function sanitizeLibraryNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, 100)) {
    const cleaned = cleanString(item, 120);
    if (cleaned) out.push(cleaned);
  }
  return out;
}

export function parseSafetyMetrics(raw: unknown): {
  maxPain: number;
  maxPainDelta: number;
} {
  if (!raw || typeof raw !== 'object') return { maxPain: 0, maxPainDelta: 0 };
  const obj = raw as Record<string, unknown>;
  const rawMax = Number(obj.maxPain);
  const rawDelta = Number(obj.maxPainDelta);
  return {
    maxPain: Number.isFinite(rawMax) ? Math.max(0, Math.min(10, rawMax)) : 0,
    maxPainDelta: Number.isFinite(rawDelta)
      ? Math.max(-10, Math.min(10, rawDelta))
      : 0,
  };
}

export function applyHardSafetyRules(
  analysis: ValidatedAnalysis,
  currentPlan: ClientPlanItem[],
  exerciseStatuses: ClientExerciseStatus[],
  libraryNames: string[],
  safetyMetrics: { maxPain: number; maxPainDelta: number },
  context: SafetyRuleContext = {}
): ValidatedAnalysis {
  const redFlagMatches = context.redFlagMatches ?? [];

  // hardStop: return ONLY explanation + 112/doctor call, empty proposedPlan
  if (redFlagMatches.length > 0) {
    return buildHardStopAnalysis(redFlagMatches);
  }

  const noHistoryLock = context.hasRecentSessions === false;
  const highPainMode =
    safetyMetrics.maxPain >= 7 || safetyMetrics.maxPainDelta >= 3;
  const strictReliefMode = highPainMode || noHistoryLock;

  const reduceIds = new Set<string>();
  const reduceNames = new Set<string>();
  for (const st of exerciseStatuses) {
    if (st.status === 'REDUCE') {
      if (st.exerciseId) reduceIds.add(st.exerciseId);
      reduceNames.add(normalizeExerciseName(st.name));
    }
  }

  const allowedNameSet = new Set<string>([
    ...libraryNames.map((n) => normalizeExerciseName(n)),
    ...currentPlan.map((p) => normalizeExerciseName(p.name)),
  ]);

  // Separate safety warnings from model warnings — NEVER truncate safety warnings!
  const safetyWarnings: string[] = [];
  let modelTextFiltered = false;

  const cleanSummary = sanitizeAnalysisField(analysis.summary, 800);
  const cleanPainTrend = sanitizeAnalysisField(analysis.painTrend, 600);
  const cleanRecoveryInsight = sanitizeAnalysisField(analysis.recoveryInsight, 600);
  if (cleanSummary.filtered || cleanPainTrend.filtered || cleanRecoveryInsight.filtered) {
    modelTextFiltered = true;
  }

  const modelWarnings = analysis.warnings.slice(0, 8).map((w) => {
    const res = sanitizeAnalysisField(w, 300);
    if (res.filtered) modelTextFiltered = true;
    return res.text;
  });

  const cleanRecommendations = analysis.recommendations.slice(0, 8).map((r) => {
    const res = sanitizeAnalysisField(r, 300);
    if (res.filtered) modelTextFiltered = true;
    return res.text;
  });

  let blockedReduceCount = 0;
  let blockedStrictCount = 0;
  let contraindicationCount = 0;
  let customExerciseCount = 0;

  const enforcedPlan = analysis.proposedPlan.map((item) => {
    const matchedPrev = findMatchingPrevious(item, currentPlan);
    const clamped = clampProposedExercise(item, matchedPrev);

    let sets = clamped.sets;
    let repsOrDuration = clamped.repsOrDuration;
    let targetWeightKg = clamped.targetWeightKg;
    let phase: 'LFK' | 'TRAINING' =
      clamped.phase === 'TRAINING' ? 'TRAINING' : 'LFK';
    const notesParts: string[] = [];

    const filteredNotes = sanitizeAnalysisField(clamped.notes, 300);
    const filteredReason = sanitizeAnalysisField(clamped.changeReason ?? '', 240);
    if (filteredNotes.filtered || filteredReason.filtered) {
      modelTextFiltered = true;
    }

    const normClamped = normalizeExerciseName(clamped.name);
    const normPrev = matchedPrev ? normalizeExerciseName(matchedPrev.name) : '';
    const matchesReduceName = Array.from(reduceNames).some(
      (rName) =>
        rName === normClamped ||
        (normPrev && rName === normPrev) ||
        isFuzzyExerciseMatch(rName, clamped.name) ||
        (matchedPrev && isFuzzyExerciseMatch(rName, matchedPrev.name))
    );

    const isReduce = Boolean(
      (matchedPrev && reduceIds.has(matchedPrev.id)) ||
        (item.sourceId && reduceIds.has(item.sourceId)) ||
        matchesReduceName
    );

    if (matchedPrev && (isReduce || strictReliefMode)) {
      let cappedHere = false;
      if (sets > matchedPrev.sets) {
        sets = matchedPrev.sets;
        cappedHere = true;
      }
      const prevWeight = matchedPrev.targetWeightKg ?? 0;
      const nextWeight = targetWeightKg ?? 0;
      if (nextWeight > prevWeight) {
        targetWeightKg = prevWeight > 0 ? prevWeight : undefined;
        cappedHere = true;
      }
      if (matchedPrev.phase === 'LFK' && phase === 'TRAINING') {
        phase = 'LFK';
        cappedHere = true;
      }
      const repsCheck = clampRepsOrDuration(repsOrDuration, {
        previousText: matchedPrev.repsOrDuration,
        strictNoGrowth: true,
      });
      if (repsCheck.adjusted) {
        repsOrDuration = repsCheck.value;
        cappedHere = true;
      }
      if (cappedHere) {
        if (noHistoryLock && !highPainMode) {
          blockedStrictCount += 1;
          notesParts.push('повышение заблокировано (нет истории занятий)');
        } else if (strictReliefMode) {
          blockedStrictCount += 1;
          notesParts.push(
            'повышение заблокировано режимом щадящего восстановления'
          );
        } else {
          blockedReduceCount += 1;
          notesParts.push('повышение заблокировано (статус: снизить нагрузку)');
        }
      }
    } else if (!matchedPrev) {
      let cappedNew = false;
      if (sets > PLAN_LIMITS.MAX_NEW_EXERCISE_SETS) {
        sets = PLAN_LIMITS.MAX_NEW_EXERCISE_SETS;
        cappedNew = true;
      }
      if (phase === 'TRAINING') {
        phase = 'LFK';
        cappedNew = true;
      }
      if (targetWeightKg && targetWeightKg > 0) {
        targetWeightKg = undefined;
        cappedNew = true;
      }
      const repsCheck = clampRepsOrDuration(repsOrDuration, {
        strictNoGrowth: strictReliefMode,
        strictNewMaxReps: PLAN_LIMITS.MAX_STRICT_NEW_REPS,
        strictNewMaxSec: PLAN_LIMITS.MAX_STRICT_NEW_SEC,
      });
      if (repsCheck.adjusted) {
        repsOrDuration = repsCheck.value;
        cappedNew = true;
      }
      if (cappedNew) {
        if (strictReliefMode) {
          blockedStrictCount += 1;
          notesParts.push(
            'новое упражнение ограничено щадящим режимом ЛФК без веса'
          );
        } else {
          notesParts.push('новое упражнение ограничено (≤3 подх., ЛФК, без веса)');
        }
      }
    }

    const isKnownName =
      allowedNameSet.size === 0
        ? !item.custom
        : allowedNameSet.has(normClamped) || Boolean(matchedPrev);
    const custom = !isKnownName || item.custom === true ? true : undefined;

    if (custom) {
      customExerciseCount += 1;
      phase = 'LFK';
      if (sets > PLAN_LIMITS.MAX_NEW_EXERCISE_SETS) {
        sets = PLAN_LIMITS.MAX_NEW_EXERCISE_SETS;
      }
      targetWeightKg = undefined;
      if (!notesParts.some((p) => p.includes('врач'))) {
        notesParts.push('custom-упражнение: проверьте с врачом');
      }
    }

    const conflict = checkContraindications(
      clamped.name,
      context.library,
      context.focusArea,
      context.limitations,
      context.movementRestrictions
    );
    if (conflict) {
      contraindicationCount += 1;
      phase = 'LFK';
      if (sets > 2) sets = 2;
      targetWeightKg = undefined;
      notesParts.push(
        `${conflict} — ограничено до ЛФК, ≤2 подх., без веса; проверьте с врачом`
      );
    }

    const reasonBase = filteredReason.text;
    const extraReason = notesParts.join('; ');
    const combinedReason = cleanString(
      extraReason
        ? reasonBase
          ? `${reasonBase} (${extraReason})`
          : extraReason
        : reasonBase,
      240
    );

    return {
      ...(matchedPrev
        ? { sourceId: matchedPrev.id }
        : item.sourceId
          ? { sourceId: item.sourceId }
          : {}),
      name: clamped.name,
      phase,
      sets,
      repsOrDuration,
      ...(targetWeightKg && targetWeightKg > 0 ? { targetWeightKg } : {}),
      notes: filteredNotes.text,
      changeReason: combinedReason,
      ...(custom ? { custom: true } : {}),
    };
  });

  if (highPainMode) {
    safetyWarnings.push(
      'Высокий уровень боли (≥7/10) или рост боли после занятия на ≥3 пункта: допущено только облегчение плана. Рекомендуется очная консультация врача.'
    );
  }

  if (noHistoryLock) {
    safetyWarnings.push(
      'История занятий не передана — повышение нагрузки временно заблокировано до появления свежих записей.'
    );
  }

  if (contraindicationCount > 0) {
    safetyWarnings.push(
      'Обнаружены упражнения, конфликтующие с выбранной зоной или ограничениями: они ограничены до ЛФК (≤2 подходов, без веса). Обязательно проверьте их с врачом.'
    );
  }

  if (blockedReduceCount > 0) {
    safetyWarnings.push(
      'Серверная проверка заблокировала повышение нагрузки у упражнений со статусом «Снизить нагрузку».'
    );
  }

  if (blockedStrictCount > 0) {
    safetyWarnings.push(
      'Автоматически заблокированы любые повышения подходов, веса, повторов и перевод в фазу «Тренировка».'
    );
  }

  if (customExerciseCount > 0) {
    safetyWarnings.push(
      'В плане есть упражнения вне библиотеки (custom): они ограничены до ЛФК (≤3 подходов, без веса) — проверьте с врачом.'
    );
  }

  if (modelTextFiltered) {
    safetyWarnings.push(
      'Часть формулировок AI скрыта фильтром безопасности (упоминание диагнозов, препаратов или дозировок).'
    );
  }

  return {
    ...analysis,
    summary: cleanSummary.text,
    painTrend: cleanPainTrend.text,
    recoveryInsight: cleanRecoveryInsight.text,
    warnings: [...safetyWarnings, ...modelWarnings],
    recommendations: cleanRecommendations,
    proposedPlan: enforcedPlan,
    hardStop: false,
    strictReliefMode: highPainMode || noHistoryLock,
  };
}
