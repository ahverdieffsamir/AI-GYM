import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Moon } from 'lucide-react';
import { WellnessEntry } from '../types';

interface WellnessCardProps {
  dateIso: string;
  entry: WellnessEntry | undefined;
  onSave: (entry: WellnessEntry) => void;
}

export const WellnessCard: React.FC<WellnessCardProps> = ({
  dateIso,
  entry,
  onSave,
}) => {
  const [open, setOpen] = useState(false);
  const [sleepHours, setSleepHours] = useState(entry?.sleepHours ?? 7.5);
  const [sleepQuality, setSleepQuality] = useState(entry?.sleepQuality ?? 4);
  const [stressLevel, setStressLevel] = useState(entry?.stressLevel ?? 3);
  const [morningStiffness, setMorningStiffness] = useState(
    entry?.morningStiffness ?? 2
  );
  const [notes, setNotes] = useState(entry?.notes ?? '');

  const handleSave = () => {
    onSave({
      dateIso,
      sleepHours: Math.max(0, Math.min(16, Number(sleepHours) || 0)),
      sleepQuality,
      stressLevel,
      morningStiffness,
      notes: notes.trim(),
    });
    setOpen(false);
  };

  return (
    <div className="rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1F6F5C]/10 text-[#1F6F5C] dark:bg-[#43B398]/15 dark:text-[#43B398]">
            <Moon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Дневник восстановления сегодня
            </p>
            <p className="truncate text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
              {entry
                ? `Сон ${entry.sleepHours} ч (${entry.sleepQuality}/5) · стресс ${entry.stressLevel}/10 · скованность ${entry.morningStiffness}/10`
                : 'Отметьте сон, стресс и утреннюю скованность для точного анализа AI'}
            </p>
          </div>
        </div>
        <span className="text-[#55625D] dark:text-[#9BAFA7]">
          {open ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {open && (
        <div className="mt-4 space-y-4 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="well-sleep-hours"
                className="mb-1 flex justify-between text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
              >
                <span>Сон (часы)</span>
                <span className="font-mono font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                  {sleepHours} ч
                </span>
              </label>
              <input
                id="well-sleep-hours"
                type="number"
                step="0.5"
                min="0"
                max="16"
                value={sleepHours}
                onChange={(e) => setSleepHours(Number(e.target.value))}
                className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 font-mono text-sm tabular-nums text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                Качество сна
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setSleepQuality(q)}
                    className={`min-h-[42px] rounded-lg border font-mono text-sm font-semibold tabular-nums ${
                      sleepQuality === q
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                <span>Уровень стресса</span>
                <span className="font-mono font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                  {stressLevel}/10
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={stressLevel}
                onChange={(e) => setStressLevel(Number(e.target.value))}
                className="lfk-slider"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                <span>Утренняя скованность</span>
                <span className="font-mono font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                  {morningStiffness}/10
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={morningStiffness}
                onChange={(e) => setMorningStiffness(Number(e.target.value))}
                className="lfk-slider"
              />
            </div>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Заметка (долго сидел, хорошо выспался, погода...)"
            className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-sm text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73] dark:focus:border-[#43B398]"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[42px] rounded-xl bg-[#1F6F5C] px-5 text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              Сохранить дневник
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
