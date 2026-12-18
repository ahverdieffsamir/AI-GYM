import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Minus,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Exercise,
  ExerciseDraft,
  ExercisePhase,
  ExerciseResult,
  FOCUS_AREA_LABEL,
  PHASE_LABEL,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from '../types';
import { createId } from '../storage';
import {
  AdaptiveEvent,
  AdaptiveSuggestion,
} from '../adaptiveEngine';
import { findLibraryImage } from '../exerciseLibrary';
import { PainSlider } from './PainSlider';
import { RestTimer } from './RestTimer';
import { WellnessCard } from './WellnessCard';

interface WorkoutViewProps {
  profile: UserProfile;
  weekSessionsCount: number;
  exercises: Exercise[];
  dateIso: string;
  timeIso: string;
  painBefore: number;
  painAfter: number;
  fatigueRpe: number;
  sessionNotes: string;
  drafts: Record<string, ExerciseDraft>;
  wellnessEntry?: WellnessEntry;
  draftMediaCount: number;
  onSaveWellness: (entry: WellnessEntry) => void;
  onOpenGuidedPlayer: () => void;
  onUploadDraftMedia: (file: File, note: string) => Promise<void>;
  onChangeDateIso: (val: string) => void;
  onChangeTimeIso: (val: string) => void;
  onChangePainBefore: (val: number) => void;
  onChangePainAfter: (val: number) => void;
  onChangeFatigueRpe: (val: number) => void;
  onChangeSessionNotes: (val: string) => void;
  onUpdateDraft: (exerciseId: string, next: ExerciseDraft) => void;
  onQuickAddExercise: (exercise: Exercise) => void;
  onResetDraft: () => void;
  onSaveSession: (session: WorkoutSession) => void;
  onGoToPlan: () => void;
  onOpenProfile: () => void;
  compactCards?: boolean;
  largeControls?: boolean;
  topSuggestion?: AdaptiveSuggestion | null;
  onApplySuggestion?: (suggestion: AdaptiveSuggestion) => void;
  onDismissSuggestion?: (id: string) => void;
  onTrackEvent?: (event: Omit<AdaptiveEvent, 'ts'>) => void;
}

const EMPTY_DRAFT: ExerciseDraft = {
  completedSets: 0,
  actualReps: '',
  weightKg: '',
  durationSec: '',
  painLevel: 0,
  comment: '',
  skipped: false,
  skipReason: '',
};

const SKIP_REASONS = ['Дискомфорт', 'Нет времени', 'Усталость', 'Нет инвентаря'];

export const WorkoutView: React.FC<WorkoutViewProps> = ({
  profile,
  weekSessionsCount,
  exercises,
  dateIso,
  timeIso,
  painBefore,
  painAfter,
  fatigueRpe,
  sessionNotes,
  drafts,
  wellnessEntry,
  draftMediaCount,
  onSaveWellness,
  onOpenGuidedPlayer,
  onUploadDraftMedia,
  onChangeDateIso,
  onChangeTimeIso,
  onChangePainBefore,
  onChangePainAfter,
  onChangeFatigueRpe,
  onChangeSessionNotes,
  onUpdateDraft,
  onQuickAddExercise,
  onResetDraft,
  onSaveSession,
  onGoToPlan,
  onOpenProfile,
  compactCards = false,
  largeControls = false,
  topSuggestion = null,
  onApplySuggestion,
  onDismissSuggestion,
  onTrackEvent,
}) => {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickSets, setQuickSets] = useState('3');
  const [quickReps, setQuickReps] = useState('10 раз');
  const [quickPhase, setQuickPhase] = useState<ExercisePhase>(ExercisePhase.LFK);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  const activeExercises = exercises.filter((ex) => !drafts[ex.id]?.skipped);
  const skippedCount = exercises.length - activeExercises.length;

  const completedCount = activeExercises.filter((ex) => {
    const d = drafts[ex.id] ?? EMPTY_DRAFT;
    return ex.sets > 0 && d.completedSets >= ex.sets;
  }).length;

  const totalTargetSets = activeExercises.reduce((sum, ex) => sum + ex.sets, 0);
  const totalDoneSets = activeExercises.reduce(
    (sum, ex) => sum + (drafts[ex.id]?.completedSets ?? 0),
    0
  );
  const completionPct =
    totalTargetSets > 0
      ? Math.min(100, Math.round((totalDoneSets / totalTargetSets) * 100))
      : 0;

  const hasAnyProgress =
    totalDoneSets > 0 ||
    skippedCount > 0 ||
    painBefore > 0 ||
    painAfter > 0 ||
    sessionNotes.trim().length > 0;

  const painIncreased = painAfter >= painBefore + 2 && painAfter >= 3;
  const highPainAfter = painAfter >= profile.painThreshold;

  const handleSave = () => {
    if (exercises.length === 0) return;
    const results: ExerciseResult[] = exercises.map((ex) => {
      const d = drafts[ex.id] ?? EMPTY_DRAFT;
      const weightNum = d.weightKg ? parseFloat(d.weightKg.replace(',', '.')) : NaN;
      const durNum = d.durationSec ? parseInt(d.durationSec, 10) : NaN;
      return {
        exerciseId: ex.id,
        exerciseName: ex.name,
        phase: ex.phase,
        targetSets: ex.sets,
        targetReps: ex.repsOrDuration,
        completedSets: d.skipped ? 0 : d.completedSets,
        actualReps: !d.skipped && d.actualReps?.trim() ? d.actualReps.trim() : undefined,
        weightKg:
          !d.skipped && Number.isFinite(weightNum) && weightNum > 0
            ? weightNum
            : undefined,
        durationSec:
          !d.skipped && Number.isFinite(durNum) && durNum > 0
            ? durNum
            : undefined,
        painLevel: d.skipped ? 0 : d.painLevel,
        comment: d.comment.trim(),
        skipped: Boolean(d.skipped),
        skipReason: d.skipped ? d.skipReason?.trim() || undefined : undefined,
      };
    });

    onSaveSession({
      id: createId(),
      dateIso,
      timeIso,
      generalPainBefore: painBefore,
      generalPainAfter: painAfter,
      fatigueRpe,
      notes: sessionNotes.trim(),
      results,
    });
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const setsNum = parseInt(quickSets, 10);
    onQuickAddExercise({
      id: createId(),
      name: trimmed,
      phase: quickPhase,
      sets: Number.isFinite(setsNum) ? Math.max(1, Math.min(20, setsNum)) : 3,
      repsOrDuration: quickReps.trim() || '10 раз',
      notes: '',
      schedule: 'ANY',
      imageUrl: findLibraryImage(trimmed),
    });
    setQuickName('');
    setQuickSets('3');
    setQuickReps('10 раз');
    setShowQuickAdd(false);
  };

  const handleDraftMediaChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onUploadDraftMedia(file, `Тренировка ${dateIso}`);
    e.target.value = '';
  };

  const greetingTitle = profile.name.trim()
    ? `${profile.name.trim()}, занятие`
    : 'Тренировка';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Main column */}
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#16201C] dark:text-[#EBF2EF] sm:text-3xl">
              {greetingTitle}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
              <span>
                Цель недели: {weekSessionsCount} из {profile.weeklyGoal}
              </span>
              <span aria-hidden="true">·</span>
              <span>{FOCUS_AREA_LABEL[profile.focusArea]}</span>
              <span aria-hidden="true">·</span>
              <span>Порог боли: {profile.painThreshold}/10</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeExercises.length > 0 && (
              <button
                type="button"
                onClick={onOpenGuidedPlayer}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1F6F5C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] dark:hover:bg-[#5bc5aa] whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Пошаговый режим
              </button>
            )}
            {!profile.onboardingDone && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#1F6F5C]/30 bg-[#1F6F5C]/8 px-3.5 py-2 text-xs font-semibold text-[#1F6F5C] transition-colors hover:bg-[#1F6F5C]/15 dark:border-[#43B398]/35 dark:bg-[#43B398]/12 dark:text-[#43B398] whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Настроить под себя
              </button>
            )}
            {hasAnyProgress && (
              <button
                type="button"
                onClick={onResetDraft}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E0E7E4] bg-white px-3.5 py-2 text-xs font-medium text-[#55625D] transition-colors hover:bg-[#F8FAF9] hover:text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Сбросить
              </button>
            )}
          </div>
        </div>

        {/* Clear progress readout */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
            <span>
              Выполнено: {completedCount} из {activeExercises.length}
              {skippedCount > 0 ? ` · пропущено: ${skippedCount}` : ''}
            </span>
            <span>
              Подходов: {totalDoneSets} / {totalTargetSets} ({completionPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E0E7E4] dark:bg-[#263530]">
            <div
              className="h-full rounded-full bg-[#1F6F5C] transition-[width] duration-200 dark:bg-[#43B398]"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        {/* Daily Wellness Diary (Sleep, Stress, Morning Stiffness) */}
        <WellnessCard
          key={dateIso}
          dateIso={dateIso}
          entry={wellnessEntry}
          onSave={onSaveWellness}
        />

        {/* Mobile Step 1: Before workout + Rest timer */}
        <div className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5 lg:hidden">
          <p className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
            Шаг 1. Перед занятием
          </p>
          <PainSlider
            id="pain-before-mobile"
            label="Боль до занятия"
            value={painBefore}
            variant="pain"
            alertThreshold={profile.painThreshold}
            onChange={(val) => {
              onChangePainBefore(val);
              onTrackEvent?.({ type: 'PAIN_CHANGE', value: val });
            }}
          />
          <div className="border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <RestTimer
              defaultSeconds={profile.defaultRestSeconds}
              onTimerStart={(sec) =>
                onTrackEvent?.({ type: 'TIMER_START', value: sec })
              }
              onTimerAdjust={(delta) =>
                onTrackEvent?.({ type: 'TIMER_ADJUST', value: delta })
              }
            />
          </div>
        </div>

        {/* Single calm adaptive suggestion when detected */}
        {topSuggestion && onApplySuggestion && onDismissSuggestion && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1F6F5C]/25 bg-[#1F6F5C]/6 px-4 py-3 dark:border-[#43B398]/30 dark:bg-[#43B398]/10">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                {topSuggestion.title}
              </p>
              <p className="mt-0.5 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                {topSuggestion.reason}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onApplySuggestion(topSuggestion)}
                className="min-h-[38px] rounded-xl bg-[#1F6F5C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap"
              >
                {topSuggestion.actionLabel}
              </button>
              <button
                type="button"
                onClick={() => onDismissSuggestion(topSuggestion.id)}
                className="min-h-[38px] rounded-xl px-2.5 text-xs font-medium text-[#55625D] hover:bg-white hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF] whitespace-nowrap"
              >
                Скрыть
              </button>
            </div>
          </div>
        )}

        {/* Step 2 heading */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
            Шаг 2. Упражнения
          </p>
          <button
            type="button"
            onClick={() => setShowQuickAdd((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#1F6F5C] hover:bg-[#1F6F5C]/8 dark:text-[#43B398] dark:hover:bg-[#43B398]/12 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Добавить упражнение
          </button>
        </div>

        {showQuickAdd && (
          <form
            onSubmit={handleQuickAddSubmit}
            className="space-y-3 rounded-2xl border border-[#1F6F5C]/30 bg-white p-4 dark:border-[#43B398]/35 dark:bg-[#17211E]"
          >
            <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Быстро добавить в план и занятие
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                required
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="Название упражнения"
                className="min-h-[42px] rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398] sm:col-span-5"
              />
              <input
                type="number"
                min={1}
                max={20}
                value={quickSets}
                onChange={(e) => setQuickSets(e.target.value)}
                aria-label="Подходы"
                className="min-h-[42px] rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 font-mono text-sm tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398] sm:col-span-2"
              />
              <input
                type="text"
                value={quickReps}
                onChange={(e) => setQuickReps(e.target.value)}
                placeholder="10 раз / 30 сек"
                className="min-h-[42px] rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398] sm:col-span-3"
              />
              <select
                value={quickPhase}
                onChange={(e) => setQuickPhase(e.target.value as ExercisePhase)}
                aria-label="Этап"
                className="min-h-[42px] rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398] sm:col-span-2"
              >
                <option value={ExercisePhase.LFK}>ЛФК</option>
                <option value={ExercisePhase.TRAINING}>Тренировка</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="min-h-[38px] rounded-xl px-3.5 text-xs font-medium text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={!quickName.trim()}
                className="min-h-[38px] rounded-xl bg-[#1F6F5C] px-4 text-xs font-semibold text-white hover:bg-[#185849] disabled:opacity-50 dark:bg-[#43B398] dark:text-[#0F1614]"
              >
                Добавить
              </button>
            </div>
          </form>
        )}

        {exercises.length === 0 ? (
          <div className="rounded-2xl border border-[#E0E7E4] bg-white p-8 text-center dark:border-[#263530] dark:bg-[#17211E]">
            <p className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              В плане пока нет упражнений
            </p>
            <p className="mt-1.5 text-sm text-[#55625D] dark:text-[#9BAFA7]">
              Выберите готовый набор под вашу зону или добавьте упражнения на
              вкладке «План».
            </p>
            <button
              type="button"
              onClick={onGoToPlan}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1F6F5C] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              Открыть план
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {exercises.map((ex, index) => {
              const draft = drafts[ex.id] ?? EMPTY_DRAFT;
              const isSkipped = Boolean(draft.skipped);
              const isDone =
                !isSkipped && ex.sets > 0 && draft.completedSets >= ex.sets;
              const painAlert =
                !isSkipped && draft.painLevel >= profile.painThreshold;
              const thumbUrl = ex.imageUrl ?? findLibraryImage(ex.name);

              return (
                <article
                  key={ex.id}
                  className={`rounded-2xl border bg-white transition-colors dark:bg-[#17211E] ${
                    compactCards ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
                  } ${
                    isSkipped
                      ? 'border-[#E0E7E4] bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#131B18]'
                      : painAlert
                        ? 'border-[#B3261E]/45 dark:border-[#F07167]/50'
                        : isDone
                          ? 'border-[#1F6F5C]/45 dark:border-[#43B398]/50'
                          : 'border-[#E0E7E4] dark:border-[#263530]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {thumbUrl && !isSkipped && (
                        <img
                          src={thumbUrl}
                          alt={ex.name}
                          referrerPolicy="no-referrer"
                          className="hidden h-14 w-14 shrink-0 rounded-xl object-cover sm:block"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                          <span className="font-mono tabular-nums">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              ex.phase === 'TRAINING'
                                ? 'font-medium text-[#16201C] dark:text-[#EBF2EF]'
                                : 'font-medium text-[#1F6F5C] dark:text-[#43B398]'
                            }
                          >
                            {PHASE_LABEL[ex.phase]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Цель: {ex.sets} × {ex.repsOrDuration}
                            {ex.targetWeightKg ? ` · ${ex.targetWeightKg} кг` : ''}
                          </span>
                        </div>
                        <h2
                          className={`mt-1 text-base font-semibold sm:text-lg ${
                            isSkipped
                              ? 'text-[#6A7671] line-through dark:text-[#667B73]'
                              : 'text-[#16201C] dark:text-[#EBF2EF]'
                          }`}
                        >
                          {ex.name}
                        </h2>
                        {ex.notes && !isSkipped && (
                          <p className="mt-0.5 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                            {ex.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isDone && (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1F6F5C]/12 text-[#1F6F5C] dark:bg-[#43B398]/15 dark:text-[#43B398]">
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateDraft(ex.id, {
                            ...draft,
                            skipped: !isSkipped,
                          });
                          onTrackEvent?.({
                            type: isSkipped
                              ? 'UNSKIP_EXERCISE'
                              : 'SKIP_EXERCISE',
                            exerciseId: ex.id,
                          });
                        }}
                        title={
                          isSkipped
                            ? 'Вернуть упражнение'
                            : 'Пропустить сегодня'
                        }
                        className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          isSkipped
                            ? 'border border-[#E0E7E4] bg-white text-[#16201C] hover:bg-[#F0F4F2] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:bg-[#22302B]'
                            : 'text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]'
                        }`}
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        {isSkipped ? 'Вернуть' : 'Пропустить'}
                      </button>
                    </div>
                  </div>

                  {isSkipped ? (
                    <div className="mt-3 space-y-2 border-t border-[#E6ECE9] pt-3 dark:border-[#263530]">
                      <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                        Причина пропуска (попадёт в отчёт):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {SKIP_REASONS.map((reason) => {
                          const active = draft.skipReason === reason;
                          return (
                            <button
                              key={reason}
                              type="button"
                              onClick={() =>
                                onUpdateDraft(ex.id, {
                                  ...draft,
                                  skipReason: active ? '' : reason,
                                })
                              }
                              className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[#16201C] bg-[#16201C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                                  : 'border-[#E0E7E4] bg-white text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                              }`}
                            >
                              {reason}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Stepper row */}
                      <div
                        className={`flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1EF] dark:border-[#263530] ${
                          compactCards ? 'mt-3 pt-3' : 'mt-4 pt-4'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="mr-1 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                            Подходы
                          </span>
                          <button
                            type="button"
                            aria-label={`Уменьшить подходы для ${ex.name}`}
                            onClick={() => {
                              onUpdateDraft(ex.id, {
                                ...draft,
                                completedSets: Math.max(
                                  0,
                                  draft.completedSets - 1
                                ),
                              });
                              onTrackEvent?.({
                                type: 'SET_DEC',
                                exerciseId: ex.id,
                              });
                            }}
                            className={`flex items-center justify-center rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] transition-colors hover:bg-white active:scale-[0.96] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:bg-[#22302B] ${
                              largeControls
                                ? 'min-h-[52px] min-w-[52px]'
                                : 'min-h-[44px] min-w-[44px]'
                            }`}
                          >
                            <Minus className={largeControls ? 'h-5 w-5' : 'h-4 w-4'} />
                          </button>

                          <span className="min-w-[60px] text-center font-mono text-base font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                            {draft.completedSets} / {ex.sets}
                          </span>

                          <button
                            type="button"
                            aria-label={`Увеличить подходы для ${ex.name}`}
                            onClick={() => {
                              onUpdateDraft(ex.id, {
                                ...draft,
                                completedSets: Math.min(
                                  20,
                                  draft.completedSets + 1
                                ),
                              });
                              onTrackEvent?.({
                                type: 'SET_INC',
                                exerciseId: ex.id,
                              });
                            }}
                            className={`flex items-center justify-center rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] transition-colors hover:bg-white active:scale-[0.96] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:bg-[#22302B] ${
                              largeControls
                                ? 'min-h-[52px] min-w-[52px]'
                                : 'min-h-[44px] min-w-[44px]'
                            }`}
                          >
                            <Plus className={largeControls ? 'h-5 w-5' : 'h-4 w-4'} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onUpdateDraft(ex.id, {
                              ...draft,
                              completedSets: isDone ? 0 : ex.sets,
                            });
                            onTrackEvent?.({
                              type: isDone ? 'SET_DEC' : 'COMPLETE_ALL',
                              exerciseId: ex.id,
                            });
                          }}
                          className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                            largeControls ? 'min-h-[52px]' : 'min-h-[44px]'
                          } ${
                            isDone
                              ? 'bg-[#1F6F5C]/10 text-[#1F6F5C] hover:bg-[#1F6F5C]/15 dark:bg-[#43B398]/15 dark:text-[#43B398]'
                              : 'border border-[#E0E7E4] bg-white text-[#16201C] hover:border-[#1F6F5C]/40 hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50'
                          }`}
                        >
                          {isDone ? 'Выполнено' : 'Отметить всё'}
                        </button>
                      </div>

                      {/* Optional metrics: Weight, Actual reps, Duration */}
                      {!compactCards && (
                        <div className="mt-3 grid grid-cols-3 gap-2">
                          <div>
                            <label
                              htmlFor={`weight-${ex.id}`}
                              className="mb-1 block text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]"
                            >
                              Вес (кг)
                            </label>
                            <input
                              id={`weight-${ex.id}`}
                              type="number"
                              step="0.5"
                              min="0"
                              inputMode="decimal"
                              value={draft.weightKg ?? ''}
                              onChange={(e) =>
                                onUpdateDraft(ex.id, {
                                  ...draft,
                                  weightKg: e.target.value,
                                })
                              }
                              placeholder={ex.targetWeightKg ? String(ex.targetWeightKg) : '0'}
                              className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 font-mono text-xs tabular-nums text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`reps-${ex.id}`}
                              className="mb-1 block text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]"
                            >
                              Факт. повторы
                            </label>
                            <input
                              id={`reps-${ex.id}`}
                              type="text"
                              value={draft.actualReps ?? ''}
                              onChange={(e) =>
                                onUpdateDraft(ex.id, {
                                  ...draft,
                                  actualReps: e.target.value,
                                })
                              }
                              placeholder={ex.repsOrDuration}
                              className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 text-xs text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`dur-${ex.id}`}
                              className="mb-1 block text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]"
                            >
                              Время (сек)
                            </label>
                            <input
                              id={`dur-${ex.id}`}
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={draft.durationSec ?? ''}
                              onChange={(e) =>
                                onUpdateDraft(ex.id, {
                                  ...draft,
                                  durationSec: e.target.value,
                                })
                              }
                              placeholder="—"
                              className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 font-mono text-xs tabular-nums text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
                            />
                          </div>
                        </div>
                      )}

                      {/* Pain & comment */}
                      {(!compactCards || draft.painLevel > 0 || draft.comment) && (
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
                          <PainSlider
                            id={`pain-${ex.id}`}
                            label="Боль в упражнении"
                            value={draft.painLevel}
                            variant="pain"
                            alertThreshold={profile.painThreshold}
                            onChange={(painLevel) => {
                              onUpdateDraft(ex.id, { ...draft, painLevel });
                              onTrackEvent?.({
                                type: 'PAIN_CHANGE',
                                value: painLevel,
                                exerciseId: ex.id,
                              });
                            }}
                          />
                          <div>
                            <label
                              htmlFor={`comment-${ex.id}`}
                              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
                            >
                              Комментарий (ощущения, амплитуда)
                            </label>
                            <input
                              id={`comment-${ex.id}`}
                              type="text"
                              value={draft.comment}
                              onChange={(e) =>
                                onUpdateDraft(ex.id, {
                                  ...draft,
                                  comment: e.target.value,
                                })
                              }
                              onBlur={() => {
                                if (draft.comment.trim()) {
                                  onTrackEvent?.({
                                    type: 'COMMENT_EDIT',
                                    exerciseId: ex.id,
                                  });
                                }
                              }}
                              placeholder="Например: стало легче, чем на прошлой неделе"
                              className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 text-sm text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
                            />
                          </div>
                        </div>
                      )}

                      {painAlert && (
                        <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#B3261E]/8 px-3 py-2.5 text-xs text-[#8D1E17] dark:bg-[#B3261E]/22 dark:text-[#F5B0AB]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            Боль достигла вашего порога ({profile.painThreshold}
                            /10). Снизьте амплитуду или пропустите упражнение —
                            в отчёте оно отметится для пересмотра.
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Right sticky summary sidebar */}
      <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
        <div className="hidden space-y-5 rounded-2xl border border-[#E0E7E4] bg-white p-5 dark:border-[#263530] dark:bg-[#17211E] lg:block">
          <p className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
            Шаг 1. Перед занятием
          </p>
          <PainSlider
            id="pain-before-desktop"
            label="Боль до занятия"
            value={painBefore}
            variant="pain"
            alertThreshold={profile.painThreshold}
            onChange={(val) => {
              onChangePainBefore(val);
              onTrackEvent?.({ type: 'PAIN_CHANGE', value: val });
            }}
          />
          <div className="border-t border-[#EDF1EF] pt-5 dark:border-[#263530]">
            <RestTimer
              defaultSeconds={profile.defaultRestSeconds}
              onTimerStart={(sec) =>
                onTrackEvent?.({ type: 'TIMER_START', value: sec })
              }
              onTimerAdjust={(delta) =>
                onTrackEvent?.({ type: 'TIMER_ADJUST', value: delta })
              }
            />
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
          <div>
            <p className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
              Шаг 3. Итоги и сохранение
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Как прошло занятие?
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="session-date"
                className="mb-1 block text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Дата
              </label>
              <input
                id="session-date"
                type="date"
                value={dateIso}
                onChange={(e) => onChangeDateIso(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 font-mono text-xs tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
              />
            </div>
            <div>
              <label
                htmlFor="session-time"
                className="mb-1 block text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Время
              </label>
              <input
                id="session-time"
                type="time"
                value={timeIso}
                onChange={(e) => onChangeTimeIso(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 font-mono text-xs tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
              />
            </div>
          </div>

          <PainSlider
            id="pain-after"
            label="Боль после занятия"
            value={painAfter}
            variant="pain"
            alertThreshold={profile.painThreshold}
            onChange={onChangePainAfter}
          />

          <PainSlider
            id="fatigue-rpe"
            label="Усталость (RPE)"
            value={fatigueRpe}
            min={1}
            max={10}
            variant="rpe"
            onChange={onChangeFatigueRpe}
          />

          {(highPainAfter || painIncreased) && (
            <div className="flex items-start gap-2 rounded-xl bg-[#B3261E]/8 px-3 py-2.5 text-xs text-[#8D1E17] dark:bg-[#B3261E]/22 dark:text-[#F5B0AB]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {highPainAfter
                  ? `Боль после занятия выше вашего порога (${profile.painThreshold}/10).`
                  : `Боль выросла после занятия (${painBefore} → ${painAfter}/10).`}{' '}
                Запишите причину в заметке — это поможет скорректировать план.
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="session-notes"
              className="mb-1.5 block text-sm font-medium text-[#16201C] dark:text-[#EBF2EF]"
            >
              Общая заметка
            </label>
            <textarea
              id="session-notes"
              rows={2}
              value={sessionNotes}
              onChange={(e) => onChangeSessionNotes(e.target.value)}
              placeholder="Разминка, самочувствие после..."
              className="w-full resize-none rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 text-sm text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
            />
          </div>

          <div>
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleDraftMediaChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-xs font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50"
            >
              <Camera className="h-4 w-4 text-[#1F6F5C] dark:text-[#43B398]" />
              {draftMediaCount > 0
                ? `Прикреплено файлов: ${draftMediaCount} (+ ещё)`
                : 'Прикрепить фото или видео техники'}
            </button>
          </div>

          <button
            type="button"
            disabled={exercises.length === 0}
            onClick={handleSave}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1F6F5C] px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-[#185849] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#43B398] dark:text-[#0F1614] dark:hover:bg-[#5bc5aa]"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
            Сохранить тренировку
          </button>
        </div>
      </aside>
    </div>
  );
};
