import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Minus,
  Pause,
  Play,
  Plus,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Exercise, ExerciseDraft, PHASE_LABEL, UserProfile } from '../types';
import {
  parseExerciseDurationSec,
  playTone,
  speakRu,
  stopSpeaking,
} from '../voiceAndReminders';
import { findLibraryImage } from '../exerciseLibrary';

interface GuidedPlayerModalProps {
  exercises: Exercise[];
  drafts: Record<string, ExerciseDraft>;
  profile: UserProfile;
  onUpdateDraft: (exerciseId: string, next: ExerciseDraft) => void;
  onToggleVoice: () => void;
  onClose: () => void;
  onFinish: () => void;
}

type PlayerPhase = 'PREP' | 'ACTIVE' | 'REST' | 'DONE';

export const GuidedPlayerModal: React.FC<GuidedPlayerModalProps> = ({
  exercises,
  drafts,
  profile,
  onUpdateDraft,
  onToggleVoice,
  onClose,
  onFinish,
}) => {
  const queue = exercises.filter((ex) => !drafts[ex.id]?.skipped);
  const [exIndex, setExIndex] = useState(0);
  const [setNumber, setSetNumber] = useState(1);
  const [phase, setPhase] = useState<PlayerPhase>(
    queue.length > 0 ? 'PREP' : 'DONE'
  );
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [totalPhaseSeconds, setTotalPhaseSeconds] = useState(5);
  const [paused, setPaused] = useState(false);
  const tenSecSpokenRef = useRef(false);

  const currentEx = queue[exIndex];
  const currentDurationSec = currentEx
    ? parseExerciseDurationSec(currentEx.repsOrDuration)
    : null;
  const currentImage =
    currentEx?.imageUrl ??
    (currentEx ? findLibraryImage(currentEx.name) : undefined);

  // Voice cues on transitions
  useEffect(() => {
    if (!currentEx) return;
    tenSecSpokenRef.current = false;

    if (phase === 'PREP') {
      speakRu(
        `Приготовьтесь. ${currentEx.name}, подход ${setNumber} из ${currentEx.sets}.`,
        profile.voiceRate,
        profile.voiceEnabled
      );
      setTotalPhaseSeconds(5);
      setSecondsLeft(5);
    } else if (phase === 'ACTIVE') {
      if (currentDurationSec) {
        speakRu(
          `Начинаем. ${currentDurationSec} секунд.`,
          profile.voiceRate,
          profile.voiceEnabled
        );
        setTotalPhaseSeconds(currentDurationSec);
        setSecondsLeft(currentDurationSec);
      } else {
        speakRu(
          `Начинаем. ${currentEx.repsOrDuration}.`,
          profile.voiceRate,
          profile.voiceEnabled
        );
        setTotalPhaseSeconds(0);
        setSecondsLeft(0);
      }
      playTone(580, 0.25);
    } else if (phase === 'REST') {
      const rest = profile.defaultRestSeconds;
      speakRu(
        `Отдых ${rest} секунд.`,
        profile.voiceRate,
        profile.voiceEnabled
      );
      setTotalPhaseSeconds(rest);
      setSecondsLeft(rest);
      playTone(440, 0.35);
    } else if (phase === 'DONE') {
      speakRu(
        'Тренировка завершена. Отличная работа! Оцените самочувствие и сохраните запись.',
        profile.voiceRate,
        profile.voiceEnabled
      );
      playTone(660, 0.55);
    }
  }, [phase, exIndex, setNumber]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const recordCompletedSet = () => {
    if (!currentEx) return;
    const prev = drafts[currentEx.id] ?? {
      completedSets: 0,
      painLevel: 0,
      comment: '',
    };
    const nextSets = Math.min(20, Math.max(prev.completedSets + 1, setNumber));
    onUpdateDraft(currentEx.id, {
      ...prev,
      completedSets: nextSets,
      durationSec: currentDurationSec
        ? String(currentDurationSec)
        : prev.durationSec,
    });
  };

  const advanceAfterActive = () => {
    recordCompletedSet();
    if (!currentEx) return;
    const isLastSetOfEx = setNumber >= currentEx.sets;
    const isLastEx = exIndex >= queue.length - 1;
    if (isLastSetOfEx && isLastEx) {
      setPhase('DONE');
    } else {
      setPhase('REST');
    }
  };

  const advanceAfterRest = () => {
    if (!currentEx) return;
    if (setNumber < currentEx.sets) {
      setSetNumber((n) => n + 1);
      setPhase(profile.autoAdvance ? 'ACTIVE' : 'PREP');
    } else if (exIndex < queue.length - 1) {
      setExIndex((i) => i + 1);
      setSetNumber(1);
      setPhase('PREP');
    } else {
      setPhase('DONE');
    }
  };

  // Timer tick
  useEffect(() => {
    if (paused) return;
    const needsTimer =
      phase === 'PREP' ||
      phase === 'REST' ||
      (phase === 'ACTIVE' && currentDurationSec !== null);
    if (!needsTimer) return;
    if (secondsLeft <= 0) {
      if (phase === 'PREP') setPhase('ACTIVE');
      else if (phase === 'ACTIVE') advanceAfterActive();
      else if (phase === 'REST') advanceAfterRest();
      return;
    }

    if (
      (phase === 'ACTIVE' || phase === 'REST') &&
      secondsLeft === 10 &&
      !tenSecSpokenRef.current
    ) {
      tenSecSpokenRef.current = true;
      speakRu('Осталось 10 секунд.', profile.voiceRate, profile.voiceEnabled);
    }

    const id = window.setTimeout(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [paused, phase, secondsLeft, currentDurationSec]);

  const handleSkipExercise = () => {
    if (exIndex < queue.length - 1) {
      setExIndex((i) => i + 1);
      setSetNumber(1);
      setPhase('PREP');
    } else {
      setPhase('DONE');
    }
  };

  const handlePainTap = (val: number) => {
    if (!currentEx) return;
    const prev = drafts[currentEx.id] ?? {
      completedSets: 0,
      painLevel: 0,
      comment: '',
    };
    onUpdateDraft(currentEx.id, { ...prev, painLevel: val });
  };

  const progressRatio =
    totalPhaseSeconds > 0
      ? Math.max(0, Math.min(1, secondsLeft / totalPhaseSeconds))
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Пошаговый режим тренировки"
      className="fixed inset-0 z-50 flex flex-col bg-[#F4F7F6] text-[#16201C] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-[#E0E7E4] bg-white/95 px-4 py-3 backdrop-blur-md dark:border-[#263530] dark:bg-[#17211E]/95 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
            {phase === 'DONE'
              ? 'Завершено'
              : `Упражнение ${exIndex + 1} из ${queue.length} · Подход ${setNumber} из ${currentEx?.sets ?? 1}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={profile.voiceEnabled ? 'Выключить голос' : 'Включить голос'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              profile.voiceEnabled
                ? 'border-[#1F6F5C]/30 bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#43B398]/35 dark:bg-[#43B398]/15 dark:text-[#43B398]'
                : 'border-[#E0E7E4] bg-white text-[#55625D] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7]'
            }`}
          >
            {profile.voiceEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {profile.voiceEnabled ? 'Голос вкл' : 'Без звука'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            aria-label="Закрыть пошаговый режим"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E0E7E4] bg-white text-[#55625D] hover:text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center overflow-y-auto px-4 py-6 sm:px-6">
        {phase === 'DONE' || !currentEx ? (
          <div className="space-y-4 rounded-3xl border border-[#E0E7E4] bg-white p-8 text-center dark:border-[#263530] dark:bg-[#17211E]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#1F6F5C]/12 text-[#1F6F5C] dark:bg-[#43B398]/15 dark:text-[#43B398]">
              <Check className="h-7 w-7 stroke-[2.5]" />
            </div>
            <h2 className="text-2xl font-bold">Отличная работа</h2>
            <p className="text-sm text-[#55625D] dark:text-[#9BAFA7]">
              Выполненные подходы уже записаны в форму тренировки. Осталось
              отметить боль после, усталость RPE и сохранить занятие.
            </p>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onFinish();
              }}
              className="mt-2 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#1F6F5C] px-6 text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              Перейти к итогам
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Image preview */}
            {currentImage && (
              <div className="overflow-hidden rounded-2xl border border-[#E0E7E4] bg-white dark:border-[#263530] dark:bg-[#17211E]">
                <img
                  src={currentImage}
                  alt={currentEx.name}
                  referrerPolicy="no-referrer"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            )}

            {/* Exercise title & phase */}
            <div className="text-center">
              <p className="text-xs font-semibold text-[#1F6F5C] dark:text-[#43B398]">
                {phase === 'PREP'
                  ? 'Подготовка'
                  : phase === 'ACTIVE'
                    ? 'Выполнение'
                    : 'Отдых'}
                <span className="mx-1.5 text-[#55625D] dark:text-[#9BAFA7]">
                  ·
                </span>
                <span className="text-[#55625D] dark:text-[#9BAFA7]">
                  {PHASE_LABEL[currentEx.phase]}
                </span>
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                {currentEx.name}
              </h2>
              <p className="mt-1 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                Цель: {currentEx.sets} × {currentEx.repsOrDuration}
                {currentEx.targetWeightKg
                  ? ` · ${currentEx.targetWeightKg} кг`
                  : ''}
              </p>
              {currentEx.notes && phase !== 'REST' && (
                <p className="mt-2 text-sm text-[#55625D] dark:text-[#9BAFA7]">
                  {currentEx.notes}
                </p>
              )}
            </div>

            {/* Big timer or rep prompt */}
            <div className="rounded-3xl border border-[#E0E7E4] bg-white p-6 text-center dark:border-[#263530] dark:bg-[#17211E]">
              {phase === 'ACTIVE' && currentDurationSec === null ? (
                <div className="space-y-4">
                  <p className="font-mono text-3xl font-bold tabular-nums sm:text-4xl">
                    {currentEx.repsOrDuration}
                  </p>
                  <button
                    type="button"
                    onClick={advanceAfterActive}
                    className="inline-flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-[#1F6F5C] px-6 text-base font-semibold text-white hover:bg-[#185849] active:scale-[0.98] dark:bg-[#43B398] dark:text-[#0F1614]"
                  >
                    <Check className="h-5 w-5" />
                    Подход выполнен
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="font-mono text-5xl font-bold tabular-nums sm:text-6xl">
                    {secondsLeft}
                    <span className="ml-1 text-2xl font-medium text-[#55625D] dark:text-[#9BAFA7]">
                      с
                    </span>
                  </p>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#E6ECE9] dark:bg-[#263530]">
                    <div
                      className="h-full rounded-full bg-[#1F6F5C] transition-[width] duration-300 dark:bg-[#43B398]"
                      style={{ width: `${progressRatio * 100}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-4 text-sm font-semibold text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
                    >
                      {paused ? (
                        <>
                          <Play className="h-4 w-4" /> Продолжить
                        </>
                      ) : (
                        <>
                          <Pause className="h-4 w-4" /> Пауза
                        </>
                      )}
                    </button>
                    {phase === 'REST' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setSecondsLeft((s) => Math.max(0, s - 15))
                          }
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E0E7E4] px-3 text-xs font-medium tabular-nums dark:border-[#263530]"
                        >
                          <Minus className="h-3.5 w-3.5" /> 15с
                        </button>
                        <button
                          type="button"
                          onClick={() => setSecondsLeft((s) => s + 15)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E0E7E4] px-3 text-xs font-medium tabular-nums dark:border-[#263530]"
                        >
                          <Plus className="h-3.5 w-3.5" /> 15с
                        </button>
                        <button
                          type="button"
                          onClick={advanceAfterRest}
                          className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-4 text-sm font-semibold text-white dark:bg-[#43B398] dark:text-[#0F1614]"
                        >
                          Дальше
                        </button>
                      </>
                    )}
                    {phase === 'PREP' && (
                      <button
                        type="button"
                        onClick={() => setPhase('ACTIVE')}
                        className="min-h-[44px] rounded-xl bg-[#1F6F5C] px-4 text-sm font-semibold text-white dark:bg-[#43B398] dark:text-[#0F1614]"
                      >
                        Начать сразу
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Quick pain tap during rest */}
              {phase === 'REST' && (
                <div className="mt-5 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
                  <p className="mb-2 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                    Боль сейчас в этом упражнении:
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((v) => {
                      const active = (drafts[currentEx.id]?.painLevel ?? 0) === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => handlePainTap(v)}
                          className={`min-h-[38px] min-w-[38px] rounded-lg border font-mono text-xs font-semibold tabular-nums ${
                            active
                              ? v >= profile.painThreshold
                                ? 'border-[#B3261E] bg-[#B3261E] text-white'
                                : 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#43B398] dark:bg-[#43B398] dark:text-[#0F1614]'
                              : 'border-[#E0E7E4] bg-[#F8FAF9] text-[#16201C] dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]'
                          }`}
                        >
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleSkipExercise}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-medium text-[#55625D] hover:bg-white hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:bg-[#17211E] dark:hover:text-[#EBF2EF]"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Пропустить к следующему упражнению
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
