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
  MAX_STRICT_NEW_REPS: 10,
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

export function parseFirstNumber(text: string): number | null {
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  const num = Number(match[1].replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

export function replaceFirstNumber(text: string, nextValue: number): string {
  const formatted = Number.isInteger(nextValue)
    ? String(nextValue)
    : String(Math.round(nextValue * 10) / 10);
  return text.replace(/\d+(?:[.,]\d+)?/, formatted);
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

  // Cap reps/duration growth for existing exercises: max(+20%, +2)
  if (previous) {
    const prevNum = parseFirstNumber(previous.repsOrDuration);
    const nextNum = parseFirstNumber(reps);
    if (prevNum !== null && nextNum !== null && prevNum > 0) {
      const maxReps = Math.max(
        Math.floor(prevNum * PLAN_LIMITS.MAX_REPS_INCREASE_RATIO),
        prevNum + PLAN_LIMITS.MAX_REPS_INCREASE_ABS
      );
      if (nextNum > maxReps) {
        reps = replaceFirstNumber(reps, maxReps).slice(
          0,
          PLAN_LIMITS.MAX_REPS_LENGTH
        );
        adjustments.push(`Ограничен рост повторов/времени (до ${maxReps})`);
      }
    }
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
