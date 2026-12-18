import { EXERCISE_LIBRARY } from '../src/exerciseLibrary.ts';
import {
  clampRepsOrDuration,
  formatNumberRu,
  parseFirstNumber,
  parseRepsOrDuration,
} from '../src/planSafety.ts';
import {
  applyHardSafetyRules,
  buildHardStopAnalysis,
  buildRedFlagResponse,
  checkContraindications,
  ClientExerciseStatus,
  ClientPlanItem,
  computeServerReduceStatuses,
  computeServerSafetyMetrics,
  detectRedFlagsInRecentSessions,
  detectUserRedFlags,
  RecentSessionRecord,
  sanitizeChatReply,
  sanitizeMovementRestrictions,
  sanitizeRecentSessions,
  selectRecentSafetyWindow,
  selectRedFlagSessionWindow,
  ValidatedAnalysis,
  validateAnalysisPayload,
} from '../src/serverSafety.ts';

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

// 8. Ranges and units in clampRepsOrDuration
runTest(
  '8. Диапазоны: «8-12» → «8-40» ограничиваются обе границы; «30-45 сек» и «1-2 мин»',
  () => {
    const r1 = clampRepsOrDuration('8-40 раз', {
      previousText: '8-12 раз',
      strictNoGrowth: false,
    });
    assert(r1.adjusted === true, 'ожидалась корректировка верхней границы 40');
    assert(
      r1.value === '8-14 раз',
      `ожидалось «8-14 раз», получено «${r1.value}»`
    );

    const r2 = clampRepsOrDuration('20-40 раз', {
      previousText: '8-12 раз',
      strictNoGrowth: true,
    });
    assert(r2.adjusted === true, 'ожидалась корректировка обеих границ');
    assert(
      r2.value === '8-12 раз',
      `ожидалось «8-12 раз», получено «${r2.value}»`
    );

    const r3 = clampRepsOrDuration('30-90 сек', {
      previousText: '30-45 сек',
      strictNoGrowth: false,
    });
    assert(
      r3.value === '30-54 сек',
      `ожидалось «30-54 сек», получено «${r3.value}»`
    );

    const r4 = clampRepsOrDuration('1,5-3 мин', {
      previousText: '1-2 мин',
      strictNoGrowth: true,
    });
    assert(
      r4.value === '1-2 мин',
      `ожидалось «1-2 мин», получено «${r4.value}»`
    );
  }
);

runTest(
  '9. Единицы измерения: «30 сек» → «1 мин» (рост ×2) и несовместимые «10 раз» → «30 сек»',
  () => {
    const secToMinStrict = clampRepsOrDuration('1 мин', {
      previousText: '30 сек',
      strictNoGrowth: true,
    });
    assert(secToMinStrict.adjusted === true, '1 мин > 30 сек должно блокироваться');
    assert(
      secToMinStrict.value === '30 сек',
      `ожидалось «30 сек», получено «${secToMinStrict.value}»`
    );

    const secToMinNormal = clampRepsOrDuration('1 мин', {
      previousText: '30 сек',
      strictNoGrowth: false,
    });
    assert(secToMinNormal.adjusted === true, 'рост 30→60 сек должен ограничиваться +20% (36 сек)');
    assert(
      secToMinNormal.value === '36 сек',
      `ожидалось «36 сек», получено «${secToMinNormal.value}»`
    );

    const unitMismatch = clampRepsOrDuration('30 сек', {
      previousText: '10 раз',
      strictNoGrowth: false,
    });
    assert(unitMismatch.adjusted === true, 'смена единиц раз↔сек должна откатываться');
    assert(
      unitMismatch.value === '10 раз',
      `ожидалось «10 раз», получено «${unitMismatch.value}»`
    );
  }
);

// 10. Server safety window (last 5 sessions OR last 14 days)
runTest(
  '10. Окно метрик безопасности: последние 5 сессий ИЛИ 14 дней (старые >14 дн. исключаются)',
  () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const makeSession = (
      dateIso: string,
      painAfter: number,
      painBefore = 1,
      exercisePain = 1
    ): RecentSessionRecord => ({
      dateIso,
      timeIso: '10:00',
      generalPainBefore: painBefore,
      generalPainAfter: painAfter,
      results: [
        {
          exerciseId: 'ex-squat',
          exerciseName: 'Приседания с гантелью',
          painLevel: exercisePain,
          skipped: false,
        },
      ],
    });

    const sessions: RecentSessionRecord[] = [
      // Очень старая сессия (40 дней назад) — вне окна, т.к. есть 6 более новых
      makeSession('2026-11-08', 9, 1, 9),
      // 10 дней назад (внутри 14 дней) — ДОЛЖНА попасть, даже если пользователь выбрал отчёт за 7 дней
      makeSession('2026-12-08', 8, 2, 8),
      makeSession('2026-12-12', 2, 1, 2),
      makeSession('2026-12-13', 2, 1, 2),
      makeSession('2026-12-14', 2, 1, 2),
      makeSession('2026-12-15', 2, 1, 2),
      makeSession('2026-12-16', 2, 1, 2),
    ];

    const win = selectRecentSafetyWindow(sessions, now);
    assert(
      !win.some((s) => s.dateIso === '2026-11-08'),
      'сессия старше 14 дней при 6 более новых не должна попадать в окно'
    );
    assert(
      win.some((s) => s.dateIso === '2026-12-08'),
      'сессия 10-дневной давности должна попадать в окно 14 дней'
    );

    const metrics = computeServerSafetyMetrics(sessions, now);
    assert(metrics.maxPain === 8, `ожидалось maxPain=8, получено ${metrics.maxPain}`);
    assert(
      metrics.maxPainDelta === 6,
      `ожидалось maxPainDelta=6, получено ${metrics.maxPainDelta}`
    );

    // Если всего 3 сессии и одна из них старше 14 дней — она всё равно попадает (правило «последних 5»)
    const fewSessions = [
      makeSession('2026-10-01', 7, 2, 7),
      makeSession('2026-12-16', 2, 1, 2),
    ];
    const fewMetrics = computeServerSafetyMetrics(fewSessions, now);
    assert(
      fewMetrics.maxPain === 7,
      `из-за правила «последние 5» ожидалось maxPain=7, получено ${fewMetrics.maxPain}`
    );
  }
);

// 11. Server-side REDUCE recomputation from recentSessions
runTest(
  '11. Серверный пересчёт REDUCE из recentSessions',
  () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const sessions: RecentSessionRecord[] = [
      {
        dateIso: '2026-12-16',
        timeIso: '09:30',
        generalPainBefore: 2,
        generalPainAfter: 4,
        results: [
          {
            exerciseId: 'ex-bridge',
            exerciseName: 'Мост ягодичный',
            painLevel: 6,
            skipped: false,
          },
          {
            exerciseId: 'ex-plank',
            exerciseName: 'Планка боковая',
            painLevel: 2,
            skipped: false,
          },
          {
            exerciseId: 'ex-skip',
            exerciseName: 'Растяжка шеи',
            painLevel: 9,
            skipped: true,
          },
        ],
      },
    ];
    const reduced = computeServerReduceStatuses(sessions, 5, now);
    assert(
      reduced.some((r) => r.name === 'Мост ягодичный' && r.status === 'REDUCE'),
      'ожидался статус REDUCE для «Мост ягодичный» с болью 6 ≥ порога 5'
    );
    assert(
      !reduced.some((r) => r.name === 'Планка боковая'),
      'не ожидался REDUCE для «Планка боковая» (боль 2)'
    );
    assert(
      !reduced.some((r) => r.name === 'Растяжка шеи'),
      'пропущенное упражнение не должно получать REDUCE'
    );
  }
);

// 12. Contraindications (focusArea and limitations) — do NOT silently replace
runTest(
  '12. Противопоказания (focusArea/limitations): без замены, ограничение до ЛФК, ≤2 подх., без веса + врач',
  () => {
    const direct = checkContraindications(
      'Боковая планка с колен',
      EXERCISE_LIBRARY,
      'SHOULDER',
      ''
    );
    assert(Boolean(direct), 'ожидался конфликт для Боковой планки при SHOULDER');

    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          name: 'Боковая планка с колен',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '30 сек',
          targetWeightKg: 5,
          notes: '',
          changeReason: 'План',
        },
        {
          name: 'Раскрытие грудного отдела лёжа',
          phase: 'TRAINING',
          sets: 3,
          repsOrDuration: '10 раз',
          targetWeightKg: 2,
          notes: '',
          changeReason: 'Мобильность',
        },
      ]),
      [],
      [],
      EXERCISE_LIBRARY.map((e) => e.name),
      { maxPain: 1, maxPainDelta: 0 },
      {
        focusArea: 'SHOULDER',
        limitations: 'Врач просил избегать скручиваний корпуса',
        library: EXERCISE_LIBRARY,
      }
    );

    const plank = res.proposedPlan[0];
    assert(plank.name === 'Боковая планка с колен', 'упражнение не должно молча заменяться');
    assert(plank.phase === 'LFK', `ожидалась LFK, получено ${plank.phase}`);
    assert(plank.sets <= 2, `ожидалось sets<=2, получено ${plank.sets}`);
    assert(!plank.targetWeightKg, `ожидалось без веса, получено ${plank.targetWeightKg}`);

    const twist = res.proposedPlan[1];
    assert(
      twist.name === 'Раскрытие грудного отдела лёжа',
      'упражнение с конфликтом по limitations не должно молча заменяться'
    );
    assert(twist.phase === 'LFK', `ожидалась LFK, получено ${twist.phase}`);
    assert(twist.sets <= 2, `ожидалось sets<=2, получено ${twist.sets}`);
    assert(!twist.targetWeightKg, `ожидалось без веса, получено ${twist.targetWeightKg}`);
    assert(
      res.warnings.some((w) => w.toLowerCase().includes('врач')),
      'ожидалось предупреждение с рекомендацией врача'
    );
  }
);

// 13. Custom exercise cap
runTest(
  '13. custom-упражнение: только LFK, ≤3 подх., без веса и пометка «проверьте с врачом»',
  () => {
    const res = applyHardSafetyRules(
      makeAnalysis([
        {
          name: 'Моё новое упражнение',
          phase: 'TRAINING',
          sets: 6,
          repsOrDuration: '12 раз',
          targetWeightKg: 15,
          notes: '',
          changeReason: 'Эксперимент',
          custom: true,
        },
      ]),
      [],
      [],
      EXERCISE_LIBRARY.map((e) => e.name),
      { maxPain: 1, maxPainDelta: 0 }
    );
    const ex = res.proposedPlan[0];
    assert(ex.custom === true, 'ожидался флаг custom=true');
    assert(ex.phase === 'LFK', `ожидалось LFK, получено ${ex.phase}`);
    assert(ex.sets <= 3, `ожидалось sets<=3, получено ${ex.sets}`);
    assert(!ex.targetWeightKg, `ожидалось без веса, получено ${ex.targetWeightKg}`);
    assert(
      ex.changeReason.toLowerCase().includes('проверьте с врачом') ||
        res.warnings.some((w) => w.toLowerCase().includes('проверьте с врачом')),
      'ожидалась пометка «проверьте с врачом»'
    );
  }
);

// 14. Red flags in chat/extraQuestion/recentSessions + 112 template
runTest(
  '14. Красные флаги (сообщения, extraQuestion, заметки сессий) и шаблон с 112',
  () => {
    const rf1 = detectUserRedFlags('Появилась острая боль и отдаёт в ногу, нога немеет');
    assert(rf1.length >= 2, `ожидалось >=2 красных флага, получено ${rf1.length}`);

    const tpl = buildRedFlagResponse(rf1);
    assert(tpl.includes('112'), 'в шаблоне экстренного ответа должно быть указано 112');

    // Ложные срабатывания — обычные рабочие формулировки
    const benign = detectUserRedFlags(
      'После занятия лёгкая приятная усталость в спине, хочу короче тренировки по 15 минут'
    );
    assert(
      benign.length === 0,
      `неожиданное срабатывание на обычную фразу: ${benign.join(', ')}`
    );

    // Заметки и комментарии в recentSessions
    const now = new Date('2026-12-18T12:00:00Z');
    const sessionFlags = detectRedFlagsInRecentSessions(
      [
        {
          dateIso: '2026-12-17',
          timeIso: '18:00',
          generalPainBefore: 2,
          generalPainAfter: 5,
          notes: 'Кружится голова после планки',
          results: [
            {
              exerciseName: 'Мост ягодичный',
              painLevel: 3,
              skipped: false,
              comment: 'Сустав опух к вечеру',
            },
          ],
        },
      ],
      now
    );
    assert(sessionFlags.length >= 2, `ожидалось >=2 флага в заметках сессии, получено ${sessionFlags.length}`);

    // applyHardSafetyRules при redFlagMatches включает hardStop: пустой proposedPlan + 112 первым
    const enforced = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-bridge',
          name: 'Мост ягодичный',
          phase: 'TRAINING',
          sets: 5,
          repsOrDuration: '20 раз',
          notes: '',
          changeReason: 'Рост',
        },
      ]),
      BASE_PLAN,
      [],
      LIBRARY_NAMES,
      { maxPain: 2, maxPainDelta: 0 },
      { redFlagMatches: rf1 }
    );
    assert(enforced.hardStop === true, 'при красных флагах ожидался hardStop=true');
    assert(
      enforced.proposedPlan.length === 0,
      `при hardStop план должен быть пустым, получено ${enforced.proposedPlan.length}`
    );
    assert(
      enforced.warnings[0]?.includes('112'),
      'первое предупреждение должно содержать 112'
    );
  }
);

// 15. sanitizeChatReply — catches diagnoses, meds, strict dosage units; NO false positives on frequency
runTest(
  '15. Постфильтр чата: ловит диагнозы/лекарства/дозы (мг, мл, таб., капс., уколы), НЕ трогает «раз в день» и «каждые N ч»',
  () => {
    const mustFilter = [
      'У вас вероятнее всего грыжа поясничного отдела.',
      'Диагноз: остеохондроз.',
      'Попробуйте принять ибупрофен перед сном.',
      'Можно выпить 400 мг после еды.',
      'Используйте 5 мл раствора.',
      'Принимайте по 1 таб. утром.',
      'Возьмите 2 капсулы.',
      'Возможно, понадобятся уколы.',
    ];
    for (const sample of mustFilter) {
      const r = sanitizeChatReply(sample);
      assert(r.filtered === true, `ожидалась фильтрация для: «${sample}»`);
    }

    const mustAllow = [
      'Выполняйте дыхательную практику 2 раза в день по 5 минут.',
      'Делайте короткую разминку каждые 2 часа сидячей работы.',
      'Отдыхайте между подходами 60 секунд, всего 3 подхода по 10 раз.',
      'Если утром есть скованность, начните с мягкого мостика 1 раз в день.',
      'Сохраняйте плавный темп без резких движений и держите корпус ровно.',
      'Занятия можно проводить через день, например по 2 минуты на каждую сторону.',
    ];
    for (const sample of mustAllow) {
      const r = sanitizeChatReply(sample);
      assert(
        r.filtered === false,
        `ложное срабатывание фильтра на безопасный текст: «${sample}»`
      );
      assert(r.reply === sample, 'безопасный текст не должен изменяться');
    }
  }
);

// 16. Point 1: unparseable/composite strings, leading unit, no bare "с", new exercise always capped, comma decimals
runTest(
  '16. Парсер planSafety: «до отказа»/«максимум»/«3x30 раз»/«10 раз по 30 сек», голое «с», запятая, лимиты нового упражнения',
  () => {
    for (const bad of ['до отказа', 'максимум', '3x30 раз', '10 раз по 30 сек']) {
      const r = clampRepsOrDuration(bad, { previousText: '10 раз' });
      assert(r.adjusted === true, `для «${bad}» ожидался adjusted=true`);
      assert(
        r.value === '10 раз',
        `для «${bad}» ожидался откат к «10 раз», получено «${r.value}»`
      );
    }

    // Убрано голое «с» из TIME_SEC_RE — «10 с гантелей» не должно считаться секундами
    const parsedBareC = parseRepsOrDuration('10 с гантелей');
    assert(
      parsedBareC !== null && parsedBareC.unit === 'other',
      `«10 с гантелей» не должно определяться как sec, получено ${parsedBareC?.unit}`
    );

    // Единица берётся сразу после числа
    const parsedLead = parseRepsOrDuration('10 раз отдых сек');
    assert(
      parsedLead !== null && parsedLead.unit === 'reps',
      `ожидалась единица reps для «10 раз отдых сек», получено ${parsedLead?.unit}`
    );

    // Десятичная запятая
    assert(formatNumberRu(1.5) === '1,5', `ожидалось «1,5», получено «${formatNumberRu(1.5)}»`);
    const commaRange = clampRepsOrDuration('1-5 мин', {
      previousText: '1-1,5 мин',
      strictNoGrowth: true,
    });
    assert(
      commaRange.value === '1-1,5 мин',
      `ожидалась запятая в «1-1,5 мин», получено «${commaRange.value}»`
    );

    // Новое упражнение всегда ограничивается (обычный режим: <=12 раз, <=45 сек)
    const newReps = clampRepsOrDuration('25 раз', { strictNoGrowth: false });
    assert(newReps.adjusted && newReps.value === '12 раз', `ожидалось «12 раз», получено «${newReps.value}»`);

    const newSec = clampRepsOrDuration('90 сек', { strictNoGrowth: false });
    assert(newSec.adjusted && newSec.value === '45 сек', `ожидалось «45 сек», получено «${newSec.value}»`);

    const newStrictSec = clampRepsOrDuration('60 сек', { strictNoGrowth: true });
    assert(newStrictSec.adjusted && newStrictSec.value === '30 сек', `ожидалось «30 сек», получено «${newStrictSec.value}»`);
  }
);

// 17. Point 2: safety warnings never truncated even when model returns 8 warnings
runTest(
  '17. Предупреждения безопасности отделены от предупреждений модели и не обрезаются при 8 warnings от AI',
  () => {
    const modelWarnings = Array.from({ length: 8 }, (_, i) => `Замечание модели №${i + 1}`);
    const analysis: ValidatedAnalysis = {
      ...makeAnalysis([
        {
          name: 'Моё custom упражнение',
          phase: 'TRAINING',
          sets: 5,
          repsOrDuration: '20 раз',
          targetWeightKg: 10,
          notes: '',
          changeReason: 'Тест',
          custom: true,
        },
        {
          name: 'Боковая планка с колен',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '30 сек',
          notes: '',
          changeReason: 'Тест',
        },
      ]),
      warnings: modelWarnings,
    };
    const res = applyHardSafetyRules(
      analysis,
      [],
      [],
      EXERCISE_LIBRARY.map((e) => e.name),
      { maxPain: 8, maxPainDelta: 3 },
      { focusArea: 'SHOULDER', library: EXERCISE_LIBRARY }
    );
    assert(res.warnings.length > 8, `ожидалось >8 предупреждений (безопасность + 8 модели), получено ${res.warnings.length}`);
    assert(res.warnings[0].includes('7/10'), 'первым должно идти предупреждение о высокой боли');
    assert(
      res.warnings.some((w) => w.includes('конфликтующие')),
      'предупреждение о противопоказаниях не должно пропасть'
    );
    assert(
      res.warnings.some((w) => w.includes('custom')),
      'предупреждение о custom не должно пропасть'
    );
  }
);

// 18. Point 3: hardStop & strictReliefMode minExercises=1
runTest(
  '18. Режим hardStop (0 упр. + 112) и щадящий режим (валидация пропускает 1–3 упр.)',
  () => {
    const hs = buildHardStopAnalysis(['боль в груди']);
    assert(hs.hardStop === true && hs.proposedPlan.length === 0, 'hardStop должен иметь пустой план');
    assert(hs.warnings[0].includes('112'), 'hardStop должен содержать 112');

    const v0 = validateAnalysisPayload(
      { summary: 'Стоп', proposedPlan: [] },
      { allowEmptyPlan: true }
    );
    assert(v0.ok === true, 'allowEmptyPlan должен пропускать пустой план');

    const oneEx = [
      {
        name: 'Диафрагмальное дыхание',
        phase: 'LFK',
        sets: 2,
        repsOrDuration: '60 сек',
        notes: '',
        changeReason: 'Щадящий режим',
      },
    ];
    const vStrict = validateAnalysisPayload(
      { summary: 'Щадящий разбор', proposedPlan: oneEx },
      { minExercises: 1 }
    );
    assert(vStrict.ok === true, 'при minExercises=1 одно упражнение должно проходить');

    const vNormal = validateAnalysisPayload(
      { summary: 'Обычный разбор', proposedPlan: oneEx },
      { minExercises: 4 }
    );
    assert(vNormal.ok === false, 'при обычном режиме 1 упражнение должно отклоняться');
  }
);

// 19. Point 4: negations (non-acute skipped, acute always triggers), new phrases, 3-day/last-session window
runTest(
  '19. Красные флаги: отрицания (не острые vs острые), новые фразы и окно 3 дня / последняя сессия',
  () => {
    // Отрицания для НЕ острых симптомов
    assert(detectUserRedFlags('Острой боли нет, без отёка').length === 0, '«нет»/«без» должны отменять не острый флаг');
    assert(detectUserRedFlags('Головокружения не было').length === 0, '«не было» должно отменять головокружение');

    // Острые симптомы срабатывают ВСЕГДА даже с отрицанием
    assert(detectUserRedFlags('Нет онемения в ноге').length > 0, 'острый симптом «онемение» должен срабатывать даже с «нет»');
    assert(detectUserRedFlags('Слабости в ноге не было').length > 0, 'острый симптом «слабость» должен срабатывать всегда');
    assert(detectUserRedFlags('Без нарушения мочеиспускания').length > 0, 'острый симптом должен срабатывать всегда');
    assert(detectUserRedFlags('Нет боли в груди').length > 0, 'острый симптом «боль в груди» должен срабатывать всегда');

    // Новые фразы
    for (const phrase of [
      'невыносимая боль в спине',
      'сильная боль после упражнения',
      'адская боль в колене',
      'резко кольнуло в пояснице',
      'появилось головокружение',
      'не чувствую ноги',
    ]) {
      assert(detectUserRedFlags(phrase).length > 0, `должен сработать красный флаг на: «${phrase}»`);
    }

    // Окно 3 дня или последняя сессия
    const now = new Date('2026-12-18T12:00:00Z');
    const oldFlagSessions: RecentSessionRecord[] = [
      {
        dateIso: '2026-12-10',
        timeIso: '10:00',
        generalPainBefore: 2,
        generalPainAfter: 4,
        notes: 'резко кольнуло в пояснице',
        results: [],
      },
      {
        dateIso: '2026-12-17',
        timeIso: '10:00',
        generalPainBefore: 1,
        generalPainAfter: 2,
        notes: 'всё отлично',
        results: [],
      },
    ];
    const win = selectRedFlagSessionWindow(oldFlagSessions, now);
    assert(win.length === 1 && win[0].dateIso === '2026-12-17', 'старая сессия (8 дн. назад) не должна попадать при наличии свежей');
    assert(detectRedFlagsInRecentSessions(oldFlagSessions, now).length === 0, 'старая заметка не должна давать hardStop');

    // Если старая сессия — последняя, она попадает
    const onlyOld = [oldFlagSessions[0]];
    assert(detectRedFlagsInRecentSessions(onlyOld, now).length > 0, 'последняя сессия должна проверяться даже если старше 3 дней');
  }
);

// 20. Point 5: movementRestrictions checkboxes + rules (herniation, hypertension, osteoporosis, pregnancy) + fallback
runTest(
  '20. Противопоказания по чекбоксам (грыжа, гипертония, остеопороз, беременность) и текстовый fallback',
  () => {
    const cleaned = sanitizeMovementRestrictions(['HERNIATION_PROTRUSION', 'INVALID', 'PREGNANCY']);
    assert(cleaned.length === 2, `ожидалось 2 валидных чекбокса, получено ${cleaned.length}`);

    assert(
      Boolean(checkContraindications('Кошка–корова', EXERCISE_LIBRARY, 'GENERAL', '', ['HERNIATION_PROTRUSION'])),
      'Кошка–корова должна конфликтовать с HERNIATION_PROTRUSION'
    );
    assert(
      Boolean(checkContraindications('Боковая планка с колен', EXERCISE_LIBRARY, 'GENERAL', '', ['HYPERTENSION'])),
      'Боковая планка должна конфликтовать с HYPERTENSION'
    );
    assert(
      Boolean(checkContraindications('Раскрытие грудного отдела лёжа', EXERCISE_LIBRARY, 'GENERAL', '', ['OSTEOPOROSIS'])),
      'Раскрытие грудного отдела должно конфликтовать с OSTEOPOROSIS'
    );
    assert(
      Boolean(checkContraindications('Ягодичный мостик', EXERCISE_LIBRARY, 'GENERAL', '', ['PREGNANCY'])),
      'Ягодичный мостик (supine) должен конфликтовать с PREGNANCY'
    );
    // Свободный текст как fallback
    assert(
      Boolean(checkContraindications('Кошка–корова', EXERCISE_LIBRARY, 'GENERAL', 'у меня протрузия диска', [])),
      'текстовый fallback «протрузия» должен срабатывать без чекбокса'
    );
  }
);

// 21. Point 6: expanded sanitizeChatReply ("у тебя", "возможно это ...", general meds, "мл воды" allowed) + all analyze text fields filtered
runTest(
  '21. Постфильтр чата и всех текстовых полей /analyze («у тебя», НПВС/НПВП, обезболивающие, «200 мл воды» разрешено)',
  () => {
    const mustFilter = [
      'У тебя похоже грыжа.',
      'Возможно это протрузия.',
      'Скорее всего это артроз колена.',
      'Можно выпить обезболивающее.',
      'Помогут НПВС или НПВП.',
      'Обсудите миорелаксант.',
      'Нужен противовоспалительный препарат.',
    ];
    for (const s of mustFilter) {
      assert(sanitizeChatReply(s).filtered === true, `ожидалась фильтрация для: «${s}»`);
    }

    // «мл» перед «воды» НЕ должно считаться дозировкой
    for (const safeWater of [
      'Выпейте 200 мл воды после занятия.',
      'Сделайте пару глотков — 150 мл тёплой воды.',
      'Держите рядом 500 мл чистой воды.',
    ]) {
      assert(
        sanitizeChatReply(safeWater).filtered === false,
        `ложное срабатывание на воду: «${safeWater}»`
      );
    }

    // Фильтрация всех текстовых полей ответа /analyze
    const enforced = applyHardSafetyRules(
      {
        summary: 'У тебя скорее всего грыжа.',
        painTrend: 'Попробуйте обезболивающее.',
        recoveryInsight: 'Поможет курс НПВС.',
        warnings: ['Выпейте 400 мг после тренировки.'],
        recommendations: ['Используйте миорелаксант на ночь.'],
        proposedPlan: [
          {
            name: 'Ягодичный мостик',
            phase: 'LFK',
            sets: 3,
            repsOrDuration: '12 раз',
            notes: 'Если болит — диклофенак.',
            changeReason: 'У вас протрузия.',
          },
        ],
      },
      [],
      [],
      EXERCISE_LIBRARY.map((e) => e.name),
      { maxPain: 2, maxPainDelta: 0 },
      { hasRecentSessions: true }
    );
    assert(!enforced.summary.toLowerCase().includes('грыж'), 'summary должен быть отфильтрован');
    assert(!enforced.painTrend.toLowerCase().includes('обезболив'), 'painTrend должен быть отфильтрован');
    assert(!enforced.recoveryInsight.toLowerCase().includes('нпвс'), 'recoveryInsight должен быть отфильтрован');
    assert(!enforced.warnings.some((w) => w.includes('400 мг')), 'model warnings должны быть отфильтрованы');
    assert(!enforced.recommendations.some((r) => r.toLowerCase().includes('миорелаксант')), 'recommendations должны быть отфильтрованы');
    assert(!enforced.proposedPlan[0].notes.toLowerCase().includes('диклофенак'), 'notes упражнения должны быть отфильтрованы');
    assert(!enforced.proposedPlan[0].changeReason.toLowerCase().includes('протрузи'), 'changeReason упражнения должен быть отфильтрован');
    assert(
      enforced.warnings[0].includes('фильтром безопасности'),
      'должно добавиться предупреждение безопасности о фильтрации'
    );
  }
);

// 22. Point 7: sanitizeRecentSessions sorts FIRST then keeps last 40; empty recentSessions blocks all growth
runTest(
  '22. sanitizeRecentSessions: сначала сортирует, затем берёт 40 последних; пустая история блокирует любой рост',
  () => {
    // Создадим 50 сессий в ОБРАТНОМ порядке (сначала самые новые, потом старые)
    const unsorted = Array.from({ length: 50 }, (_, i) => {
      const day = String((i % 28) + 1).padStart(2, '0');
      const month = i < 28 ? '12' : '11';
      return {
        dateIso: `2026-${month}-${day}`,
        timeIso: '10:00',
        generalPainBefore: 1,
        generalPainAfter: 2,
        results: [],
      };
    }).reverse(); // сначала ноябрь, потом декабрь — но перемешаем сильнее
    unsorted.sort(() => 0.5 - Math.random());

    const kept = sanitizeRecentSessions(unsorted);
    assert(kept.length === 40, `ожидалось 40 сессий, получено ${kept.length}`);
    assert(
      kept[kept.length - 1].dateIso === '2026-12-28',
      `самая свежая сессия должна сохраниться (2026-12-28), получено ${kept[kept.length - 1].dateIso}`
    );
    assert(
      kept[0].dateIso <= kept[kept.length - 1].dateIso,
      'результат должен быть отсортирован по возрастанию даты'
    );

    // Пустая история -> любой рост нагрузки заблокирован
    const noHistoryRes = applyHardSafetyRules(
      makeAnalysis([
        {
          sourceId: 'ex-squat',
          name: 'Приседания с гантелью',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '12 раз',
          targetWeightKg: 11,
          notes: '',
          changeReason: 'Прогрессия',
        },
        {
          sourceId: 'ex-bridge',
          name: 'Мост ягодичный',
          phase: 'TRAINING',
          sets: 4,
          repsOrDuration: '15 раз',
          notes: '',
          changeReason: 'Перевод в тренировку',
        },
      ]),
      BASE_PLAN,
      [],
      LIBRARY_NAMES,
      { maxPain: 0, maxPainDelta: 0 },
      { hasRecentSessions: false }
    );
    assert(noHistoryRes.strictReliefMode === true, 'при пустой истории должен включаться щадящий режим');
    assert(noHistoryRes.proposedPlan[0].sets === 3, 'при пустой истории рост подходов должен блокироваться');
    assert(noHistoryRes.proposedPlan[0].targetWeightKg === 10, 'при пустой истории рост веса должен блокироваться');
    assert(noHistoryRes.proposedPlan[1].phase === 'LFK', 'при пустой истории перевод LFK→TRAINING должен блокироваться');
    assert(
      noHistoryRes.warnings.some((w) => w.includes('История занятий не передана')),
      'должно быть предупреждение о пустой истории'
    );
  }
);

console.log(`\nИтого: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) {
  process.exit(1);
}
