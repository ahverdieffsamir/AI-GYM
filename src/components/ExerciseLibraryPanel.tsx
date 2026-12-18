import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, Search, X } from 'lucide-react';
import {
  Exercise,
  FOCUS_AREA_LABEL,
  FocusArea,
  PHASE_LABEL,
} from '../types';
import { EXERCISE_LIBRARY, LibraryExercise } from '../exerciseLibrary';
import { createId } from '../storage';

interface ExerciseLibraryPanelProps {
  onAddExercise: (exercise: Exercise) => void;
}

type ZoneFilter = 'ALL' | FocusArea;

const ZONES: { key: ZoneFilter; label: string }[] = [
  { key: 'ALL', label: 'Все зоны' },
  { key: 'LOWER_BACK', label: 'Поясница' },
  { key: 'NECK_SHOULDERS', label: 'Шея' },
  { key: 'KNEE', label: 'Колено' },
  { key: 'SHOULDER', label: 'Плечо' },
  { key: 'GENERAL', label: 'Общие' },
];

export const ExerciseLibraryPanel: React.FC<ExerciseLibraryPanelProps> = ({
  onAddExercise,
}) => {
  const [zone, setZone] = useState<ZoneFilter>('ALL');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LibraryExercise | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXERCISE_LIBRARY.filter((item) => {
      if (zone !== 'ALL' && item.zone !== zone) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.shortDesc.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [zone, query]);

  const handleAdd = (lib: LibraryExercise) => {
    onAddExercise({
      id: createId(),
      name: lib.name,
      phase: lib.phase,
      sets: lib.defaultSets,
      repsOrDuration: lib.defaultReps,
      targetWeightKg: lib.defaultWeightKg,
      notes: lib.shortDesc,
      schedule: 'ANY',
      focusArea: lib.zone,
      imageUrl: lib.imageUrl,
    });
    setSelected(null);
  };

  return (
    <div className="space-y-4">
      {/* Search & zone filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A7671] dark:text-[#869B92]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск упражнения..."
            className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-white pl-9 pr-3 text-sm text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:outline-none dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ZONES.map((z) => {
            const active = zone === z.key;
            return (
              <button
                key={z.key}
                type="button"
                onClick={() => setZone(z.key)}
                className={`min-h-[36px] rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1F6F5C] text-white dark:bg-[#43B398] dark:text-[#0F1614]'
                    : 'border border-[#E0E7E4] bg-white text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E0E7E4] bg-white p-8 text-center text-sm text-[#55625D] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7]">
          По вашему запросу ничего не найдено.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E0E7E4] bg-white dark:border-[#263530] dark:bg-[#17211E]"
            >
              <button
                type="button"
                onClick={() => setSelected(item)}
                className="block w-full text-left"
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#EBF2EF] to-[#DCE7E2] px-4 text-center dark:from-[#1B2A25] dark:to-[#131E1A]">
                    <Dumbbell className="h-8 w-8 text-[#1F6F5C]/70 dark:text-[#43B398]/70" />
                    <span className="text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                      {FOCUS_AREA_LABEL[item.zone]}
                    </span>
                  </div>
                )}
              </button>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                    {PHASE_LABEL[item.phase]}
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    {item.difficulty}
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums">
                      {item.defaultSets} × {item.defaultReps}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="mt-1 block text-left text-base font-semibold text-[#16201C] hover:text-[#1F6F5C] dark:text-[#EBF2EF] dark:hover:text-[#43B398]"
                  >
                    {item.name}
                  </button>
                  <p className="mt-1 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                    {item.shortDesc}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EDF1EF] pt-3 dark:border-[#263530]">
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="min-h-[38px] rounded-lg px-2 text-xs font-medium text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
                  >
                    Техника
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdd(item)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#1F6F5C] px-3 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />В план
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Detail modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1614]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lib-detail-title"
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white dark:bg-[#17211E] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EDF1EF] px-5 py-3.5 dark:border-[#263530]">
              <h2
                id="lib-detail-title"
                className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
              >
                {selected.name}
              </h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Закрыть"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {selected.imageUrl && (
                <img
                  src={selected.imageUrl}
                  alt={selected.name}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full rounded-xl object-cover"
                />
              )}

              <p className="text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                {FOCUS_AREA_LABEL[selected.zone]} · {PHASE_LABEL[selected.phase]}{' '}
                · {selected.difficulty} · {selected.defaultSets} ×{' '}
                {selected.defaultReps}
              </p>

              <div>
                <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                  Пошаговая техника
                </h3>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-[#16201C] dark:text-[#D9E5E0]">
                  {selected.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                  Дыхание
                </h3>
                <p className="mt-1 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                  {selected.breathing}
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#B3261E] dark:text-[#F07167]">
                  Частые ошибки
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                  {selected.mistakes.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-[#EDF1EF] px-5 py-3.5 dark:border-[#263530]">
              <button
                type="button"
                onClick={() => handleAdd(selected)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1F6F5C] text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
              >
                <Plus className="h-4 w-4" />
                Добавить в мой план
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
