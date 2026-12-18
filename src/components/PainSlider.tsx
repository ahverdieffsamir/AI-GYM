import React from 'react';

interface PainSliderProps {
  id?: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  variant?: 'pain' | 'rpe';
  alertThreshold?: number;
  onChange: (value: number) => void;
}

function getPainDescriptor(
  value: number,
  threshold: number
): { text: string; color: string } {
  if (value === 0) return { text: 'нет', color: '#1F6F5C' };
  if (value <= 2) return { text: 'лёгкая', color: '#1F6F5C' };
  if (value < threshold) return { text: 'умеренная', color: '#9A5B13' };
  return { text: 'выше порога', color: '#B3261E' };
}

function getRpeDescriptor(value: number): { text: string; color: string } {
  if (value <= 2) return { text: 'очень легко', color: '#1F6F5C' };
  if (value <= 4) return { text: 'комфортно', color: '#1F6F5C' };
  if (value <= 6) return { text: 'рабочая', color: '#3E8E7E' };
  if (value <= 8) return { text: 'тяжело', color: '#9A5B13' };
  return { text: 'предел', color: '#B3261E' };
}

export const PainSlider: React.FC<PainSliderProps> = ({
  id,
  label,
  value,
  min = 0,
  max = 10,
  variant = 'pain',
  alertThreshold = 5,
  onChange,
}) => {
  const descriptor =
    variant === 'pain'
      ? getPainDescriptor(value, alertThreshold)
      : getRpeDescriptor(value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  const quickMarks =
    variant === 'pain' ? [0, 2, 4, 6, 8, 10] : [1, 3, 5, 7, 9, 10];

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label
          htmlFor={id}
          className="font-medium text-[#16201C] dark:text-[#EBF2EF]"
        >
          {label}
        </label>
        <div className="flex items-baseline gap-1.5 whitespace-nowrap shrink-0 tabular-nums">
          <span
            className="text-xs font-medium"
            style={{ color: descriptor.color }}
          >
            {descriptor.text}
          </span>
          <span className="text-[#55625D] dark:text-[#9BAFA7]" aria-hidden="true">
            ·
          </span>
          <span
            className="font-mono text-sm font-semibold"
            style={{ color: descriptor.color }}
          >
            {value}/{max}
          </span>
        </div>
      </div>

      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="lfk-slider"
        style={
          {
            '--slider-thumb': descriptor.color,
            '--slider-track': `linear-gradient(to right, ${descriptor.color} 0%, ${descriptor.color} ${pct}%, rgba(128,148,140,0.28) ${pct}%, rgba(128,148,140,0.28) 100%)`,
          } as React.CSSProperties
        }
      />

      <div className="flex items-center justify-between px-0.5">
        {quickMarks.map((mark) => {
          const isCurrent = value === mark;
          return (
            <button
              key={mark}
              type="button"
              onClick={() => onChange(mark)}
              className={`min-h-[26px] min-w-[28px] rounded-md font-mono text-[11px] tabular-nums transition-colors ${
                isCurrent
                  ? 'bg-[#E8EEEC] font-bold text-[#16201C] dark:bg-[#263530] dark:text-[#EBF2EF]'
                  : 'text-[#6A7671] hover:bg-[#F0F4F2] hover:text-[#16201C] dark:text-[#869B92] dark:hover:bg-[#22302B] dark:hover:text-[#EBF2EF]'
              }`}
            >
              {mark}
            </button>
          );
        })}
      </div>
    </div>
  );
};
