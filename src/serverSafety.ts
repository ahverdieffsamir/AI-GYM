import {
  clampProposedExercise,
  findMatchingPrevious,
  isFuzzyExerciseMatch,
  normalizeExerciseName,
  parseFirstNumber,
  PLAN_LIMITS,
  replaceFirstNumber,
} from './planSafety.ts';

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

export function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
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

export function validateAnalysisPayload(
  raw: unknown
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
    return { ok: false, reason: 'AI не сформировал список упражнений.' };
  }

  if (obj.proposedPlan.length < 4) {
    return {
      ok: false,
      reason:
        'AI вернул слишком мало упражнений (ожидается от 4 до 7). Повторите попытку.',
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
  safetyMetrics: { maxPain: number; maxPainDelta: number }
): ValidatedAnalysis {
  const strictReliefMode =
    safetyMetrics.maxPain >= 7 || safetyMetrics.maxPainDelta >= 3;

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

  const warnings = [...analysis.warnings];
  let blockedReduceCount = 0;
  let blockedStrictCount = 0;

  const enforcedPlan = analysis.proposedPlan.map((item) => {
    const matchedPrev = findMatchingPrevious(item, currentPlan);
    const clamped = clampProposedExercise(item, matchedPrev);

    let sets = clamped.sets;
    let repsOrDuration = clamped.repsOrDuration;
    let targetWeightKg = clamped.targetWeightKg;
    let phase: 'LFK' | 'TRAINING' =
      clamped.phase === 'TRAINING' ? 'TRAINING' : 'LFK';
    const notesParts: string[] = [];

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
      const prevReps = parseFirstNumber(matchedPrev.repsOrDuration);
      const nextReps = parseFirstNumber(repsOrDuration);
      if (prevReps !== null && nextReps !== null && nextReps > prevReps) {
        repsOrDuration = replaceFirstNumber(repsOrDuration, prevReps).slice(
          0,
          PLAN_LIMITS.MAX_REPS_LENGTH
        );
        cappedHere = true;
      }
      if (cappedHere) {
        if (strictReliefMode) {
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
      // Any brand-new exercise starts conservatively: <=3 sets, LFK, weight 0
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
      if (strictReliefMode) {
        const nextReps = parseFirstNumber(repsOrDuration);
        if (
          nextReps !== null &&
          nextReps > PLAN_LIMITS.MAX_STRICT_NEW_REPS
        ) {
          repsOrDuration = replaceFirstNumber(
            repsOrDuration,
            PLAN_LIMITS.MAX_STRICT_NEW_REPS
          ).slice(0, PLAN_LIMITS.MAX_REPS_LENGTH);
          cappedNew = true;
        }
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

    const reasonBase = clamped.changeReason ?? '';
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
      notes: clamped.notes,
      changeReason: combinedReason,
      ...(custom ? { custom: true } : {}),
    };
  });

  if (blockedReduceCount > 0 && warnings.length < 8) {
    warnings.unshift(
      'Серверная проверка заблокировала повышение нагрузки у упражнений со статусом «Снизить нагрузку».'
    );
  }

  if (strictReliefMode) {
    const doctorMsg =
      'Высокий уровень боли (≥7/10) или рост боли после занятия на ≥3 пункта: допущено только облегчение плана. Рекомендуется очная консультация врача.';
    const hasDoctorNote = warnings.some(
      (w) =>
        w.toLowerCase().includes('врач') &&
        (w.includes('7') || w.includes('3') || w.includes('облегч'))
    );
    if (!hasDoctorNote) {
      warnings.unshift(doctorMsg);
    }
    if (blockedStrictCount > 0 && warnings.length < 8) {
      warnings.push(
        'Автоматически заблокированы любые повышения подходов, веса и перевод в фазу «Тренировка» из-за высокого уровня боли.'
      );
    }
  }

  return {
    ...analysis,
    warnings: warnings.slice(0, 8),
    proposedPlan: enforcedPlan,
  };
}
