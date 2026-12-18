import React, { useRef, useState } from 'react';
import { Download, Moon, Sun, SunMoon, Upload, Volume2, X } from 'lucide-react';
import {
  FOCUS_AREA_LABEL,
  FocusArea,
  MOVEMENT_RESTRICTION_LABEL,
  MovementRestriction,
  ThemeMode,
  UserProfile,
} from '../types';
import { PLAN_TEMPLATES, PlanTemplate } from '../templates';
import { AdaptivePreferences, AdaptiveSummary } from '../adaptiveEngine';

interface ProfileModalProps {
  profile: UserProfile;
  adaptivePrefs: AdaptivePreferences;
  adaptiveSummary: AdaptiveSummary;
  onUpdateAdaptivePrefs: (patch: Partial<AdaptivePreferences>) => void;
  onResetAdaptiveData: () => void;
  onSaveProfile: (next: UserProfile) => void;
  onApplyTemplate: (template: PlanTemplate, mode: 'replace' | 'append') => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => void;
  onClose: () => void;
}

const FOCUS_OPTIONS: FocusArea[] = [
  'GENERAL',
  'LOWER_BACK',
  'NECK_SHOULDERS',
  'KNEE',
  'SHOULDER',
];

const RESTRICTION_OPTIONS: MovementRestriction[] = [
  'HERNIATION_PROTRUSION',
  'HYPERTENSION',
  'OSTEOPOROSIS',
  'PREGNANCY',
  'NO_TWISTS',
  'NO_IMPACT',
  'NO_DEEP_SQUATS',
  'NO_OVERHEAD',
];

const REST_OPTIONS = [30, 45, 60, 90, 120];
const GOAL_OPTIONS = [1, 2, 3, 4, 5, 6, 7];
const VOICE_RATES = [
  { value: 0.9, label: 'Спокойно (0.9×)' },
  { value: 1.0, label: 'Обычно (1.0×)' },
  { value: 1.15, label: 'Бодро (1.15×)' },
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  adaptivePrefs,
  adaptiveSummary,
  onUpdateAdaptivePrefs,
  onResetAdaptiveData,
  onSaveProfile,
  onApplyTemplate,
  onExportBackup,
  onImportBackup,
  onClose,
}) => {
  const [name, setName] = useState(profile.name);
  const [focusArea, setFocusArea] = useState<FocusArea>(profile.focusArea);
  const [weeklyGoal, setWeeklyGoal] = useState(profile.weeklyGoal);
  const [painThreshold, setPainThreshold] = useState(profile.painThreshold);
  const [defaultRestSeconds, setDefaultRestSeconds] = useState(
    profile.defaultRestSeconds
  );
  const [limitations, setLimitations] = useState(profile.limitations);
  const [movementRestrictions, setMovementRestrictions] = useState<
    MovementRestriction[]
  >(profile.movementRestrictions ?? []);

  const toggleRestriction = (key: MovementRestriction) => {
    setMovementRestrictions((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const [themeMode, setThemeMode] = useState<ThemeMode>(profile.themeMode);
  const [dayStartHour, setDayStartHour] = useState(profile.dayStartHour);
  const [dayEndHour, setDayEndHour] = useState(profile.dayEndHour);

  const [voiceEnabled, setVoiceEnabled] = useState(profile.voiceEnabled);
  const [voiceRate, setVoiceRate] = useState(profile.voiceRate);
  const [autoAdvance, setAutoAdvance] = useState(profile.autoAdvance);

  const backupInputRef = useRef<HTMLInputElement>(null);

  const matchedTemplate =
    PLAN_TEMPLATES.find((t) => t.id === focusArea) ?? PLAN_TEMPLATES[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      name: name.trim(),
      focusArea,
      weeklyGoal,
      painThreshold,
      defaultRestSeconds,
      limitations: limitations.trim(),
      movementRestrictions,
      onboardingDone: true,
      themeMode,
      dayStartHour: Math.max(4, Math.min(11, dayStartHour)),
      dayEndHour: Math.max(16, Math.min(23, dayEndHour)),
      voiceEnabled,
      voiceRate,
      autoAdvance,
      reminders: profile.reminders,
    });
    onClose();
  };

  const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportBackup(text);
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
        aria-labelledby="profile-modal-title"
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-t-3xl bg-white dark:bg-[#17211E] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#EDF1EF] px-5 py-4 dark:border-[#263530] sm:px-6">
          <div>
            <h2
              id="profile-modal-title"
              className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
            >
              Настройки под себя
            </h2>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Тема по времени, голос, порог боли, цель недели и резервная копия.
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

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6"
        >
          {/* Theme section */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Оформление (светлая / тёмная тема)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: 'auto', label: 'Авто по часам', icon: SunMoon },
                  { key: 'light', label: 'Светлая', icon: Sun },
                  { key: 'dark', label: 'Тёмная', icon: Moon },
                ] as const
              ).map(({ key, label, icon: Icon }) => {
                const active = themeMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setThemeMode(key)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#43B398] dark:bg-[#43B398]/15 dark:text-[#43B398]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {themeMode === 'auto' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F7F6] p-3 text-xs dark:bg-[#0F1614]">
                <div>
                  <label
                    htmlFor="day-start"
                    className="mb-1 block text-[#55625D] dark:text-[#9BAFA7]"
                  >
                    Светлая с (час)
                  </label>
                  <input
                    id="day-start"
                    type="number"
                    min={4}
                    max={11}
                    value={dayStartHour}
                    onChange={(e) => setDayStartHour(Number(e.target.value))}
                    className="min-h-[38px] w-full rounded-lg border border-[#E0E7E4] bg-white px-2.5 font-mono tabular-nums text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="day-end"
                    className="mb-1 block text-[#55625D] dark:text-[#9BAFA7]"
                  >
                    Тёмная с (час)
                  </label>
                  <input
                    id="day-end"
                    type="number"
                    min={16}
                    max={23}
                    value={dayEndHour}
                    onChange={(e) => setDayEndHour(Number(e.target.value))}
                    className="min-h-[38px] w-full rounded-lg border border-[#E0E7E4] bg-white px-2.5 font-mono tabular-nums text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Voice & guided player settings */}
          <div className="space-y-3 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-[#1F6F5C] dark:text-[#43B398]" />
                <div>
                  <p className="text-xs font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                    Голосовые подсказки в пошаговом режиме
                  </p>
                  <p className="text-[11px] text-[#55625D] dark:text-[#9BAFA7]">
                    Озвучивает упражнения, отдых и отсчёт последних 10 секунд
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={voiceEnabled}
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  voiceEnabled
                    ? 'bg-[#1F6F5C] dark:bg-[#43B398]'
                    : 'bg-[#CDD6D2] dark:bg-[#31433C]'
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    voiceEnabled ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>

            {voiceEnabled && (
              <div className="grid grid-cols-3 gap-1.5">
                {VOICE_RATES.map((rate) => {
                  const active = Math.abs(voiceRate - rate.value) < 0.05;
                  return (
                    <button
                      key={rate.value}
                      type="button"
                      onClick={() => setVoiceRate(rate.value)}
                      className={`min-h-[38px] rounded-lg border px-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                          : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                      }`}
                    >
                      {rate.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setAutoAdvance((v) => !v)}
              className={`min-h-[40px] w-full rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                autoAdvance
                  ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#43B398] dark:bg-[#43B398]/15 dark:text-[#43B398]'
                  : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
              }`}
            >
              Автопереход к следующему подходу после отдыха:{' '}
              {autoAdvance ? 'вкл' : 'выкл'}
            </button>
          </div>

          {/* Name */}
          <div className="border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <label
              htmlFor="profile-name"
              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
            >
              Как к вам обращаться (опционально)
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Алексей"
              className="min-h-[44px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
            />
            <p className="mt-1 text-[11px] text-[#55625D] dark:text-[#9BAFA7]">
              Имя хранится только на устройстве и не передаётся в AI-отчётах.
            </p>
          </div>

          {/* Focus Area */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
              Основная зона / цель
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {FOCUS_OPTIONS.map((area) => {
                const active = focusArea === area;
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => setFocusArea(area)}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] font-semibold dark:border-[#43B398] dark:bg-[#43B398]/15 dark:text-[#43B398]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {FOCUS_AREA_LABEL[area]}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#55625D] dark:text-[#9BAFA7]">
              <span>
                Готовый набор «{matchedTemplate.title}» (
                {matchedTemplate.exercises.length} упр.)
              </span>
              <button
                type="button"
                onClick={() => {
                  onApplyTemplate(matchedTemplate, 'replace');
                  onClose();
                }}
                className="font-semibold text-[#1F6F5C] hover:underline dark:text-[#43B398]"
              >
                Поставить как план
              </button>
            </div>
          </div>

          {/* Weekly Goal */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                Цель тренировок в неделю
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#16201C] dark:text-[#EBF2EF]">
                {weeklyGoal} раз
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {GOAL_OPTIONS.map((num) => {
                const active = weeklyGoal === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setWeeklyGoal(num)}
                    className={`min-h-[40px] rounded-lg border font-mono text-sm font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pain threshold */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
                Ваш порог тревожной боли
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#B3261E] dark:text-[#F07167]">
                от {painThreshold} / 10
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[3, 4, 5, 6, 7, 8].map((val) => {
                const active = painThreshold === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPainThreshold(val)}
                    className={`min-h-[40px] rounded-lg border font-mono text-sm font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-[#B3261E] bg-[#B3261E] text-white'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Rest Timer */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]">
              Отдых по умолчанию
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {REST_OPTIONS.map((sec) => {
                const active = defaultRestSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDefaultRestSeconds(sec)}
                    className={`min-h-[40px] rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {sec}с
                  </button>
                );
              })}
            </div>
          </div>

          {/* Medical & Movement Restrictions checkboxes */}
          <div className="space-y-2 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <span className="block text-xs font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Ограничения и состояния здоровья
            </span>
            <p className="text-[11px] text-[#55625D] dark:text-[#9BAFA7]">
              Сервер проверит предложенный AI-план на конфликты и ограничит
              спорные упражнения до щадящего ЛФК (≤2 подходов, без веса).
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {RESTRICTION_OPTIONS.map((key) => {
                const checked = movementRestrictions.includes(key);
                return (
                  <label
                    key={key}
                    className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                      checked
                        ? 'border-[#B3261E]/60 bg-[#B3261E]/8 font-medium text-[#7D1A14] dark:border-[#F07167]/60 dark:bg-[#B3261E]/20 dark:text-[#F5B0AB]'
                        : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRestriction(key)}
                      className="h-4 w-4 shrink-0 accent-[#B3261E]"
                    />
                    <span>{MOVEMENT_RESTRICTION_LABEL[key]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Limitations */}
          <div>
            <label
              htmlFor="profile-limits"
              className="mb-1 block text-xs font-medium text-[#55625D] dark:text-[#9BAFA7]"
            >
              Дополнительные ограничения и заметки для врача / AI
            </label>
            <textarea
              id="profile-limits"
              rows={2}
              value={limitations}
              onChange={(e) => setLimitations(e.target.value)}
              placeholder="Например: избегать глубоких скручиваний, восстановление после травмы мениска..."
              className="w-full resize-none rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-2 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:focus:border-[#43B398]"
            />
          </div>

          {/* Adaptive self-tuning section */}
          <div className="space-y-3 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                  Самонастройка по вашим привычкам
                </p>
                <p className="mt-0.5 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                  Локально учитывает темп нажатий, частый отдых и повторяющиеся
                  слова в заметках.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={adaptivePrefs.autoAdapt}
                onClick={() =>
                  onUpdateAdaptivePrefs({
                    autoAdapt: !adaptivePrefs.autoAdapt,
                  })
                }
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  adaptivePrefs.autoAdapt
                    ? 'bg-[#1F6F5C] dark:bg-[#43B398]'
                    : 'bg-[#CDD6D2] dark:bg-[#31433C]'
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    adaptivePrefs.autoAdapt ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onUpdateAdaptivePrefs({
                    compactCards: !adaptivePrefs.compactCards,
                  })
                }
                className={`min-h-[40px] rounded-xl border px-3 py-2 text-left font-medium transition-colors ${
                  adaptivePrefs.compactCards
                    ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#43B398] dark:bg-[#43B398]/15 dark:text-[#43B398]'
                    : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                }`}
              >
                Компактные карточки:{' '}
                {adaptivePrefs.compactCards ? 'вкл' : 'выкл'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateAdaptivePrefs({
                    largeControls: !adaptivePrefs.largeControls,
                  })
                }
                className={`min-h-[40px] rounded-xl border px-3 py-2 text-left font-medium transition-colors ${
                  adaptivePrefs.largeControls
                    ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#43B398] dark:bg-[#43B398]/15 dark:text-[#43B398]'
                    : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                }`}
              >
                Крупные кнопки: {adaptivePrefs.largeControls ? 'вкл' : 'выкл'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
              <span>
                Событий: {adaptiveSummary.totalEvents} · темп:{' '}
                {adaptiveSummary.paceLabel}
                {adaptiveSummary.backtrackCount > 0
                  ? ` · поправок: ${adaptiveSummary.backtrackCount}`
                  : ''}
              </span>
              {adaptiveSummary.totalEvents > 0 && (
                <button
                  type="button"
                  onClick={onResetAdaptiveData}
                  className="font-medium text-[#B3261E] hover:underline dark:text-[#F07167]"
                >
                  Сбросить журнал
                </button>
              )}
            </div>
          </div>

          {/* Local Backup & Restore */}
          <div className="space-y-2 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
            <p className="text-xs font-semibold text-[#16201C] dark:text-[#EBF2EF]">
              Резервная копия данных
            </p>
            <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
              Все записи и дневник восстановления хранятся на этом устройстве.
              Сохраните копию в JSON при смене телефона. При использовании
              AI-тренера имя не отправляется, но в Google Gemini передаются
              данные о тренировках, боли, сне, стрессе, скованности и свободный
              текст (ограничения, комментарии, пожелание к плану и сообщения в
              чате) — не вводите туда лишние личные данные.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-1.5 text-xs font-medium text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
              >
                <Download className="h-3.5 w-3.5 text-[#55625D] dark:text-[#9BAFA7]" />
                Скачать копию .json
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 py-1.5 text-xs font-medium text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
              >
                <Upload className="h-3.5 w-3.5 text-[#55625D] dark:text-[#9BAFA7]" />
                Восстановить из .json
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#EDF1EF] pt-4 pb-2 dark:border-[#263530]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              Сохранить настройки
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
