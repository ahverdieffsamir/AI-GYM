import React, { useMemo, useState } from 'react';
import { Bell, CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  ReminderSettings,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from '../types';
import {
  computeStreaks,
  formatDateRu,
  generateIcsCalendar,
} from '../reportGenerator';
import { getTodayIso } from '../storage';

interface CalendarViewProps {
  profile: UserProfile;
  sessions: WorkoutSession[];
  wellness: Record<string, WellnessEntry>;
  onUpdateReminders: (next: ReminderSettings) => void;
  onNotify: (msg: string) => void;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

export const CalendarView: React.FC<CalendarViewProps> = ({
  profile,
  sessions,
  wellness,
  onUpdateReminders,
  onNotify,
}) => {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedIso, setSelectedIso] = useState(getTodayIso());

  const streaks = useMemo(() => computeStreaks(sessions), [sessions]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      const list = map.get(s.dateIso) ?? [];
      list.push(s);
      map.set(s.dateIso, list);
    }
    return map;
  }, [sessions]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: { iso: string | null; day: number | null }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(
        2,
        '0'
      )}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthWorkoutCount = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return sessions.filter((s) => s.dateIso.startsWith(prefix)).length;
  }, [sessions, viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const selectedSessions = sessionsByDate.get(selectedIso) ?? [];
  const selectedWellness = wellness[selectedIso];

  const toggleDay = (dayNum: number) => {
    const curr = profile.reminders.days;
    const nextDays = curr.includes(dayNum)
      ? curr.filter((d) => d !== dayNum)
      : [...curr, dayNum].sort((a, b) => a - b);
    onUpdateReminders({
      ...profile.reminders,
      days: nextDays.length > 0 ? nextDays : [dayNum],
    });
  };

  const handleToggleBrowserNotify = async () => {
    const nextEnabled = !profile.reminders.enabled;
    if (nextEnabled && typeof Notification !== 'undefined') {
      if (Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // Ignore
        }
      }
    }
    onUpdateReminders({ ...profile.reminders, enabled: nextEnabled });
    onNotify(
      nextEnabled
        ? 'Напоминания в браузере включены'
        : 'Напоминания выключены'
    );
  };

  const handleDownloadIcs = () => {
    const ics = generateIcsCalendar(profile.reminders);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lfk_schedule.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Скачан файл lfk_schedule.ics для календаря телефона');
  };

  const todayIso = getTodayIso();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#16201C] dark:text-[#EBF2EF] sm:text-3xl">
          Календарь и серии
        </h1>
        <p className="mt-1 text-sm text-[#55625D] dark:text-[#9BAFA7]">
          Регулярность занятий, история по дням и напоминания в календарь
          телефона.
        </p>
      </div>

      {/* Streaks strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Текущая серия
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#1F6F5C] dark:text-[#43B398]">
            {streaks.current}{' '}
            <span className="text-sm font-normal text-[#55625D] dark:text-[#9BAFA7]">
              дн.
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Лучшая серия
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
            {streaks.best}{' '}
            <span className="text-sm font-normal text-[#55625D] dark:text-[#9BAFA7]">
              дн.
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            За этот месяц
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
            {monthWorkoutCount}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Month Grid */}
        <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              {MONTHS[viewMonth]} {viewYear}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Предыдущий месяц"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#E0E7E4] text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Следующий месяц"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#E0E7E4] text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty-${idx}`} className="aspect-square" />;
              }
              const list = sessionsByDate.get(cell.iso) ?? [];
              const hasSession = list.length > 0;
              const maxPain = hasSession
                ? Math.max(...list.map((s) => s.generalPainAfter))
                : 0;
              const hasWellness = Boolean(wellness[cell.iso]);
              const isSelected = cell.iso === selectedIso;
              const isToday = cell.iso === todayIso;

              const bgClass = hasSession
                ? maxPain >= profile.painThreshold
                  ? 'bg-[#B3261E]/15 text-[#8D1E17] dark:bg-[#B3261E]/30 dark:text-[#F5B0AB]'
                  : 'bg-[#1F6F5C]/15 text-[#144B3E] dark:bg-[#43B398]/22 dark:text-[#8CE0CA]'
                : hasWellness
                  ? 'bg-[#F0F4F2] text-[#16201C] dark:bg-[#21302B] dark:text-[#EBF2EF]'
                  : 'text-[#16201C] hover:bg-[#F4F7F6] dark:text-[#D5E1DC] dark:hover:bg-[#21302B]';

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedIso(cell.iso!)}
                  className={`relative flex aspect-square flex-col items-center justify-center rounded-xl font-mono text-sm tabular-nums transition-colors ${bgClass} ${
                    isSelected
                      ? 'ring-2 ring-[#1F6F5C] dark:ring-[#43B398]'
                      : isToday
                        ? 'border border-[#1F6F5C]/50 dark:border-[#43B398]/50'
                        : ''
                  }`}
                >
                  <span className={hasSession ? 'font-bold' : 'font-medium'}>
                    {cell.day}
                  </span>
                  {hasSession && (
                    <span className="mt-0.5 text-[9px] leading-none">
                      {list.length}×
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Right column: Selected day details & Reminders */}
        <div className="space-y-4 lg:col-span-5">
          <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              {formatDateRu(selectedIso)}
            </h2>

            {selectedWellness && (
              <p className="mt-2 text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                Дневник: сон {selectedWellness.sleepHours} ч (
                {selectedWellness.sleepQuality}/5) · стресс{' '}
                {selectedWellness.stressLevel}/10 · скованность{' '}
                {selectedWellness.morningStiffness}/10
              </p>
            )}

            {selectedSessions.length === 0 ? (
              <p className="mt-3 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                В этот день тренировок не записано.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {selectedSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#F4F7F6] p-3 text-sm dark:bg-[#0F1614]"
                  >
                    <p className="font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                      {s.timeIso} · Боль {s.generalPainBefore} →{' '}
                      {s.generalPainAfter}/10 · RPE {s.fatigueRpe}/10
                    </p>
                    {s.notes && (
                      <p className="mt-1 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                        {s.notes}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                      Упражнений выполнено:{' '}
                      {
                        s.results.filter((r) => !r.skipped && r.completedSets > 0)
                          .length
                      }{' '}
                      из {s.results.length}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-[#1F6F5C] dark:text-[#43B398]" />
                <div>
                  <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                    Напоминания
                  </h2>
                  <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                    В браузере или в календарь телефона (.ics)
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.reminders.enabled}
                onClick={handleToggleBrowserNotify}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  profile.reminders.enabled
                    ? 'bg-[#1F6F5C] dark:bg-[#43B398]'
                    : 'bg-[#CDD6D2] dark:bg-[#31433C]'
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    profile.reminders.enabled ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((wd, idx) => {
                const dayNum = idx + 1;
                const active = profile.reminders.days.includes(dayNum);
                return (
                  <button
                    key={wd}
                    type="button"
                    onClick={() => toggleDay(dayNum)}
                    className={`min-h-[38px] rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#55625D] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7]'
                    }`}
                  >
                    {wd}
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="reminder-time"
                className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Время занятия
              </label>
              <input
                id="reminder-time"
                type="time"
                value={profile.reminders.time}
                onChange={(e) =>
                  onUpdateReminders({
                    ...profile.reminders,
                    time: e.target.value,
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 font-mono text-sm tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadIcs}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-4 text-sm font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50"
            >
              <CalendarPlus className="h-4 w-4 text-[#1F6F5C] dark:text-[#43B398]" />
              Добавить в календарь телефона (.ics)
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
