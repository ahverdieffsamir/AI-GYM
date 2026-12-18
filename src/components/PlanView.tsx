import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Exercise,
  ExercisePhase,
  ExerciseSchedule,
  PHASE_LABEL,
  SCHEDULE_LABEL,
} from '../types';
import { createId, parsePlanFromText } from '../storage';
import { PLAN_TEMPLATES, PlanTemplate } from '../templates';
import { findLibraryImage } from '../exerciseLibrary';
import { ExerciseLibraryPanel } from './ExerciseLibraryPanel';

interface PlanViewProps {
  exercises: Exercise[];
  onSaveExercise: (exercise: Exercise) => void;
  onDeleteExercise: (id: string) => void;
  onDuplicateExercise: (exercise: Exercise) => void;
  onIncrementSets: (exercise: Exercise) => void;
  onTogglePhase: (exercise: Exercise) => void;
  onMoveExercise: (id: string, direction: 'up' | 'down') => void;
  onReplacePlan: (next: Exercise[]) => void;
  onAppendPlan: (items: Exercise[]) => void;
  onApplyTemplate: (template: PlanTemplate, mode: 'replace' | 'append') => void;
  canRollback?: boolean;
  rollbackCount?: number;
  onRollbackPlan?: () => void;
}

type PhaseFilter = 'ALL' | ExercisePhase;
type PlanSubView = 'PLAN' | 'LIBRARY';

const SCHEDULE_OPTIONS: ExerciseSchedule[] = [
  'ANY',
  'DAILY',
  'MWF',
  'TTS',
  'BY_FEEL',
];

export const PlanView: React.FC<PlanViewProps> = ({
  exercises,
  onSaveExercise,
  onDeleteExercise,
  onDuplicateExercise,
  onIncrementSets,
  onTogglePhase,
  onMoveExercise,
  onReplacePlan,
  onAppendPlan,
  onApplyTemplate,
  canRollback = false,
  rollbackCount = 0,
  onRollbackPlan,
}) => {
  const [subView, setSubView] = useState<PlanSubView>('PLAN');
  const [filter, setFilter] = useState<PhaseFilter>('ALL');
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const lfkCount = exercises.filter((e) => e.phase === ExercisePhase.LFK).length;
  const trainingCount = exercises.filter(
    (e) => e.phase === ExercisePhase.TRAINING
  ).length;

  const filtered = useMemo(() => {
    if (filter === 'ALL') return exercises;
    return exercises.filter((e) => e.phase === filter);
  }, [exercises, filter]);

  const openNew = () => {
    setEditing(null);
    setShowEditor(true);
  };

  const openEdit = (ex: Exercise) => {
    setEditing(ex);
    setShowEditor(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#16201C] dark:text-[#EBF2EF] sm:text-3xl">
            План и библиотека
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#55625D] dark:text-[#9BAFA7]">
            Переводите упражнения из «ЛФК» в «Тренировка», задавайте рабочий вес
            или выбирайте упражнения с описанием техники и фото.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRollback && onRollbackPlan && (
            <button
              type="button"
              onClick={onRollbackPlan}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1F6F5C]/35 bg-[#1F6F5C]/8 px-4 py-2 text-sm font-medium text-[#1F6F5C] transition-colors hover:bg-[#1F6F5C]/15 dark:border-[#43B398]/40 dark:bg-[#43B398]/12 dark:text-[#43B398] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              {rollbackCount > 1 ? `Откатить (${rollbackCount})` : 'Откатить'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTemplates(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50 whitespace-nowrap shrink-0"
          >
            <Layers className="h-4 w-4 text-[#55625D] dark:text-[#9BAFA7]" />
            Наборы
          </button>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 text-[#55625D] dark:text-[#9BAFA7]" />
            Импорт .txt
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6F5C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Добавить
          </button>
        </div>
      </div>

      {/* Subview switcher: Мой план | Библиотека */}
      <div
        className="inline-flex items-center gap-1 rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#17211E]"
        role="tablist"
        aria-label="Режим плана"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'PLAN'}
          onClick={() => setSubView('PLAN')}
          className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            subView === 'PLAN'
              ? 'bg-white text-[#16201C] shadow-xs dark:bg-[#22302B] dark:text-[#EBF2EF]'
              : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
          }`}
        >
          Мой план ({exercises.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'LIBRARY'}
          onClick={() => setSubView('LIBRARY')}
          className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            subView === 'LIBRARY'
              ? 'bg-white text-[#16201C] shadow-xs dark:bg-[#22302B] dark:text-[#EBF2EF]'
              : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
          }`}
        >
          Библиотека упражнений
        </button>
      </div>

      {subView === 'LIBRARY' ? (
        <ExerciseLibraryPanel onAddExercise={onSaveExercise} />
      ) : (
        <>
          {/* Overview strip + phase filter */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:flex-row sm:items-center sm:p-5">
            <div className="grid grid-cols-3 gap-6 sm:flex sm:items-center sm:gap-8">
              <div>
                <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">Всего</p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                  {exercises.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">ЛФК</p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#1F6F5C] dark:text-[#43B398]">
                  {lfkCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                  Тренировка
                </p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                  {trainingCount}
                </p>
              </div>
            </div>

            <div
              className="inline-flex items-center gap-1 rounded-xl bg-[#F0F4F2] p-1 self-start dark:bg-[#0F1614] sm:self-auto"
              role="tablist"
              aria-label="Фильтр по этапу"
            >
              {(
                [
                  { key: 'ALL', label: 'Все' },
                  { key: ExercisePhase.LFK, label: 'ЛФК' },
                  { key: ExercisePhase.TRAINING, label: 'Тренировка' },
                ] as const
              ).map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#16201C] shadow-xs dark:bg-[#22302B] dark:text-[#EBF2EF]'
                        : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exercise list */}
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#E0E7E4] bg-white p-8 text-center dark:border-[#263530] dark:bg-[#17211E]">
              <p className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                {exercises.length === 0
                  ? 'Список упражнений пуст'
                  : 'В этом разделе пока нет упражнений'}
              </p>
              <p className="mt-1.5 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                {exercises.length === 0
                  ? 'Добавьте первое упражнение, выберите набор или загляните в библиотеку.'
                  : 'Переключите фильтр на «Все» или измените этап нужного упражнения.'}
              </p>
              {exercises.length === 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={openNew}
                    className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
                  >
                    Добавить упражнение
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubView('LIBRARY')}
                    className="min-h-[44px] rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] hover:bg-[#F8FAF9] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
                  >
                    Открыть библиотеку
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filtered.map((ex) => {
                const globalIndex = exercises.findIndex((i) => i.id === ex.id);
                const isConfirming = confirmDeleteId === ex.id;
                const schedule = ex.schedule ?? 'ANY';
                const thumbUrl = ex.imageUrl ?? findLibraryImage(ex.name);

                return (
                  <article
                    key={ex.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt={ex.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 shrink-0 rounded-xl object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                            <span className="font-mono">
                              {String(globalIndex + 1).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {ex.sets} × {ex.repsOrDuration}
                            </span>
                            {ex.targetWeightKg && ex.targetWeightKg > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{ex.targetWeightKg} кг</span>
                              </>
                            )}
                            {schedule !== 'ANY' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{SCHEDULE_LABEL[schedule]}</span>
                              </>
                            )}
                          </div>
                          <h2 className="mt-1 text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                            {ex.name}
                          </h2>
                          {ex.notes && (
                            <p className="mt-1 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                              {ex.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Interactive phase toggle control */}
                      <button
                        type="button"
                        onClick={() => onTogglePhase(ex)}
                        title="Нажмите, чтобы переключить этап ЛФК / Тренировка"
                        className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          ex.phase === ExercisePhase.TRAINING
                            ? 'border-[#16201C] bg-[#16201C] text-white hover:bg-[#2a3631] dark:border-[#EBF2EF] dark:bg-[#EBF2EF] dark:text-[#0F1614]'
                            : 'border-[#1F6F5C]/30 bg-[#1F6F5C]/8 text-[#1F6F5C] hover:bg-[#1F6F5C]/15 dark:border-[#43B398]/35 dark:bg-[#43B398]/15 dark:text-[#43B398]'
                        }`}
                      >
                        {PHASE_LABEL[ex.phase]}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1EF] pt-3 dark:border-[#263530]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={globalIndex <= 0}
                          onClick={() => onMoveExercise(ex.id, 'up')}
                          aria-label="Переместить выше"
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#55625D] transition-colors hover:bg-[#F4F7F6] hover:text-[#16201C] disabled:opacity-30 dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={globalIndex === exercises.length - 1}
                          onClick={() => onMoveExercise(ex.id, 'down')}
                          aria-label="Переместить ниже"
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#55625D] transition-colors hover:bg-[#F4F7F6] hover:text-[#16201C] disabled:opacity-30 dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={ex.sets >= 20}
                          onClick={() => onIncrementSets(ex)}
                          title="Добавить 1 подход"
                          className="ml-1 min-h-[34px] rounded-lg border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 text-xs font-medium text-[#55625D] hover:bg-white hover:text-[#16201C] disabled:opacity-35 dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF] whitespace-nowrap"
                        >
                          +1 подх.
                        </button>
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteExercise(ex.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[38px] rounded-xl bg-[#B3261E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#931e18] whitespace-nowrap"
                          >
                            Удалить
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] rounded-xl border border-[#E0E7E4] px-3 py-1.5 text-xs font-medium text-[#55625D] hover:bg-[#F4F7F6] dark:border-[#263530] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] whitespace-nowrap"
                          >
                            Отмена
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onDuplicateExercise(ex)}
                            aria-label={`Дублировать ${ex.name}`}
                            title="Дублировать"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#55625D] transition-colors hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(ex)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-[#16201C] transition-colors hover:bg-[#F4F7F6] dark:text-[#EBF2EF] dark:hover:bg-[#22302B] whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#55625D] dark:text-[#9BAFA7]" />
                            Изменить
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ex.id)}
                            aria-label={`Удалить ${ex.name}`}
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#B3261E] transition-colors hover:bg-[#B3261E]/10 dark:text-[#F07167]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {showEditor && (
        <ExerciseModal
          initial={editing}
          onClose={() => setShowEditor(false)}
          onSave={(ex) => {
            onSaveExercise(ex);
            setShowEditor(false);
          }}
        />
      )}

      {showImport && (
        <ImportPlanModal
          onClose={() => setShowImport(false)}
          onReplace={(items) => {
            onReplacePlan(items);
            setShowImport(false);
          }}
          onAppend={(items) => {
            onAppendPlan(items);
            setShowImport(false);
          }}
        />
      )}

      {showTemplates && (
        <TemplatesModal
          onClose={() => setShowTemplates(false)}
          onApply={(template, mode) => {
            onApplyTemplate(template, mode);
            setShowTemplates(false);
          }}
        />
      )}
    </div>
  );
};

interface ExerciseModalProps {
  initial: Exercise | null;
  onClose: () => void;
  onSave: (ex: Exercise) => void;
}

const ExerciseModal: React.FC<ExerciseModalProps> = ({
  initial,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [phase, setPhase] = useState<ExercisePhase>(
    initial?.phase ?? ExercisePhase.LFK
  );
  const [setsText, setSetsText] = useState(String(initial?.sets ?? 3));
  const [reps, setReps] = useState(initial?.repsOrDuration ?? '10 раз');
  const [weightText, setWeightText] = useState(
    initial?.targetWeightKg ? String(initial.targetWeightKg) : ''
  );
  const [schedule, setSchedule] = useState<ExerciseSchedule>(
    initial?.schedule ?? 'ANY'
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const setsNum = parseInt(setsText, 10);
    const sets = Number.isFinite(setsNum)
      ? Math.max(1, Math.min(20, setsNum))
      : 3;
    const wNum = weightText ? parseFloat(weightText.replace(',', '.')) : NaN;

    onSave({
      id: initial?.id ?? createId(),
      name: trimmedName,
      phase,
      sets,
      repsOrDuration: reps.trim() || '10 раз',
      targetWeightKg: Number.isFinite(wNum) && wNum > 0 ? wNum : undefined,
      schedule,
      notes: notes.trim(),
      focusArea: initial?.focusArea,
      imageUrl: initial?.imageUrl ?? findLibraryImage(trimmedName),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1614]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-modal-title"
        className="w-full max-w-lg rounded-t-3xl bg-white p-5 pb-8 dark:bg-[#17211E] sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2
            id="exercise-modal-title"
            className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
          >
            {initial ? 'Редактировать упражнение' : 'Новое упражнение'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="ex-name"
              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
            >
              Название
            </label>
            <input
              id="ex-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Ягодичный мостик"
              className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
              Этап
            </span>
            <div className="grid grid-cols-2 gap-2">
              {([ExercisePhase.LFK, ExercisePhase.TRAINING] as const).map(
                (item) => {
                  const active = phase === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPhase(item)}
                      className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                        active
                          ? item === ExercisePhase.TRAINING
                            ? 'border-[#16201C] bg-[#16201C] text-white dark:border-[#EBF2EF] dark:bg-[#EBF2EF] dark:text-[#0F1614]'
                            : 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                          : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                      }`}
                    >
                      {PHASE_LABEL[item]}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="ex-sets"
                className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Подходы
              </label>
              <input
                id="ex-sets"
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={setsText}
                onChange={(e) => setSetsText(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 font-mono text-sm tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
              />
            </div>
            <div>
              <label
                htmlFor="ex-reps"
                className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Повторы / время
              </label>
              <input
                id="ex-reps"
                type="text"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                placeholder="10 раз / 45 сек"
                className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
              />
            </div>
            <div>
              <label
                htmlFor="ex-weight"
                className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                Вес (кг)
              </label>
              <input
                id="ex-weight"
                type="number"
                step="0.5"
                min="0"
                inputMode="decimal"
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
                placeholder="Свой вес"
                className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 font-mono text-sm tabular-nums text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ex-schedule"
              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
            >
              График (опционально)
            </label>
            <select
              id="ex-schedule"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value as ExerciseSchedule)}
              className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
            >
              {SCHEDULE_OPTIONS.map((key) => (
                <option key={key} value={key}>
                  {SCHEDULE_LABEL[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ex-notes"
              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
            >
              Подсказка по технике
            </label>
            <textarea
              id="ex-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Дыхание, пауза, ограничение амплитуды..."
              className="w-full resize-none rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#185849] disabled:opacity-50 dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              Сохранить
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface TemplatesModalProps {
  onClose: () => void;
  onApply: (template: PlanTemplate, mode: 'replace' | 'append') => void;
}

const TemplatesModal: React.FC<TemplatesModalProps> = ({
  onClose,
  onApply,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1614]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="templates-modal-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white dark:bg-[#17211E] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#EDF1EF] px-5 py-4 dark:border-[#263530] sm:px-6">
          <div>
            <h2
              id="templates-modal-title"
              className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
            >
              Готовые наборы упражнений
            </h2>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Замените текущий план или добавьте комплекс в конец списка.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-[#EDF1EF] overflow-y-auto px-5 py-2 dark:divide-[#263530] sm:px-6">
          {PLAN_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                  {tpl.title}
                </p>
                <p className="mt-0.5 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                  {tpl.description}
                </p>
                <p className="mt-1 text-xs text-[#6A7671] dark:text-[#869B92] tabular-nums">
                  {tpl.exercises.length} упр.:{' '}
                  {tpl.exercises.map((e) => e.name).join(', ')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onApply(tpl, 'append')}
                  className="min-h-[40px] rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-xs font-medium text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] whitespace-nowrap"
                >
                  Добавить
                </button>
                <button
                  type="button"
                  onClick={() => onApply(tpl, 'replace')}
                  className="min-h-[40px] rounded-xl bg-[#1F6F5C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap"
                >
                  Заменить
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface ImportPlanModalProps {
  onClose: () => void;
  onReplace: (items: Exercise[]) => void;
  onAppend: (items: Exercise[]) => void;
}

const EXAMPLE_PLAN = `Кошка–корова | ЛФК | 2 | 12 раз | Плавно в такт дыханию
Ягодичный мостик | Тренировка | 3 | 15 раз | Пауза 2 сек наверху
Птица–собака | ЛФК | 3 | 10 раз на сторону | Поясница нейтральна`;

const ImportPlanModal: React.FC<ImportPlanModalProps> = ({
  onClose,
  onReplace,
  onAppend,
}) => {
  const [text, setText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => parsePlanFromText(text), [text]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setText(content);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1614]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        className="w-full max-w-xl rounded-t-3xl bg-white p-5 pb-8 dark:bg-[#17211E] sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            id="import-modal-title"
            className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
          >
            Импорт плана из .txt
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-sm text-[#55625D] dark:text-[#9BAFA7]">
          Вставьте ответ от агента или загрузите файл{' '}
          <span className="font-mono text-xs text-[#16201C] dark:text-[#EBF2EF]">
            .txt
          </span>
          . Формат строки:
        </p>
        <p className="mt-1 font-mono text-xs text-[#1F6F5C] dark:text-[#43B398]">
          Название | ЛФК/Тренировка | Подходы | Повторы/время | Подсказка
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,text/plain"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-1.5 text-xs font-medium text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
          >
            <Upload className="h-3.5 w-3.5" />
            Выбрать файл .txt
          </button>
          <button
            type="button"
            onClick={() => setText(EXAMPLE_PLAN)}
            className="inline-flex min-h-[40px] items-center rounded-xl px-3 py-1.5 text-xs font-medium text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]"
          >
            Подставить пример
          </button>
        </div>

        <textarea
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Вставьте строки с разделителем | ..."
          className="mt-3 w-full resize-none rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] p-3 font-mono text-xs leading-relaxed text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
        />

        <div className="mt-2 flex items-center justify-between text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
          <span>
            Распознано упражнений:{' '}
            <strong className="font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              {preview.length}
            </strong>
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={preview.length === 0}
            onClick={() => onAppend(preview)}
            className="min-h-[44px] rounded-xl border border-[#E0E7E4] bg-white px-4 py-2 text-sm font-medium text-[#16201C] hover:bg-[#F8FAF9] disabled:opacity-45 dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
          >
            Добавить к плану
          </button>
          <button
            type="button"
            disabled={preview.length === 0}
            onClick={() => onReplace(preview)}
            className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#185849] disabled:opacity-45 dark:bg-[#43B398] dark:text-[#0F1614]"
          >
            Заменить план
          </button>
        </div>
      </div>
    </div>
  );
};
