import { EXERCISE_LIBRARY } from '../src/exerciseLibrary.ts';
import {
  clampRepsOrDuration,
  parseFirstNumber,
} from '../src/planSafety.ts';
import {
  applyHardSafetyRules,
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
  selectRecentSafetyWindow,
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

    // applyHardSafetyRules при redFlagMatches ставит предупреждение с 112 первым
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
    assert(
      enforced.warnings[0]?.includes('112'),
      'первое предупреждение должно содержать 112'
    );
    assert(
      enforced.proposedPlan[0].phase === 'LFK',
      'при красных флагах перевод в TRAINING должен блокироваться'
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

console.log(`\nИтого: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) {
  process.exit(1);
}
