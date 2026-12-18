import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { playTone } from '../voiceAndReminders';

interface RestTimerProps {
  defaultSeconds?: number;
  onTimerStart?: (seconds: number) => void;
  onTimerAdjust?: (deltaSeconds: number) => void;
}

const PRESETS = [30, 45, 60, 90, 120];

export const RestTimer: React.FC<RestTimerProps> = ({
  defaultSeconds = 60,
  onTimerStart,
  onTimerAdjust,
}) => {
  const [totalSeconds, setTotalSeconds] = useState(defaultSeconds);
  const [remaining, setRemaining] = useState(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const lastEndRef = useRef<number | null>(null);

  useEffect(() => {
    if (!running && remaining === 0) {
      setTotalSeconds(defaultSeconds);
    }
  }, [defaultSeconds, running, remaining]);

  useEffect(() => {
    if (!running) {
      lastEndRef.current = null;
      return;
    }
    if (lastEndRef.current === null) {
      lastEndRef.current = Date.now() + remaining * 1000;
    }

    const id = window.setInterval(() => {
      const end = lastEndRef.current;
      if (end === null) return;
      const next = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) {
        setRunning(false);
        setFinished(true);
        lastEndRef.current = null;
        playTone(528, 0.5);
      }
    }, 200);

    return () => window.clearInterval(id);
  }, [running]);

  const startPreset = (seconds: number) => {
    setTotalSeconds(seconds);
    setRemaining(seconds);
    setFinished(false);
    lastEndRef.current = Date.now() + seconds * 1000;
    setRunning(true);
    onTimerStart?.(seconds);
  };

  const adjustRemaining = (delta: number) => {
    if (remaining === 0 && delta > 0) {
      startPreset(delta);
      return;
    }
    const nextRem = Math.max(0, Math.min(600, remaining + delta));
    setRemaining(nextRem);
    if (nextRem > totalSeconds) setTotalSeconds(nextRem);
    if (nextRem === 0) {
      setRunning(false);
      lastEndRef.current = null;
    } else if (running) {
      lastEndRef.current = Date.now() + nextRem * 1000;
    }
    onTimerAdjust?.(delta);
  };

  const togglePause = () => {
    if (remaining === 0) {
      startPreset(totalSeconds);
      return;
    }
    setFinished(false);
    if (running) {
      setRunning(false);
      lastEndRef.current = null;
    } else {
      lastEndRef.current = Date.now() + remaining * 1000;
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    setRemaining(0);
    setFinished(false);
    lastEndRef.current = null;
    setTotalSeconds(defaultSeconds);
  };

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const progress =
    remaining > 0 && totalSeconds > 0 ? remaining / totalSeconds : 0;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
            <svg
              className="h-16 w-16 -rotate-90"
              viewBox="0 0 64 64"
              aria-hidden="true"
            >
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                className="stroke-[#E6ECE9] dark:stroke-[#263530]"
                strokeWidth="4.5"
              />
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                className="stroke-[#1F6F5C] transition-[stroke-dashoffset] duration-200 dark:stroke-[#43B398]"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <span className="absolute font-mono text-sm font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
              {remaining > 0 ? `${remaining}с` : `${totalSeconds}с`}
            </span>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Таймер отдыха
            </p>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              {running
                ? 'Идёт отсчёт'
                : finished
                  ? 'Отдых завершён'
                  : remaining > 0
                    ? 'На паузе'
                    : `По умолчанию: ${defaultSeconds}с`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePause}
            aria-label={running ? 'Пауза' : 'Старт'}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E0E7E4] bg-white text-[#16201C] transition-colors hover:bg-[#F4F7F6] active:scale-[0.97] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:bg-[#22302B]"
          >
            {running ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </button>
          {remaining > 0 && (
            <button
              type="button"
              onClick={reset}
              aria-label="Сбросить таймер"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E0E7E4] bg-white text-[#55625D] transition-colors hover:bg-[#F4F7F6] hover:text-[#16201C] active:scale-[0.97] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {PRESETS.map((sec) => {
          const active =
            (running && totalSeconds === sec) ||
            (!running && remaining === 0 && defaultSeconds === sec);
          return (
            <button
              key={sec}
              type="button"
              onClick={() => startPreset(sec)}
              className={`min-h-[40px] rounded-xl border font-mono text-xs font-semibold tabular-nums transition-colors active:scale-[0.98] whitespace-nowrap ${
                active
                  ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                  : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:border-[#1F6F5C]/40 hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50'
              }`}
            >
              {sec}с
            </button>
          );
        })}
      </div>

      {remaining > 0 && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => adjustRemaining(-15)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 text-xs font-medium tabular-nums text-[#55625D] hover:bg-white hover:text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
          >
            <Minus className="h-3 w-3" />
            15с
          </button>
          <button
            type="button"
            onClick={() => adjustRemaining(15)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E0E7E4] bg-[#F8FAF9] px-2.5 text-xs font-medium tabular-nums text-[#55625D] hover:bg-white hover:text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
          >
            <Plus className="h-3 w-3" />
            15с
          </button>
        </div>
      )}
    </div>
  );
};
