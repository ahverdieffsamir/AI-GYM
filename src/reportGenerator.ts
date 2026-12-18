import {
  Exercise,
  ExercisePhase,
  ExerciseProgressStatus,
  ExerciseWeeklyStat,
  FOCUS_AREA_LABEL,
  PHASE_LABEL,
  ReminderSettings,
  ReportOptions,
  ReportPeriod,
  SCHEDULE_LABEL,
  UserProfile,
  WeeklySummaryData,
  WellnessEntry,
  WorkoutSession,
} from './types';
import { getTodayIso } from './storage';
import {
  AdaptiveSummary,
  formatBehaviorSummaryForReport,
} from './adaptiveEngine';

export function formatDateRu(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatDateShortRu(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  return `${match[3]}.${match[2]}`;
}

export const PERIOD_LABEL: Record<ReportPeriod, string> = {
  '7': '7 дней',
  '14': '14 дней',
  '30': '30 дней',
  ALL: 'Всё время',
};

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function fmt1(value: number): string {
  return value.toFixed(1);
}

export function countSessionsLast7Days(
  sessions: WorkoutSession[],
  endDate: Date = new Date()
): number {
  const endIso = getTodayIso(endDate);
  const startIso = getTodayIso(addDays(endDate, -6));
  return sessions.filter((s) => s.dateIso >= startIso && s.dateIso <= endIso)
    .length;
}

export function computeStreaks(sessions: WorkoutSession[]): {
  current: number;
  best: number;
} {
  if (sessions.length === 0) return { current: 0, best: 0 };
  const uniqueDates = Array.from(new Set(sessions.map((s) => s.dateIso))).sort();

  let best = 1;
  let run = 1;
  for (let i = 1; i < uniqueDates.length; i++) {
    const prev = new Date(`${uniqueDates[i - 1]}T00:00:00`);
    const curr = new Date(`${uniqueDates[i]}T00:00:00`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    if (diffDays === 1) {
      run += 1;
      if (run > best) best = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  const todayIso = getTodayIso();
  const yesterdayIso = getTodayIso(addDays(new Date(), -1));
  const dateSet = new Set(uniqueDates);
  let startCursor: Date | null = null;
  if (dateSet.has(todayIso)) startCursor = new Date();
  else if (dateSet.has(yesterdayIso)) startCursor = addDays(new Date(), -1);

  let current = 0;
  if (startCursor) {
    let cursor = startCursor;
    while (dateSet.has(getTodayIso(cursor))) {
      current += 1;
      cursor = addDays(cursor, -1);
    }
  }

  return { current, best };
}

export function formatWellnessForReport(
  wellness: Record<string, WellnessEntry>,
  startIso: string,
  endIso: string
): string {
  const entries = Object.values(wellness)
    .filter((w) => w.dateIso >= startIso && w.dateIso <= endIso)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  if (entries.length === 0) return 'Записи дневника сна и стресса отсутствуют.';

  const avgSleep =
    entries.reduce((s, e) => s + e.sleepHours, 0) / entries.length;
  const avgStress =
    entries.reduce((s, e) => s + e.stressLevel, 0) / entries.length;
  const avgStiff =
    entries.reduce((s, e) => s + e.morningStiffness, 0) / entries.length;

  const lines = [
    `Записей дневника: ${entries.length}`,
    `Средний сон: ${fmt1(avgSleep)} ч | Средний стресс: ${fmt1(avgStress)}/10 | Утренняя скованность: ${fmt1(avgStiff)}/10`,
  ];
  for (const e of entries.slice(-10)) {
    const note = e.notes.trim() ? ` — ${e.notes.trim()}` : '';
    lines.push(
      `* ${formatDateRu(e.dateIso)}: сон ${e.sleepHours} ч (${e.sleepQuality}/5), стресс ${e.stressLevel}/10, скованность ${e.morningStiffness}/10${note}`
    );
  }
  return lines.join('\n');
}

export function computeSummary(
  sessions: WorkoutSession[],
  period: ReportPeriod = '7',
  painThreshold = 5,
  endDate: Date = new Date()
): WeeklySummaryData {
  const sortedAll = [...sessions].sort((a, b) =>
    `${a.dateIso} ${a.timeIso}`.localeCompare(`${b.dateIso} ${b.timeIso}`)
  );

  let endIso = getTodayIso(endDate);
  let startIso = endIso;
  let filtered: WorkoutSession[];

  if (period === 'ALL') {
    filtered = sortedAll;
    if (sortedAll.length > 0) {
      startIso = sortedAll[0].dateIso;
      endIso = sortedAll[sortedAll.length - 1].dateIso;
    }
  } else {
    const days = Number(period);
    startIso = getTodayIso(addDays(endDate, -(days - 1)));
    filtered = sortedAll.filter(
      (s) => s.dateIso >= startIso && s.dateIso <= endIso
    );
  }

  if (filtered.length === 0) {
    return {
      period,
      startDateIso: startIso,
      endDateIso: endIso,
      sessions: [],
      avgPainBefore: 0,
      avgPainAfter: 0,
      maxPainAfter: 0,
      avgRpe: 0,
      lfkBlocksDone: 0,
      trainingBlocksDone: 0,
      exerciseStats: [],
    };
  }

  const avgPainBefore =
    filtered.reduce((sum, s) => sum + s.generalPainBefore, 0) / filtered.length;
  const avgPainAfter =
    filtered.reduce((sum, s) => sum + s.generalPainAfter, 0) / filtered.length;
  const maxPainAfter = Math.max(...filtered.map((s) => s.generalPainAfter));
  const avgRpe =
    filtered.reduce((sum, s) => sum + s.fatigueRpe, 0) / filtered.length;

  const allResults = filtered.flatMap((s) => s.results);
  const lfkBlocksDone = allResults.filter(
    (r) => r.phase === ExercisePhase.LFK && !r.skipped && r.completedSets > 0
  ).length;
  const trainingBlocksDone = allResults.filter(
    (r) =>
      r.phase === ExercisePhase.TRAINING && !r.skipped && r.completedSets > 0
  ).length;

  const byName = new Map<string, typeof allResults>();
  for (const r of allResults) {
    const existing = byName.get(r.exerciseName) ?? [];
    existing.push(r);
    byName.set(r.exerciseName, existing);
  }

  const exerciseStats: ExerciseWeeklyStat[] = [];
  byName.forEach((list, name) => {
    const skippedList = list.filter((item) => item.skipped);
    const activeList = list.filter((item) => !item.skipped);
    const doneList = activeList.filter((item) => item.completedSets > 0);
    const timesDone = doneList.length;
    const timesSkipped = skippedList.length;

    const avgCompletion =
      activeList.length > 0
        ? activeList.reduce((sum, item) => {
            if (item.targetSets <= 0) return sum;
            return sum + (item.completedSets / item.targetSets) * 100;
          }, 0) / activeList.length
        : 0;

    const maxPain =
      doneList.length > 0
        ? Math.max(...doneList.map((item) => item.painLevel))
        : 0;
    const maxWeightKg =
      doneList.length > 0
        ? Math.max(...doneList.map((item) => item.weightKg ?? 0))
        : 0;
    const last = list[list.length - 1];

    let statusKey: ExerciseProgressStatus;
    let statusText: string;

    if (maxPain >= painThreshold) {
      statusKey = 'REDUCE';
      statusText = 'СНИЗИТЬ НАГРУЗКУ / ПРОВЕРИТЬ С ВРАЧОМ';
    } else if (timesDone >= 2 && avgCompletion >= 90 && maxPain <= 2) {
      statusKey = 'PROGRESS';
      statusText = 'ГОТОВО К ПРОГРЕССИИ';
    } else if (timesDone === 0) {
      statusKey = 'SKIPPED';
      statusText = 'ПРОПУЩЕНО';
    } else {
      statusKey = 'HOLD';
      statusText = 'УДЕРЖИВАТЬ ТЕКУЩИЙ ОБЪЕМ';
    }

    const comments = list
      .map((item) => {
        if (item.skipped && item.skipReason) {
          return `пропущено (${item.skipReason})`;
        }
        return item.comment.trim();
      })
      .filter((c) => c.length > 0);

    exerciseStats.push({
      exerciseId: last.exerciseId,
      name,
      phase: last.phase,
      timesDone,
      timesSkipped,
      avgCompletion,
      maxPain,
      maxWeightKg,
      statusKey,
      statusText,
      comments,
    });
  });

  return {
    period,
    startDateIso: startIso,
    endDateIso: endIso,
    sessions: filtered,
    avgPainBefore,
    avgPainAfter,
    maxPainAfter,
    avgRpe,
    lfkBlocksDone,
    trainingBlocksDone,
    exerciseStats,
  };
}

export function generateReport(
  sessions: WorkoutSession[],
  currentPlan: Exercise[],
  profile: UserProfile,
  period: ReportPeriod = '7',
  options: ReportOptions = {
    includeProfile: true,
    includeBehavior: true,
    includeWellness: true,
    includeSessionLog: true,
    includeAgentPrompt: true,
  },
  endDate: Date = new Date(),
  behaviorSummary?: AdaptiveSummary,
  wellness?: Record<string, WellnessEntry>
): string {
  const summary = computeSummary(
    sessions,
    period,
    profile.painThreshold,
    endDate
  );
  const lines: string[] = [];

  lines.push('=== ОТЧЁТ ЛФК / ТРЕНИРОВОК ===');
  lines.push(
    `Период (${PERIOD_LABEL[period]}): ${formatDateRu(summary.startDateIso)} – ${formatDateRu(summary.endDateIso)}`
  );
  lines.push(`Дата формирования: ${formatDateRu(getTodayIso(new Date()))}`);
  lines.push('');

  if (options.includeProfile) {
    lines.push('[ПРОФИЛЬ И ОГРАНИЧЕНИЯ]');
    if (profile.name.trim()) {
      lines.push(`Пользователь: ${profile.name.trim()}`);
    }
    lines.push(`Основная зона: ${FOCUS_AREA_LABEL[profile.focusArea]}`);
    lines.push(`Цель: ${profile.weeklyGoal} трен. в неделю`);
    lines.push(`Личный порог тревожной боли: ${profile.painThreshold} / 10`);
    if (profile.limitations.trim()) {
      lines.push(`Ограничения / заметки: ${profile.limitations.trim()}`);
    }
    lines.push('');
  }

  if (
    options.includeBehavior &&
    behaviorSummary &&
    behaviorSummary.totalEvents > 0
  ) {
    lines.push(...formatBehaviorSummaryForReport(behaviorSummary));
    lines.push('');
  }

  if (options.includeWellness && wellness) {
    lines.push('[ДНЕВНИК СНА, СТРЕССА И СКОВАННОСТИ]');
    lines.push(
      formatWellnessForReport(wellness, summary.startDateIso, summary.endDateIso)
    );
    lines.push('');
  }

  lines.push('[1. СВОДКА]');
  lines.push(`Проведено тренировок: ${summary.sessions.length}`);

  if (summary.sessions.length === 0) {
    lines.push('За выбранный период записи отсутствуют.');
    lines.push('');
  } else {
    lines.push(
      `Средняя боль ДО занятия: ${fmt1(summary.avgPainBefore)} / 10`
    );
    lines.push(
      `Средняя боль ПОСЛЕ занятия: ${fmt1(summary.avgPainAfter)} / 10 (макс: ${summary.maxPainAfter} / 10)`
    );
    lines.push(`Средняя усталость (RPE): ${fmt1(summary.avgRpe)} / 10`);
    lines.push(
      `Выполнено подходов-блоков: ЛФК=${summary.lfkBlocksDone}, Тренировка=${summary.trainingBlocksDone}`
    );
    lines.push('');

    lines.push('[2. АНАЛИЗ ПО УПРАЖНЕНИЯМ]');
    for (const stat of summary.exerciseStats) {
      const skipPart =
        stat.timesSkipped > 0 ? `, пропущено ${stat.timesSkipped}` : '';
      const weightPart =
        stat.maxWeightKg > 0 ? `, макс. вес ${stat.maxWeightKg} кг` : '';
      lines.push(
        `- ${stat.name} [${PHASE_LABEL[stat.phase]}]: выполнено ${stat.timesDone} раз${skipPart}${weightPart}, объем ${fmt1(stat.avgCompletion)}%, макс. боль ${stat.maxPain}/10 -> ${stat.statusText}`
      );
      if (stat.comments.length > 0) {
        lines.push(`  Комментарии: ${stat.comments.join('; ')}`);
      }
    }
    lines.push('');

    if (options.includeSessionLog) {
      lines.push('[3. ЛОГ ТРЕНИРОВОК ПО ДНЯМ]');
      for (const s of summary.sessions) {
        lines.push(
          `* ${formatDateRu(s.dateIso)} ${s.timeIso} | Боль: ${s.generalPainBefore}->${s.generalPainAfter}/10 | RPE: ${s.fatigueRpe}/10`
        );
        if (s.notes.trim()) {
          lines.push(`  Заметка: ${s.notes.trim()}`);
        }
        for (const r of s.results) {
          if (r.skipped) {
            const reason = r.skipReason ? ` (${r.skipReason})` : '';
            lines.push(
              `  - ${r.exerciseName} [${PHASE_LABEL[r.phase]}]: ПРОПУЩЕНО${reason}`
            );
          } else {
            const extras: string[] = [];
            if (r.weightKg && r.weightKg > 0) extras.push(`${r.weightKg} кг`);
            if (r.durationSec && r.durationSec > 0) extras.push(`${r.durationSec} сек`);
            if (r.actualReps) extras.push(`факт: ${r.actualReps}`);
            if (r.comment.trim()) extras.push(r.comment.trim());
            const extraPart = extras.length > 0 ? ` | ${extras.join(', ')}` : '';
            lines.push(
              `  - ${r.exerciseName} [${PHASE_LABEL[r.phase]}]: ${r.completedSets}/${r.targetSets} подх. (${r.targetReps}), боль ${r.painLevel}/10${extraPart}`
            );
          }
        }
      }
      lines.push('');
    }
  }

  lines.push('[4. ТЕКУЩИЙ ПЛАН]');
  if (currentPlan.length === 0) {
    lines.push('План пуст.');
  } else {
    currentPlan.forEach((ex, idx) => {
      const weightPart =
        ex.targetWeightKg && ex.targetWeightKg > 0
          ? ` (${ex.targetWeightKg} кг)`
          : '';
      const schedPart =
        ex.schedule && ex.schedule !== 'ANY'
          ? ` | График: ${SCHEDULE_LABEL[ex.schedule]}`
          : '';
      const notePart = ex.notes.trim() ? ` | Прим.: ${ex.notes.trim()}` : '';
      lines.push(
        `${idx + 1}. ${ex.name} [${PHASE_LABEL[ex.phase]}] — ${ex.sets} x ${ex.repsOrDuration}${weightPart}${schedPart}${notePart}`
      );
    });
  }
  lines.push('');

  if (options.includeAgentPrompt) {
    lines.push('[5. ИНСТРУКЦИЯ ДЛЯ АГЕНТА]');
    lines.push(
      'Проанализируй отчет выше и предложи обновленный план на следующую неделю:'
    );
    lines.push(
      `1) Если боль >= ${profile.painThreshold}/10 или заметно растет после занятия — облегчи или замени упражнение.`
    );
    lines.push(
      "2) Если статус 'ГОТОВО К ПРОГРЕССИИ' — предложи плавный рост (повторы, время, вес, подходы или перевод из ЛФК в Тренировку)."
    );
    lines.push(
      '3) Верни компактный список упражнений в формате: Название | ЛФК/Тренировка | Подходы | Повторы/время | Подсказка.'
    );
  }

  return lines.join('\n');
}

export function generateIcsCalendar(
  reminders: ReminderSettings,
  planName = 'ЛФК → Тренировка'
): string {
  const [hourStr, minStr] = reminders.time.split(':');
  const hh = (hourStr || '09').padStart(2, '0');
  const mm = (minStr || '00').padStart(2, '0');
  const dayMap: Record<number, string> = {
    1: 'MO',
    2: 'TU',
    3: 'WE',
    4: 'TH',
    5: 'FR',
    6: 'SA',
    7: 'SU',
  };
  const byDay = reminders.days
    .map((d) => dayMap[d])
    .filter(Boolean)
    .join(',');

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}${String(now.getDate()).padStart(2, '0')}`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LFK Training//RU',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:lfk-reminder-${stamp}@local`,
    `DTSTAMP:${stamp}T${hh}${mm}00`,
    `DTSTART:${stamp}T${hh}${mm}00`,
    `SUMMARY:${planName} — время занятия`,
    'DESCRIPTION:Проверьте самочувствие (сон, боль, скованность) и начните тренировку.',
    byDay ? `RRULE:FREQ=WEEKLY;BYDAY=${byDay}` : 'RRULE:FREQ=DAILY',
    'BEGIN:VALARM',
    'TRIGGER:-PT5M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Скоро время занятия ЛФК',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
