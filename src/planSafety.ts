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
  MAX_SET_INCREASE: 1,
  MIN_WEIGHT_KG: 0,
  MAX_WEIGHT_KG: 300,
  MAX_WEIGHT_INCREASE_RATIO: 1.1,
  MAX_REPS_LENGTH: 40,
  MAX_NAME_LENGTH: 120,
  MAX_NOTES_LENGTH: 300,
  MAX_REASON_LENGTH: 240,
} as const;

export function normalizeExerciseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function roundWeightKg(value: number): number {
  return Math.round(value * 10) / 10;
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
  return previousPlan.find((item) => normalizeExerciseName(item.name) === target);
}

export function clampProposedExercise(
  proposed: PlanItemShape,
  previous?: { sets: number; targetWeightKg?: number; repsOrDuration: string; phase: 'LFK' | 'TRAINING' }
): ClampedPlanItem {
  const adjustments: string[] = [];

  const cleanName = proposed.name.trim().slice(0, PLAN_LIMITS.MAX_NAME_LENGTH) || 'Упражнение';
  const cleanNotes = (proposed.notes || '').trim().slice(0, PLAN_LIMITS.MAX_NOTES_LENGTH);
  const cleanReason = proposed.changeReason
    ? proposed.changeReason.trim().slice(0, PLAN_LIMITS.MAX_REASON_LENGTH)
    : undefined;

  let reps = (proposed.repsOrDuration || '').trim();
  if (!reps) {
    reps = previous?.repsOrDuration?.trim().slice(0, PLAN_LIMITS.MAX_REPS_LENGTH) || '10 раз';
    adjustments.push('Подставлены повторы по умолчанию');
  } else if (reps.length > PLAN_LIMITS.MAX_REPS_LENGTH) {
    reps = reps.slice(0, PLAN_LIMITS.MAX_REPS_LENGTH).trim();
    adjustments.push(`Строка повторов сокращена до ${PLAN_LIMITS.MAX_REPS_LENGTH} символов`);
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
    const capped = Math.min(PLAN_LIMITS.MAX_SETS, previous.sets + PLAN_LIMITS.MAX_SET_INCREASE);
    if (capped < sets) {
      sets = capped;
      adjustments.push(`Ограничен рост подходов (не более +1 за раз: ${sets})`);
    }
  }

  let weight: number | undefined;
  const rawWeight = proposed.targetWeightKg;
  if (typeof rawWeight === 'number' && Number.isFinite(rawWeight) && rawWeight > 0) {
    weight = roundWeightKg(rawWeight);
    if (weight > PLAN_LIMITS.MAX_WEIGHT_KG) {
      weight = PLAN_LIMITS.MAX_WEIGHT_KG;
      adjustments.push(`Вес ограничен максимумом (${PLAN_LIMITS.MAX_WEIGHT_KG} кг)`);
    }
    const prevWeight = previous?.targetWeightKg ?? 0;
    if (prevWeight > 0) {
      const maxAllowed = roundWeightKg(prevWeight * PLAN_LIMITS.MAX_WEIGHT_INCREASE_RATIO);
      if (weight > maxAllowed) {
        weight = Math.min(PLAN_LIMITS.MAX_WEIGHT_KG, maxAllowed);
        adjustments.push(`Ограничен рост веса (не более +10%: ${weight} кг)`);
      }
    }
  } else if (typeof rawWeight === 'number' && Number.isFinite(rawWeight) && rawWeight < 0) {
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
