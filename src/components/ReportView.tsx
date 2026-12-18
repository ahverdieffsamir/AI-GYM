import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  Exercise,
  ExercisePhase,
  ExerciseProgressStatus,
  PHASE_LABEL,
  ReportOptions,
  ReportPeriod,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from '../types';
import {
  computeSummary,
  countSessionsLast7Days,
  formatDateRu,
  formatDateShortRu,
  generateReport,
  PERIOD_LABEL,
} from '../reportGenerator';
import { getTodayIso } from '../storage';
import {
  AdaptiveSuggestion,
  AdaptiveSummary,
} from '../adaptiveEngine';
import { MediaItemWithUrl } from '../mediaStore';
import { MediaGalleryPanel } from './MediaGalleryPanel';

interface ReportViewProps {
  profile: UserProfile;
  sessions: WorkoutSession[];
  currentPlan: Exercise[];
  wellness: Record<string, WellnessEntry>;
  mediaItems: MediaItemWithUrl[];
  preferredPeriod: ReportPeriod;
  adaptiveSummary: AdaptiveSummary;
  onChangePeriod: (period: ReportPeriod) => void;
  onApplySuggestion: (suggestion: AdaptiveSuggestion) => void;
  onDismissSuggestion: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onPromoteExercise: (exerciseId: string, exerciseName: string) => void;
  onUploadMedia: (file: File, note: string) => Promise<void>;
  onDeleteMedia: (id: string) => Promise<void>;
  onNotify: (message: string) => void;
}

const STATUS_STYLE: Record<
  ExerciseProgressStatus,
  { className: string; shortLabel: string }
> = {
  PROGRESS: {
    className: 'text-[#1F6F5C] dark:text-[#43B398]',
    shortLabel: 'Готово к прогрессии',
  },
  HOLD: {
    className: 'text-[#55625D] dark:text-[#9BAFA7]',
    shortLabel: 'Удерживать объём',
  },
  REDUCE: {
    className: 'text-[#B3261E] dark:text-[#F07167]',
    shortLabel: 'Снизить нагрузку',
  },
  SKIPPED: {
    className: 'text-[#9A5B13] dark:text-[#E7A855]',
    shortLabel: 'Пропущено',
  },
};

const PERIODS: ReportPeriod[] = ['7', '14', '30', 'ALL'];

export const ReportView: React.FC<ReportViewProps> = ({
  profile,
  sessions,
  currentPlan,
  wellness,
  mediaItems,
  preferredPeriod,
  adaptiveSummary,
  onChangePeriod,
  onApplySuggestion,
  onDismissSuggestion,
  onDeleteSession,
  onPromoteExercise,
  onUploadMedia,
  onDeleteMedia,
  onNotify,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>(preferredPeriod);
  const [options, setOptions] = useState<ReportOptions>({
    includeProfile: true,
    includeBehavior: true,
    includeWellness: true,
    includeSessionLog: true,
    includeAgentPrompt: true,
  });
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const weekCount = useMemo(() => countSessionsLast7Days(sessions), [sessions]);
  const summary = useMemo(
    () => computeSummary(sessions, period, profile.painThreshold),
    [sessions, period, profile.painThreshold]
  );
  const reportText = useMemo(
    () =>
      generateReport(
        sessions,
        currentPlan,
        profile,
        period,
        options,
        new Date(),
        adaptiveSummary,
        wellness
      ),
    [sessions, currentPlan, profile, period, options, adaptiveSummary, wellness]
  );

  const promotable = useMemo(() => {
    return summary.exerciseStats.filter((stat) => {
      if (stat.statusKey !== 'PROGRESS') return false;
      const inPlan = currentPlan.find(
        (ex) => ex.id === stat.exerciseId || ex.name === stat.name
      );
      return inPlan && inPlan.phase === ExercisePhase.LFK;
    });
  }, [summary.exerciseStats, currentPlan]);

  const needingAttention = useMemo(
    () => summary.exerciseStats.filter((s) => s.statusKey === 'REDUCE'),
    [summary.exerciseStats]
  );

  const copyText = async (msg = 'Отчёт скопирован в буфер') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      onNotify(msg);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = reportText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        onNotify(msg);
      } catch {
        onNotify('Не удалось скопировать текст');
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const downloadTxt = () => {
    const fileName = `lfk_report_${getTodayIso()}.txt`;
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Сохранён файл ${fileName}`);
  };

  const shareReport = async () => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: 'Отчёт ЛФК',
          text: reportText,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await copyText('Поделиться недоступно — отчёт скопирован в буфер');
  };

  const toggleOption = (key: keyof ReportOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#16201C] dark:text-[#EBF2EF] sm:text-3xl">
            Отчёт и прогресс
          </h1>
          <p className="mt-1 text-sm text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
            {formatDateRu(summary.startDateIso)} –{' '}
            {formatDateRu(summary.endDateIso)}
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            цель недели: {weekCount} из {profile.weeklyGoal}
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            порог боли: {profile.painThreshold}/10
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={shareReport}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50 whitespace-nowrap shrink-0"
          >
            <Share2 className="h-4 w-4 text-[#55625D] dark:text-[#9BAFA7]" />
            Поделиться
          </button>
          <button
            type="button"
            onClick={() => copyText()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50 whitespace-nowrap shrink-0"
          >
            <Copy className="h-4 w-4 text-[#55625D] dark:text-[#9BAFA7]" />
            Копировать
          </button>
          <button
            type="button"
            onClick={downloadTxt}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6F5C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Сохранить .txt
          </button>
        </div>
      </div>

      {/* Period selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#17211E]"
          role="tablist"
          aria-label="Период отчёта"
        >
          {PERIODS.map((p) => {
            const active = period === p;
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setPeriod(p);
                  onChangePeriod(p);
                }}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#16201C] shadow-xs dark:bg-[#22302B] dark:text-[#EBF2EF]'
                    : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                }`}
              >
                {PERIOD_LABEL[p]}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Тренировок ({PERIOD_LABEL[period].toLowerCase()})
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
            {summary.sessions.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Средняя боль до → после
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
            {summary.sessions.length > 0
              ? `${summary.avgPainBefore.toFixed(1)} → ${summary.avgPainAfter.toFixed(1)}`
              : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Средняя усталость (RPE)
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
            {summary.sessions.length > 0
              ? `${summary.avgRpe.toFixed(1)} / 10`
              : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E]">
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Блоков ЛФК / Трен.
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#1F6F5C] dark:text-[#43B398]">
            {summary.lfkBlocksDone} / {summary.trainingBlocksDone}
          </p>
        </div>
      </div>

      {/* Media progress gallery */}
      <MediaGalleryPanel
        items={mediaItems}
        onUploadFile={onUploadMedia}
        onDeleteItem={onDeleteMedia}
      />

      {/* Adaptive behavior insights card */}
      <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
            Самонастройка по вашим действиям
          </h2>
          <span className="text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
            Локально на устройстве · событий: {adaptiveSummary.totalEvents}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Темп отметок
            </p>
            <p className="mt-0.5 font-semibold text-[#16201C] dark:text-[#EBF2EF] tabular-nums">
              {adaptiveSummary.paceLabel}
              {adaptiveSummary.avgSetIntervalSec !== null
                ? ` (~${adaptiveSummary.avgSetIntervalSec}с)`
                : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Время занятия
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
              {adaptiveSummary.avgSessionMin !== null
                ? `~${adaptiveSummary.avgSessionMin} мин`
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Любимый отдых
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
              {adaptiveSummary.topRestPreset !== null
                ? `${adaptiveSummary.topRestPreset} сек`
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Обычно занимаетесь
            </p>
            <p className="mt-0.5 font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              {adaptiveSummary.preferredTimeOfDay}
            </p>
          </div>
        </div>

        {adaptiveSummary.topKeywords.length > 0 && (
          <p className="mt-3 text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Частые темы в комментариях:{' '}
            <span className="font-medium text-[#16201C] dark:text-[#EBF2EF]">
              {adaptiveSummary.topKeywords
                .map((k) => `${k.word} (${k.count})`)
                .join(' · ')}
            </span>
          </p>
        )}

        {adaptiveSummary.suggestions.length > 0 ? (
          <div className="mt-4 space-y-2 border-t border-[#EDF1EF] pt-3 dark:border-[#263530]">
            {adaptiveSummary.suggestions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F4F7F6] px-3.5 py-2.5 dark:bg-[#0F1614]"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                    {s.title}
                  </p>
                  <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                    {s.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApplySuggestion(s)}
                    className="min-h-[36px] rounded-lg bg-[#1F6F5C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap"
                  >
                    {s.actionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissSuggestion(s.id)}
                    className="min-h-[36px] rounded-lg px-2.5 text-xs text-[#55625D] hover:bg-white hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF] whitespace-nowrap"
                  >
                    Скрыть
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 border-t border-[#EDF1EF] pt-3 text-xs text-[#55625D] dark:border-[#263530] dark:text-[#9BAFA7]">
            {adaptiveSummary.totalEvents < 5
              ? 'Позанимайтесь немного и сохраните пару записей — здесь появятся персональные предложения по кнопкам, отдыху и нагрузке.'
              : 'Сейчас интерфейс и план хорошо соответствуют вашему темпу.'}
          </p>
        )}
      </section>

      {/* Actionable next steps */}
      {(promotable.length > 0 || needingAttention.length > 0) && (
        <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
          <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
            Что делать дальше
          </h2>
          <div className="mt-3 space-y-2.5">
            {promotable.map((item) => (
              <div
                key={`promote-${item.name}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#1F6F5C]/7 px-3.5 py-3 dark:bg-[#43B398]/12"
              >
                <p className="text-sm text-[#16201C] dark:text-[#EBF2EF]">
                  <strong>{item.name}</strong> выполняется уверенно (боль до{' '}
                  {item.maxPain}/10) — можно перевести на этап «Тренировка».
                </p>
                <button
                  type="button"
                  onClick={() => onPromoteExercise(item.exerciseId, item.name)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1F6F5C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap shrink-0"
                >
                  Перевести в «Тренировка»
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {needingAttention.map((item) => (
              <div
                key={`reduce-${item.name}`}
                className="rounded-xl bg-[#B3261E]/7 px-3.5 py-3 text-sm text-[#7D1A14] dark:bg-[#B3261E]/22 dark:text-[#F5B0AB]"
              >
                <strong>{item.name}</strong>: макс. боль {item.maxPain}/10 (порог{' '}
                {profile.painThreshold}/10) — лучше снизить нагрузку или
                проконсультироваться с врачом.
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-6">
          {/* Pain trend SVG chart */}
          <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                Динамика боли и усталости
              </h2>
              <span className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                Шкала 0–10 · по занятиям
              </span>
            </div>

            {summary.sessions.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#55625D] dark:text-[#9BAFA7]">
                Сохраните хотя бы одну тренировку за выбранный период, чтобы
                увидеть график.
              </p>
            ) : (
              <PainTrendChart
                sessions={summary.sessions}
                painThreshold={profile.painThreshold}
              />
            )}
          </section>

          {/* Per-exercise status analysis */}
          <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Статус по упражнениям
            </h2>
            {summary.exerciseStats.length === 0 ? (
              <p className="mt-3 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                За выбранный период нет данных по упражнениям.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#EDF1EF] dark:divide-[#263530]">
                {summary.exerciseStats.map((stat) => {
                  const st = STATUS_STYLE[stat.statusKey];
                  return (
                    <div key={stat.name} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                          {stat.name}
                        </p>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${st.className}`}
                        >
                          {st.shortLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                        {PHASE_LABEL[stat.phase]}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        выполнено {stat.timesDone} раз
                        {stat.timesSkipped > 0
                          ? ` · пропущено ${stat.timesSkipped}`
                          : ''}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        объём {stat.avgCompletion.toFixed(0)}%
                        {stat.maxWeightKg > 0
                          ? ` · макс. вес ${stat.maxWeightKg} кг`
                          : ''}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        макс. боль {stat.maxPain}/10
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* History list */}
          <section className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              История тренировок ({sessions.length})
            </h2>

            {sessions.length === 0 ? (
              <p className="mt-3 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                История пока пуста. Все сохранённые занятия появятся здесь.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#EDF1EF] dark:divide-[#263530]">
                {sessions.map((s) => {
                  const expanded = expandedSessionId === s.id;
                  const confirming = confirmDeleteId === s.id;
                  return (
                    <div key={s.id} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId(expanded ? null : s.id)
                          }
                          className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        >
                          <span className="mt-0.5 text-[#55625D] dark:text-[#9BAFA7]">
                            {expanded ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                              {formatDateRu(s.dateIso)} · {s.timeIso}
                            </p>
                            <p className="mt-0.5 text-xs tabular-nums text-[#55625D] dark:text-[#9BAFA7]">
                              Боль: {s.generalPainBefore} → {s.generalPainAfter}
                              /10
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              RPE: {s.fatigueRpe}/10
                            </p>
                            {s.notes && (
                              <p className="mt-1 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                                {s.notes}
                              </p>
                            )}
                          </div>
                        </button>

                        {confirming ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSession(s.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[36px] rounded-lg bg-[#B3261E] px-2.5 text-xs font-semibold text-white hover:bg-[#931e18]"
                            >
                              Удалить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] rounded-lg border border-[#E0E7E4] px-2.5 text-xs text-[#55625D] hover:bg-[#F4F7F6] dark:border-[#263530] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            aria-label={`Удалить запись от ${formatDateRu(s.dateIso)}`}
                            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-[#55625D] transition-colors hover:bg-[#B3261E]/10 hover:text-[#B3261E] dark:text-[#9BAFA7] dark:hover:text-[#F07167]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {expanded && s.results.length > 0 && (
                        <ul className="mt-2.5 ml-6 space-y-1.5 border-t border-[#EDF1EF] pt-2.5 text-xs text-[#55625D] dark:border-[#263530] dark:text-[#9BAFA7]">
                          {s.results.map((r, idx) => {
                            const extra = [
                              r.weightKg ? `${r.weightKg} кг` : '',
                              r.actualReps ? `повт: ${r.actualReps}` : '',
                              r.durationSec ? `${r.durationSec} с` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ');
                            return (
                              <li
                                key={`${r.exerciseId}-${idx}`}
                                className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums"
                              >
                                <span className="font-medium text-[#16201C] dark:text-[#EBF2EF]">
                                  {r.exerciseName}
                                  <span className="ml-1.5 font-normal text-[#55625D] dark:text-[#9BAFA7]">
                                    ({PHASE_LABEL[r.phase]})
                                  </span>
                                </span>
                                <span>
                                  {r.skipped
                                    ? `пропущено${r.skipReason ? ` (${r.skipReason})` : ''}`
                                    : `${r.completedSets}/${r.targetSets} подх.${extra ? ` · ${extra}` : ''} · боль ${r.painLevel}/10`}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right column: customizable .txt preview */}
        <section className="space-y-3 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5 lg:sticky lg:top-20 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Предпросмотр .txt для агента
            </h2>
            <span className="font-mono text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
              lfk_report_{getTodayIso()}.txt
            </span>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {(
              [
                { key: 'includeProfile', label: 'Профиль и ограничения' },
                { key: 'includeWellness', label: 'Сон, стресс и скованность' },
                { key: 'includeBehavior', label: 'Темп и привычки' },
                { key: 'includeSessionLog', label: 'Лог по дням' },
                { key: 'includeAgentPrompt', label: 'Инструкция агенту' },
              ] as const
            ).map((opt) => {
              const checked = options[opt.key];
              return (
                <label
                  key={opt.key}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 py-1.5 text-[#16201C] select-none hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:bg-[#22302B]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOption(opt.key)}
                    className="h-3.5 w-3.5 accent-[#1F6F5C] dark:accent-[#43B398]"
                  />
                  <span>{opt.label}</span>
                </label>
              );
            })}
          </div>

          <pre className="max-h-[540px] overflow-auto rounded-xl bg-[#F4F7F6] p-4 font-mono text-[11.5px] leading-relaxed text-[#16201C] whitespace-pre-wrap break-words dark:bg-[#0F1614] dark:text-[#D9E5E0]">
            {reportText}
          </pre>
        </section>
      </div>
    </div>
  );
};

const PainTrendChart: React.FC<{
  sessions: WorkoutSession[];
  painThreshold: number;
}> = ({ sessions, painThreshold }) => {
  const w = 420;
  const h = 166;
  const padL = 24;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;

  const xFor = (i: number) =>
    sessions.length === 1
      ? padL + chartW / 2
      : padL + (i / (sessions.length - 1)) * chartW;
  const yFor = (val: number) =>
    padT + chartH - (Math.min(10, Math.max(0, val)) / 10) * chartH;

  const beforePoints = sessions
    .map((s, i) => `${xFor(i)},${yFor(s.generalPainBefore)}`)
    .join(' ');
  const afterPoints = sessions
    .map((s, i) => `${xFor(i)},${yFor(s.generalPainAfter)}`)
    .join(' ');
  const rpePoints = sessions
    .map((s, i) => `${xFor(i)},${yFor(s.fatigueRpe)}`)
    .join(' ');

  return (
    <div className="mt-4 space-y-2">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-auto w-full text-[#55625D] dark:text-[#9BAFA7]"
        role="img"
        aria-label="График боли до, боли после и усталости RPE"
      >
        {[0, 5, 10].map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={w - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          x2={w - padR}
          y1={yFor(painThreshold)}
          y2={yFor(painThreshold)}
          stroke="#D6493F"
          strokeOpacity="0.55"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {sessions.length > 1 && (
          <>
            <polyline
              fill="none"
              stroke="#C98A3A"
              strokeWidth="2"
              strokeDasharray="4 3"
              points={rpePoints}
            />
            <polyline
              fill="none"
              stroke="#8A9892"
              strokeWidth="2"
              points={beforePoints}
            />
            <polyline
              fill="none"
              stroke="#2FA086"
              strokeWidth="2.5"
              points={afterPoints}
            />
          </>
        )}

        {sessions.map((s, i) => {
          const x = xFor(i);
          return (
            <g key={s.id}>
              <circle
                cx={x}
                cy={yFor(s.fatigueRpe)}
                r="3.2"
                fill="#C98A3A"
              />
              <circle
                cx={x}
                cy={yFor(s.generalPainBefore)}
                r="3.5"
                fill="#8A9892"
              />
              <circle
                cx={x}
                cy={yFor(s.generalPainAfter)}
                r="4"
                fill="#2FA086"
              />
              <text
                x={x}
                y={h - 6}
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatDateShortRu(s.dateIso)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#55625D] dark:text-[#9BAFA7]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded bg-[#2FA086]" />
          Боль после
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded bg-[#8A9892]" />
          Боль до
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#C98A3A]" />
          Усталость (RPE)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 border-t border-dashed border-[#D6493F]/75" />
          Порог ({painThreshold})
        </span>
      </div>
    </div>
  );
};
