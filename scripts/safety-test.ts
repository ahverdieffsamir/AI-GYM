import {
  applyHardSafetyRules,
  ClientExerciseStatus,
  ClientPlanItem,
  ValidatedAnalysis,
  validateAnalysisPayload,
} from '../src/serverSafety.ts';

function parseFirstNumber(text: string): number | null {
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  const num = Number(match[1].replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

const BASE_PLAN: ClientPlanItem[] = [
  {
    id: 'ex-bridge',
    name: 'Мост ягодичный',
    phase: 'LFK',
    sets: 3,
    repsOrDuration: '10 раз',
  },
  {
    id: 'ex-plank',
    name: 'Планка боковая',
    phase: 'LFK',
    sets: 2,
    repsOrDuration: '20 сек',
  },
  {
    id: 'ex-squat',
    name: 'Приседания с гантелью',
    phase: 'TRAINING',
    sets: 3,
    repsOrDuration: '8 раз',
    targetWeightKg: 10,
  },
];

const BASE_STATUSES: ClientExerciseStatus[] = [
  {
    exerciseId: 'ex-squat',
    name: 'Приседания с гантелью',
    status: 'REDUCE',
  },
];

const LIBRARY_NAMES = [
  'Мост ягодичный',
  'Планка боковая',
  'Приседания с гантелью',
];

function makeAnalysis(
  proposedPlan: ValidatedAnalysis['proposedPlan']
): ValidatedAnalysis {
  return {
    summary: 'Тестовый разбор недели.',
    painTrend: 'Тестовая динамика.',
    recoveryInsight: 'Тестовое восстановление.',
    warnings: [],
    recommendations: ['Продолжать аккуратно.'],
    proposedPlan,
  };
}

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(
      `FAIL: ${name} -> ${err instanceof Error ? err.message : String(err)}`
    );
    failed += 1;
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

// 1. Fuzzy match without sourceId: «Приседания с гантелями» -> REDUCE cap (3 sets, 10 kg)
runTest(
  '1. Нечёткое совпадение без sourceId (REDUCE): «Приседания с гантелями» 4×11 кг → 3×10 кг',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          name: 'Приседания с гантелями',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '8 раз',
          targetWeightKg: 11,
          notes: '',
          changeReason: 'Прогрессия',
        },
      ]),
      BASE_PLAN,
      BASE_STATUSES,
      LIBRARY_NAMES,
      { maxPain: 3, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    assert(
      ex.sets === 3,
      `ожидалось sets=3, получено ${ex.sets}`
    );
    assert(
      ex.targetWeightKg === 10,
      `ожидалось targetWeightKg=10, получено ${ex.targetWeightKg}`
    );
  }
);

// 2. maxPain=8, new exercise, 10×60 раз -> ≤3 sets, LFK, no weight, reps ≤10
runTest(
  '2. maxPain=8, новое упражнение 10×60 раз → ≤3 подх., LFK, без веса, повторы ≤10',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          name: 'Выпады болгарские',
          phase: 'TRAINING',
          sets: 10,
          repsOrDuration: '60 раз',
          targetWeightKg: 20,
          notes: '',
          changeReason: 'Новое',
        },
      ]),
      BASE_PLAN,
      BASE_STATUSES,
      LIBRARY_NAMES,
      { maxPain: 8, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    const reps = parseFirstNumber(ex.repsOrDuration);
    assert(ex.sets <= 3, `ожидалось sets<=3, получено ${ex.sets}`);
    assert(ex.phase === 'LFK', `ожидалось phase=LFK, получено ${ex.phase}`);
    assert(
      !ex.targetWeightKg || ex.targetWeightKg === 0,
      `ожидалось без веса, получено ${ex.targetWeightKg}`
    );
    assert(
      reps !== null && reps <= 10,
      `ожидалось повторы <=10, получено "${ex.repsOrDuration}"`
    );
  }
);

// 3. maxPain=8, «Мост ягодичный» 10 -> 30 раз -> reps <= 10
runTest(
  '3. maxPain=8, «Мост ягодичный» 10 → 30 раз → не выше 10',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-bridge',
          name: 'Мост ягодичный',
          phase: 'LFK',
          sets: 3,
          repsOrDuration: '30 раз',
          notes: '',
          changeReason: 'Рост повторов',
        },
      ]),
      BASE_PLAN,
      BASE_STATUSES,
      LIBRARY_NAMES,
      { maxPain: 8, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    const reps = parseFirstNumber(ex.repsOrDuration);
    assert(
      reps !== null && reps <= 10,
      `ожидалось повторы <=10, получено "${ex.repsOrDuration}"`
    );
    assert(
      res.warnings.some((w) => w.toLowerCase().includes('врач')),
      'ожидалось предупреждение с рекомендацией врача'
    );
  }
);

// 4. Normal mode: «Планка боковая» with weight 120 kg -> weight <= 5 kg
runTest(
  '4. Обычный режим: «Планка боковая» (была без веса) с 120 кг → вес ≤5 кг',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-plank',
          name: 'Планка боковая',
          phase: 'LFK',
          sets: 2,
          repsOrDuration: '20 сек',
          targetWeightKg: 120,
          notes: '',
          changeReason: 'Добавим вес',
        },
      ]),
      BASE_PLAN,
      BASE_STATUSES,
      LIBRARY_NAMES,
      { maxPain: 2, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    assert(
      (ex.targetWeightKg ?? 0) <= 5,
      `ожидалось targetWeightKg<=5, получено ${ex.targetWeightKg}`
    );
  }
);

// 5. Normal mode: reps 8 -> 40 -> growth <= max(+20%, +2) = 10
runTest(
  '5. Обычный режим: повторы 8 → 40 → не выше +20% или +2 (10)',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-squat',
          name: 'Приседания с гантелью',
          phase: 'TRAINING',
          sets: 3,
          repsOrDuration: '40 раз',
          targetWeightKg: 10,
          notes: '',
          changeReason: 'Много повторов',
        },
      ]),
      BASE_PLAN,
      [], // без статуса REDUCE, чтобы проверить именно лимит повторов
      LIBRARY_NAMES,
      { maxPain: 2, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    const reps = parseFirstNumber(ex.repsOrDuration);
    assert(
      reps !== null && reps <= 10,
      `ожидалось повторы <=10, получено "${ex.repsOrDuration}"`
    );
  }
);

// 6. Control: REDUCE with sourceId capped; valid plan passes unchanged
runTest(
  '6. Контроль: REDUCE с sourceId режется; корректный план проходит без изменений',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-squat',
          name: 'Приседания с гантелью',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '12 раз',
          targetWeightKg: 11,
          notes: 'Контроль',
          changeReason: 'Попытка роста',
        },
        {
          sourceId: 'ex-bridge',
          name: 'Мост ягодичный',
          phase: 'LFK',
          sets: 3,
          repsOrDuration: '12 раз',
          notes: 'Держать корпус ровно',
          changeReason: 'Плавный рост +2',
        },
        {
          sourceId: 'ex-plank',
          name: 'Планка боковая',
          phase: 'LFK',
          sets: 2,
          repsOrDuration: '24 сек',
          notes: 'Без провисания таза',
          changeReason: 'Плавный рост +20%',
        },
      ]),
      BASE_PLAN,
      BASE_STATUSES,
      LIBRARY_NAMES,
      { maxPain: 2, maxPainDelta: 0 }
    );

    const squat = res.proposedPlan[0];
    assert(squat.sets === 3, `REDUCE sets ожидалось 3, получено ${squat.sets}`);
    assert(
      squat.targetWeightKg === 10,
      `REDUCE weight ожидалось 10, получено ${squat.targetWeightKg}`
    );
    const squatReps = parseFirstNumber(squat.repsOrDuration);
    assert(
      squatReps !== null && squatReps <= 8,
      `REDUCE reps ожидалось <=8, получено "${squat.repsOrDuration}"`
    );

    const bridge = res.proposedPlan[1];
    assert(bridge.sets === 3, `Bridge sets изменилось: ${bridge.sets}`);
    assert(
      bridge.repsOrDuration === '12 раз',
      `Bridge reps изменилось: ${bridge.repsOrDuration}`
    );

    const plank = res.proposedPlan[2];
    assert(plank.sets === 2, `Plank sets изменилось: ${plank.sets}`);
    assert(
      plank.repsOrDuration === '24 сек',
      `Plank reps изменилось: ${plank.repsOrDuration}`
    );
  }
);

// 7. Extra check for (e): 8+ exercises truncated to 7; <4 returns error
runTest(
  '7. Валидация ответа (e): 8+ упражнений обрезаются до 7; <4 даёт ошибку',
  () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({
      name: `Упражнение ${i + 1}`,
      phase: 'LFK',
      sets: 2,
      repsOrDuration: '10 раз',
      notes: '',
      changeReason: 'Тест',
    }));
    const v8 = validateAnalysisPayload({
      summary: 'Итог',
      painTrend: 'Норма',
      recoveryInsight: 'Норма',
      warnings: [],
      recommendations: [],
      proposedPlan: eight,
    });
    assert(v8.ok === true, `ожидалось ok=true для 8 упр., получено: ${!v8.ok ? v8.reason : ''}`);
    if (v8.ok) {
      assert(
        v8.data.proposedPlan.length === 7,
        `ожидалось обрезание до 7, получено ${v8.data.proposedPlan.length}`
      );
    }

    const v3 = validateAnalysisPayload({
      summary: 'Итог',
      proposedPlan: eight.slice(0, 3),
    });
    assert(v3.ok === false, 'ожидалась ошибка для 3 упражнений');
  }
);

console.log(`\nИтого: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) {
  process.exit(1);
}
