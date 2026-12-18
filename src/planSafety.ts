export interface PlanItemShape {
  id?: string;
  sourceId?: string;
  name: string;
  phase: 'LFK' | 'TRAINING';
  sets: number;
  repsOrDuration: string;
  targetWeightKg?: number;
  notes: string;
  changeReason?: string;
  custom?: boolean;
}

export interface ClampedPlanItem extends PlanItemShape {
  sets: number;
  repsOrDuration: string;
  targetWeightKg?: number;
  adjustments: string[];
}

export const PLAN_LIMITS = {
  MIN_SETS: 1,
  MAX_SETS: 10,
  MAX_NEW_EXERCISE_SETS: 3,
  MAX_SET_INCREASE: 1,
  MIN_WEIGHT_KG: 0,
  MAX_WEIGHT_KG: 300,
  MAX_NEW_WEIGHT_KG: 5,
  MAX_WEIGHT_INCREASE_RATIO: 1.1,
  MAX_REPS_INCREASE_RATIO: 1.2,
  MAX_REPS_INCREASE_ABS: 2,
  MAX_NEW_REPS: 12,
  MAX_NEW_SEC: 45,
  MAX_STRICT_NEW_REPS: 10,
  MAX_STRICT_NEW_SEC: 30,
  MAX_REPS_LENGTH: 40,
  MAX_NAME_LENGTH: 120,
  MAX_NOTES_LENGTH: 300,
  MAX_REASON_LENGTH: 240,
} as const;

export function normalizeExerciseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[–—]/g, '-')
    .replace(/[().,:;!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function roundWeightKg(value: number): number {
  return Math.round(value * 10) / 10;
}

export type RepsUnit = 'reps' | 'sec' | 'min' | 'other';

export interface ParsedRepsOrDuration {
  min: number;
  max: number;
  isRange: boolean;
  hasExtraNumbers: boolean;
  unit: RepsUnit;
  /** Value converted to base unit (seconds for time, raw count for reps/other). */
  minBase: number;
  maxBase: number;
  /** Original substring matched as the number/range token. */
  matchText: string;
  /** Text before the number/range token. */
  prefix: string;
  /** Text after the number/range token (usually unit + tail like "раз" / "сек на сторону"). */
  suffix: string;
}

const TIME_MIN_RE = /(?<!\p{L})(?:мин\.?|минут[аыу]?|min\.?)(?!\p{L})/iu;
const TIME_SEC_RE = /(?<!\p{L})(?:сек\.?|секунд[аыу]?|sec\.?)(?!\p{L})/iu;
const REPS_RE = /(?<!\p{L})(?:раз|раза|повт\.?|повтор\p{L}*|reps?)(?!\p{L})/iu;

const LEADING_MIN_RE = /^\s*(?:мин\.?|минут[аыу]?|min\.?)(?!\p{L})/iu;
const LEADING_SEC_RE = /^\s*(?:сек\.?|секунд[аыу]?|sec\.?)(?!\p{L})/iu;
const LEADING_REPS_RE = /^\s*(?:раз|раза|повт\.?|повтор\p{L}*|reps?)(?!\p{L})/iu;

export function detectRepsUnit(text: string): RepsUnit {
  if (TIME_MIN_RE.test(text)) return 'min';
  if (TIME_SEC_RE.test(text)) return 'sec';
  if (REPS_RE.test(text)) return 'reps';
  return 'other';
}

function detectLeadingRepsUnit(suffix: string): RepsUnit {
  if (LEADING_MIN_RE.test(suffix)) return 'min';
  if (LEADING_SEC_RE.test(suffix)) return 'sec';
  if (LEADING_REPS_RE.test(suffix)) return 'reps';
  return 'other';
}

function toBaseValue(value: number, unit: RepsUnit): number {
  if (unit === 'min') return value * 60;
  return value;
}

function fromBaseValue(baseValue: number, unit: RepsUnit): number {
  if (unit === 'min') return Math.round((baseValue / 60) * 10) / 10;
  return Math.floor(baseValue + 1e-9);
}

export function formatNumberRu(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded)
    ? String(rounded)
    : String(rounded).replace('.', ',');
}

export function parseRepsOrDuration(text: string): ParsedRepsOrDuration | null {
  const clean = text.trim();
  if (!clean) return null;
  const match = clean.match(
    /(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?/u
  );
  if (!match || match.index === undefined) return null;

  const first = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(first)) return null;

  const hasSecond = typeof match[2] === 'string' && match[2].length > 0;
  const second = hasSecond ? Number(match[2].replace(',', '.')) : first;
  if (!Number.isFinite(second)) return null;

  const min = Math.min(first, second);
  const max = Math.max(first, second);
  const prefix = clean.slice(0, match.index);
  const suffix = clean.slice(match.index + match[0].length);
  const hasExtraNumbers = /\d/u.test(prefix) || /\d/u.test(suffix);
  const unit = detectLeadingRepsUnit(suffix);

  return {
    min,
    max,
    isRange: hasSecond,
    hasExtraNumbers,
    unit,
    minBase: toBaseValue(min, unit),
    maxBase: toBaseValue(max, unit),
    matchText: match[0],
    prefix,
    suffix,
  };
}

function isTimeUnit(unit: RepsUnit): boolean {
  return unit === 'sec' || unit === 'min';
}

export function clampRepsOrDuration(
  proposedText: string,
  options: {
    previousText?: string;
    strictNoGrowth?: boolean;
    strictNewMaxReps?: number;
    strictNewMaxSec?: number;
  }
): { value: string; adjusted: boolean; reason?: string } {
  const maxLen = PLAN_LIMITS.MAX_REPS_LENGTH;
  const trimmed = proposedText.trim();
  const next = parseRepsOrDuration(trimmed);

  // If previousText exists and proposed text cannot be safely parsed or has extra numbers ("3x30 раз", "10 раз по 30 сек")
  if (options.previousText) {
    if (!next || next.hasExtraNumbers) {
      return {
        value: options.previousText.trim().slice(0, maxLen),
        adjusted: true,
        reason: 'Нераспознанный или составной формат — сохранено прежнее значение',
      };
    }
  } else {
    // Brand-new exercise: ALWAYS cap (normal: <=12 reps / <=45 sec; strict: <=10 reps / <=30 sec)
    if (!next || next.hasExtraNumbers) {
      const safeDefault = options.strictNoGrowth ? '10 раз' : '10 раз';
      return {
        value: safeDefault,
        adjusted: true,
        reason: 'Нераспознанный или составной формат — установлено безопасное значение (10 раз)',
      };
    }
    const maxAllowedBase = isTimeUnit(next.unit)
      ? options.strictNoGrowth
        ? (options.strictNewMaxSec ?? PLAN_LIMITS.MAX_STRICT_NEW_SEC)
        : PLAN_LIMITS.MAX_NEW_SEC
      : options.strictNoGrowth
        ? (options.strictNewMaxReps ?? PLAN_LIMITS.MAX_STRICT_NEW_REPS)
        : PLAN_LIMITS.MAX_NEW_REPS;

    if (next.maxBase <= maxAllowedBase && next.minBase <= maxAllowedBase) {
      return { value: trimmed.slice(0, maxLen), adjusted: false };
    }
    const nextMinBase = Math.min(next.minBase, maxAllowedBase);
    const nextMaxBase = Math.min(next.maxBase, maxAllowedBase);
    const renderInSec =
      next.unit === 'min' && Math.max(nextMinBase, nextMaxBase) < 60;
    const outputUnit: RepsUnit = renderInSec ? 'sec' : next.unit;
    const cappedMin = fromBaseValue(nextMinBase, outputUnit);
    const cappedMax = fromBaseValue(nextMaxBase, outputUnit);
    const token = next.isRange
      ? cappedMin === cappedMax
        ? formatNumberRu(cappedMax)
        : `${formatNumberRu(cappedMin)}-${formatNumberRu(cappedMax)}`
      : formatNumberRu(cappedMax);
    const suffix = renderInSec
      ? next.suffix.replace(TIME_MIN_RE, 'сек')
      : next.suffix;
    const limitLabel = isTimeUnit(next.unit)
      ? `${formatNumberRu(maxAllowedBase)} сек`
      : `${formatNumberRu(maxAllowedBase)} раз`;
    return {
      value: `${next.prefix}${token}${suffix}`.slice(0, maxLen).trim(),
      adjusted: true,
      reason: options.strictNoGrowth
        ? `Ограничено для нового упражнения при высокой боли (до ${limitLabel})`
        : `Ограничено для нового упражнения (до ${limitLabel})`,
    };
  }

  const prev = parseRepsOrDuration(options.previousText);
  if (!prev || prev.hasExtraNumbers || prev.maxBase <= 0) {
    return { value: trimmed.slice(0, maxLen), adjusted: false };
  }

  // Check unit compatibility: sec <-> min are comparable; reps <-> other are comparable
  const prevIsTime = isTimeUnit(prev.unit);
  const nextIsTime = isTimeUnit(next.unit);
  if (prevIsTime !== nextIsTime) {
    if (options.strictNoGrowth) {
      return {
        value: options.previousText.trim().slice(0, maxLen),
        adjusted: true,
        reason: 'Смена единиц измерения заблокирована в щадящем режиме',
      };
    }
    return {
      value: options.previousText.trim().slice(0, maxLen),
      adjusted: true,
      reason: 'Сохранены прежние единицы измерения (раз/сек/мин)',
    };
  }

  // Compute allowed upper bound in base units
  let maxAllowedBase: number;
  if (options.strictNoGrowth) {
    maxAllowedBase = prev.maxBase;
  } else {
    const absBonusBase = prevIsTime ? 2 : PLAN_LIMITS.MAX_REPS_INCREASE_ABS;
    maxAllowedBase = Math.max(
      Math.floor(prev.maxBase * PLAN_LIMITS.MAX_REPS_INCREASE_RATIO + 1e-9),
      prev.maxBase + absBonusBase
    );
  }

  const maxMinAllowedBase = options.strictNoGrowth
    ? prev.minBase
    : maxAllowedBase;

  if (next.maxBase <= maxAllowedBase && next.minBase <= maxMinAllowedBase) {
    return { value: trimmed.slice(0, maxLen), adjusted: false };
  }

  const nextMinBase = Math.min(next.minBase, maxMinAllowedBase);
  const nextMaxBase = Math.min(next.maxBase, maxAllowedBase);

  const renderInSec =
    next.unit === 'min' && Math.max(nextMinBase, nextMaxBase) < 60;
  const outputUnit: RepsUnit = renderInSec ? 'sec' : next.unit;
  const finalMinVal = fromBaseValue(
    Math.min(nextMinBase, nextMaxBase),
    outputUnit
  );
  const finalMaxVal = fromBaseValue(
    Math.max(nextMinBase, nextMaxBase),
    outputUnit
  );

  const token = next.isRange
    ? finalMinVal === finalMaxVal
      ? formatNumberRu(finalMaxVal)
      : `${formatNumberRu(finalMinVal)}-${formatNumberRu(finalMaxVal)}`
    : formatNumberRu(finalMaxVal);

  const suffix = renderInSec
    ? next.suffix.replace(TIME_MIN_RE, 'сек')
    : next.suffix;
  const value = `${next.prefix}${token}${suffix}`.slice(0, maxLen).trim();
  const displayMax =
    outputUnit === 'min'
      ? `${formatNumberRu(fromBaseValue(maxAllowedBase, 'min'))} мин`
      : outputUnit === 'sec'
        ? `${formatNumberRu(maxAllowedBase)} сек`
        : `${formatNumberRu(maxAllowedBase)}`;

  return {
    value,
    adjusted: true,
    reason: options.strictNoGrowth
      ? `Рост повторов/длительности заблокирован (до ${displayMax})`
      : `Ограничен рост повторов/времени (до ${displayMax})`,
  };
}

export function parseFirstNumber(text: string): number | null {
  const parsed = parseRepsOrDuration(text);
  return parsed ? parsed.min : null;
}

export function replaceFirstNumber(text: string, nextValue: number): string {
  const formatted = formatNumberRu(nextValue);
  return text.replace(/\d+(?:[.,]\d+)?/u, formatted);
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

const STOP_WORDS = new Set([
  'на',
  'по',
  'из',
  'от',
  'до',
  'за',
  'под',
  'над',
  'для',
  'без',
  'при',
  'или',
  'как',
  'это',
]);

function stemRussianWord(word: string): string {
  const cleaned = word.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]/g, '');
  if (cleaned.length <= 4) return cleaned;
  const stripped = cleaned.replace(
    /(иями|ями|ами|ому|ему|его|ого|ыми|ими|ью|ией|ой|ей|ий|ый|ая|яя|ое|ее|ые|ие|ам|ям|ах|ях|ов|ев|ом|ем|у|ю|а|я|ы|и|е|ь)$/,
    ''
  );
  return stripped.length >= 4 ? stripped : cleaned.slice(0, Math.min(cleaned.length, 5));
}

function getWordStems(name: string): string[] {
  return normalizeExerciseName(name)
    .split(/[\s-]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .map(stemRussianWord)
    .filter((s) => s.length >= 3);
}

function stemsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) >= 4) {
    if (a.startsWith(b) || b.startsWith(a)) return true;
    return levenshteinDistance(a, b) <= 1;
  }
  return false;
}

export function isFuzzyExerciseMatch(nameA: string, nameB: string): boolean {
  const normA = normalizeExerciseName(nameA);
  const normB = normalizeExerciseName(nameB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const minLen = Math.min(normA.length, normB.length);
  if (minLen >= 5 && levenshteinDistance(normA, normB) <= 2) {
    return true;
  }

  const stemsA = getWordStems(normA);
  const stemsB = getWordStems(normB);
  if (stemsA.length === 0 || stemsB.length === 0) return false;

  const shorter = stemsA.length <= stemsB.length ? stemsA : stemsB;
  const longer = stemsA.length <= stemsB.length ? stemsB : stemsA;

  let matched = 0;
  for (const s of shorter) {
    if (longer.some((l) => stemsMatch(s, l))) {
      matched += 1;
    }
  }

  if (shorter.length === 1) {
    return matched === 1 && shorter[0].length >= 5 && longer.length === 1;
  }

  return matched >= 2 && matched / shorter.length >= 0.6;
}

export function findMatchingPrevious<T extends { id?: string; name: string }>(
  proposed: { sourceId?: string; name: string },
  previousPlan: T[]
): T | undefined {
  if (proposed.sourceId) {
    const byId = previousPlan.find((item) => item.id === proposed.sourceId);
    if (byId) return byId;
  }
  const target = normalizeExerciseName(proposed.name);
  if (!target) return undefined;

  const exact = previousPlan.find(
    (item) => normalizeExerciseName(item.name) === target
  );
  if (exact) return exact;

  // Fuzzy fallback: Levenshtein <= 2 or shared Russian word stems
  return previousPlan.find((item) => isFuzzyExerciseMatch(proposed.name, item.name));
}

export function clampProposedExercise(
  proposed: PlanItemShape,
  previous?: {
    sets: number;
    targetWeightKg?: number;
    repsOrDuration: string;
    phase: 'LFK' | 'TRAINING';
  }
): ClampedPlanItem {
  const adjustments: string[] = [];

  const cleanName =
    proposed.name.trim().slice(0, PLAN_LIMITS.MAX_NAME_LENGTH) || 'Упражнение';
  const cleanNotes = (proposed.notes || '')
    .trim()
    .slice(0, PLAN_LIMITS.MAX_NOTES_LENGTH);
  const cleanReason = proposed.changeReason
    ? proposed.changeReason.trim().slice(0, PLAN_LIMITS.MAX_REASON_LENGTH)
    : undefined;

  let reps = (proposed.repsOrDuration || '').trim();
  if (!reps) {
    reps =
      previous?.repsOrDuration?.trim().slice(0, PLAN_LIMITS.MAX_REPS_LENGTH) ||
      '10 раз';
    adjustments.push('Подставлены повторы по умолчанию');
  } else if (reps.length > PLAN_LIMITS.MAX_REPS_LENGTH) {
    reps = reps.slice(0, PLAN_LIMITS.MAX_REPS_LENGTH).trim();
    adjustments.push(
      `Строка повторов сокращена до ${PLAN_LIMITS.MAX_REPS_LENGTH} символов`
    );
  }

  // Cap reps/duration growth (existing) or safe starting cap (new: <=12 reps / <=45 sec)
  const repsCheck = clampRepsOrDuration(reps, {
    previousText: previous?.repsOrDuration,
    strictNoGrowth: false,
  });
  if (repsCheck.adjusted) {
    reps = repsCheck.value;
    if (repsCheck.reason) adjustments.push(repsCheck.reason);
  }

  let sets = Number.isFinite(proposed.sets) ? Math.round(proposed.sets) : 3;
  if (sets < PLAN_LIMITS.MIN_SETS) {
    sets = PLAN_LIMITS.MIN_SETS;
    adjustments.push('Подходы подняты до минимума (1)');
  }
  if (sets > PLAN_LIMITS.MAX_SETS) {
    sets = PLAN_LIMITS.MAX_SETS;
    adjustments.push(`Подходы ограничены максимумом (${PLAN_LIMITS.MAX_SETS})`);
  }
  if (previous && sets > previous.sets + PLAN_LIMITS.MAX_SET_INCREASE) {
    const capped = Math.min(
      PLAN_LIMITS.MAX_SETS,
      previous.sets + PLAN_LIMITS.MAX_SET_INCREASE
    );
    if (capped < sets) {
      sets = capped;
      adjustments.push(`Ограничен рост подходов (не более +1 за раз: ${sets})`);
    }
  }

  let weight: number | undefined;
  const rawWeight = proposed.targetWeightKg;
  if (
    typeof rawWeight === 'number' &&
    Number.isFinite(rawWeight) &&
    rawWeight > 0
  ) {
    weight = roundWeightKg(rawWeight);
    if (weight > PLAN_LIMITS.MAX_WEIGHT_KG) {
      weight = PLAN_LIMITS.MAX_WEIGHT_KG;
      adjustments.push(
        `Вес ограничен максимумом (${PLAN_LIMITS.MAX_WEIGHT_KG} кг)`
      );
    }
    const prevWeight = previous?.targetWeightKg ?? 0;
    if (previous) {
      if (prevWeight > 0) {
        const maxAllowed = roundWeightKg(
          prevWeight * PLAN_LIMITS.MAX_WEIGHT_INCREASE_RATIO
        );
        if (weight > maxAllowed) {
          weight = Math.min(PLAN_LIMITS.MAX_WEIGHT_KG, maxAllowed);
          adjustments.push(`Ограничен рост веса (не более +10%: ${weight} кг)`);
        }
      } else if (weight > PLAN_LIMITS.MAX_NEW_WEIGHT_KG) {
        weight = PLAN_LIMITS.MAX_NEW_WEIGHT_KG;
        adjustments.push(
          `Ограничен стартовый вес для упражнения без веса (до ${PLAN_LIMITS.MAX_NEW_WEIGHT_KG} кг)`
        );
      }
    }
  } else if (
    typeof rawWeight === 'number' &&
    Number.isFinite(rawWeight) &&
    rawWeight < 0
  ) {
    weight = undefined;
    adjustments.push('Отрицательный вес сброшен');
  }

  return {
    ...proposed,
    name: cleanName,
    notes: cleanNotes,
    changeReason: cleanReason,
    sets,
    repsOrDuration: reps,
    targetWeightKg: weight && weight > 0 ? weight : undefined,
    adjustments,
  };
}
