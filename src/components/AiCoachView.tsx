import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AiAnalysisResult,
  AiChatMessage,
  Exercise,
  ExercisePhase,
  PHASE_LABEL,
  ReportPeriod,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from '../types';
import {
  computeSummary,
  formatWellnessForReport,
  generateReport,
  PERIOD_LABEL,
} from '../reportGenerator';
import { AdaptiveSummary } from '../adaptiveEngine';
import { createId } from '../storage';
import { findLibraryImage } from '../exerciseLibrary';
import {
  ClampedPlanItem,
  clampProposedExercise,
  findMatchingPrevious,
} from '../planSafety';

interface AiCoachViewProps {
  profile: UserProfile;
  exercises: Exercise[];
  sessions: WorkoutSession[];
  wellness: Record<string, WellnessEntry>;
  adaptiveSummary: AdaptiveSummary;
  analysis: AiAnalysisResult | null;
  chatMessages: AiChatMessage[];
  canRollback: boolean;
  rollbackCount?: number;
  onSaveAnalysis: (analysis: AiAnalysisResult | null) => void;
  onSaveChat: (messages: AiChatMessage[]) => void;
  onApplyProposedPlan: (nextPlan: Exercise[]) => void;
  onRollbackPlan: () => void;
  onNotify: (msg: string) => void;
}

const QUICK_QUESTIONS = [
  'Почему после занятия может тянуть спину?',
  'Как безопасно добавить вес в упражнения?',
  'Что делать сегодня, если плохо спал?',
  'Какие упражнения заменить при дискомфорте?',
];

export const AiCoachView: React.FC<AiCoachViewProps> = ({
  profile,
  exercises,
  sessions,
  wellness,
  adaptiveSummary,
  analysis,
  chatMessages,
  canRollback,
  rollbackCount = 0,
  onSaveAnalysis,
  onSaveChat,
  onApplyProposedPlan,
  onRollbackPlan,
  onNotify,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('7');
  const [extraQuestion, setExtraQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [showDiffModal, setShowDiffModal] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const contextReport = useMemo(() => {
    return generateReport(
      sessions,
      exercises,
      profile,
      period,
      {
        includeProfile: true,
        includeBehavior: true,
        includeWellness: true,
        includeSessionLog: true,
        includeAgentPrompt: false,
      },
      new Date(),
      adaptiveSummary,
      wellness
    );
  }, [sessions, exercises, profile, period, adaptiveSummary, wellness]);

  const periodSummary = useMemo(() => {
    return computeSummary(sessions, period, profile.painThreshold);
  }, [sessions, period, profile.painThreshold]);

  const wellnessText = useMemo(() => {
    return formatWellnessForReport(
      wellness,
      periodSummary.startDateIso,
      periodSummary.endDateIso
    );
  }, [wellness, periodSummary.startDateIso, periodSummary.endDateIso]);

  const safetyPayload = useMemo(() => {
    const statusMap = new Map<
      string,
      { exerciseId?: string; name: string; status: 'REDUCE' | 'HOLD' | 'PROGRESS' | 'SKIPPED' }
    >();
    for (const stat of periodSummary.exerciseStats) {
      statusMap.set(stat.name.toLowerCase(), {
        exerciseId: stat.exerciseId,
        name: stat.name,
        status: stat.statusKey,
      });
    }
    // Also promote exercises flagged by adaptiveEngine PAIN_LIGHTEN to REDUCE
    for (const s of adaptiveSummary.suggestions) {
      if (s.kind === 'PAIN_LIGHTEN' && s.exerciseName) {
        statusMap.set(s.exerciseName.toLowerCase(), {
          exerciseId: s.exerciseId,
          name: s.exerciseName,
          status: 'REDUCE',
        });
      }
    }

    const recentSessions = [...sessions]
      .sort((a, b) =>
        `${b.dateIso} ${b.timeIso}`.localeCompare(`${a.dateIso} ${a.timeIso}`)
      )
      .slice(0, 40)
      .map((s) => ({
        dateIso: s.dateIso,
        timeIso: s.timeIso,
        generalPainBefore: s.generalPainBefore,
        generalPainAfter: s.generalPainAfter,
        ...(s.notes ? { notes: s.notes } : {}),
        results: s.results.map((r) => ({
          exerciseId: r.exerciseId,
          exerciseName: r.exerciseName,
          painLevel: r.painLevel,
          skipped: r.skipped,
          ...(r.comment ? { comment: r.comment } : {}),
        })),
      }));

    return {
      exerciseStatuses: Array.from(statusMap.values()),
      currentPlan: exercises.map((ex) => ({
        id: ex.id,
        name: ex.name,
        phase: ex.phase === ExercisePhase.TRAINING ? 'TRAINING' : 'LFK',
        sets: ex.sets,
        repsOrDuration: ex.repsOrDuration,
        targetWeightKg: ex.targetWeightKg ?? 0,
      })),
      recentSessions,
      focusArea: profile.focusArea,
      limitations: profile.limitations,
      movementRestrictions: profile.movementRestrictions ?? [],
      painThreshold: profile.painThreshold,
    };
  }, [
    periodSummary,
    adaptiveSummary.suggestions,
    exercises,
    sessions,
    profile.focusArea,
    profile.limitations,
    profile.movementRestrictions,
    profile.painThreshold,
  ]);

  const runAnalysis = async () => {
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const resp = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportText: contextReport,
          wellnessSummary: wellnessText,
          extraQuestion: extraQuestion.trim() || undefined,
          ...safetyPayload,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.analysis) {
        throw new Error(
          data?.error || 'Не удалось выполнить анализ. Попробуйте ещё раз.'
        );
      }
      const next: AiAnalysisResult = {
        ...data.analysis,
        analyzedAt: data.analyzedAt ?? new Date().toISOString(),
      };
      onSaveAnalysis(next);
      onNotify('Разбор AI готов');
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Ошибка соединения с AI-сервисом.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const planDiff = useMemo(() => {
    const items = analysis?.proposedPlan ?? [];
    const matchedIds = new Set<string>();
    const rows: {
      before?: Exercise;
      after: ClampedPlanItem;
    }[] = items.map((item) => {
      const prev = findMatchingPrevious(item, exercises);
      if (prev) matchedIds.add(prev.id);
      const clamped = clampProposedExercise(
        {
          sourceId: item.sourceId ?? prev?.id,
          name: item.name,
          phase: item.phase === 'TRAINING' ? 'TRAINING' : 'LFK',
          sets: item.sets,
          repsOrDuration: item.repsOrDuration,
          targetWeightKg: item.targetWeightKg,
          notes: item.notes,
          changeReason: item.changeReason,
          custom: item.custom,
        },
        prev
          ? {
              sets: prev.sets,
              targetWeightKg: prev.targetWeightKg,
              repsOrDuration: prev.repsOrDuration,
              phase: prev.phase,
            }
          : undefined
      );
      return { before: prev, after: clamped };
    });
    const removed = exercises.filter((ex) => !matchedIds.has(ex.id));
    return { rows, removed };
  }, [analysis?.proposedPlan, exercises]);

  const confirmApplyPlan = () => {
    if (analysis?.hardStop || planDiff.rows.length === 0) return;
    const mapped: Exercise[] = planDiff.rows.map(({ before, after }) => ({
      id: before?.id ?? createId(),
      name: after.name,
      phase:
        after.phase === 'TRAINING'
          ? ExercisePhase.TRAINING
          : ExercisePhase.LFK,
      sets: after.sets,
      repsOrDuration: after.repsOrDuration,
      targetWeightKg:
        after.targetWeightKg && after.targetWeightKg > 0
          ? after.targetWeightKg
          : undefined,
      notes: after.notes || '',
      schedule: before?.schedule ?? 'ANY',
      focusArea: before?.focusArea,
      imageUrl: before?.imageUrl ?? findLibraryImage(after.name),
    }));
    setShowDiffModal(false);
    onApplyProposedPlan(mapped);
  };

  const sendChat = async (textRaw?: string) => {
    const content = (textRaw ?? chatInput).trim();
    if (!content || chatLoading) return;
    setChatError(null);
    const userMsg: AiChatMessage = {
      id: createId(),
      role: 'user',
      content,
      ts: Date.now(),
    };
    const nextHistory = [...chatMessages, userMsg];
    onSaveChat(nextHistory);
    setChatInput('');
    setChatLoading(true);
    window.setTimeout(
      () => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }),
      60
    );

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contextText: contextReport,
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.reply) {
        throw new Error(data?.error || 'Не удалось получить ответ от AI.');
      }
      const assistantMsg: AiChatMessage = {
        id: createId(),
        role: 'assistant',
        content: data.reply,
        ts: Date.now(),
      };
      onSaveChat([...nextHistory, assistantMsg]);
      window.setTimeout(
        () => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }),
        60
      );
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Ошибка соединения с AI-тренером.'
      );
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#16201C] dark:text-[#EBF2EF] sm:text-3xl">
          AI-тренер
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#55625D] dark:text-[#9BAFA7]">
          Анализирует ваши тренировки, боль, веса, сон, стресс, скованность и
          привычный темп. Предлагает обновлённый план на следующую неделю.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Structured analysis & proposed plan */}
        <div className="space-y-4 lg:col-span-7">
          <section className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                Разбор периода и корректировка плана
              </h2>
              <div className="inline-flex rounded-xl bg-[#EDF2F0] p-1 dark:bg-[#0F1614]">
                {(['7', '14', '30', 'ALL'] as ReportPeriod[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap ${
                      period === p
                        ? 'bg-white text-[#16201C] shadow-xs dark:bg-[#22302B] dark:text-[#EBF2EF]'
                        : 'text-[#55625D] dark:text-[#9BAFA7]'
                    }`}
                  >
                    {PERIOD_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={extraQuestion}
              onChange={(e) => setExtraQuestion(e.target.value)}
              placeholder="Пожелание к плану (например: хочу короче занятия по 15 мин)"
              className="min-h-[42px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3.5 text-sm text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73]"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={analyzing}
                onClick={runAnalysis}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#1F6F5C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#185849] disabled:opacity-60 dark:bg-[#43B398] dark:text-[#0F1614]"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Анализирую данные...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Разобрать мою неделю
                  </>
                )}
              </button>
              {analysis?.analyzedAt && (
                <span className="text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                  Последний разбор:{' '}
                  {new Date(analysis.analyzedAt).toLocaleString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            {analyzeError && (
              <div className="flex items-start gap-2 rounded-xl bg-[#B3261E]/10 p-3 text-xs text-[#8D1E17] dark:bg-[#B3261E]/25 dark:text-[#F5B0AB]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{analyzeError}</span>
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-[#55625D] dark:text-[#9BAFA7]">
              Имя не отправляется в AI-запросах. Однако в Google Gemini
              передаются данные о тренировках, боли, сне, стрессе и скованности,
              а также свободный текст (ограничения, комментарии, пожелание к
              плану и сообщения в чате) — пожалуйста, не вводите туда лишние
              личные данные.
            </p>
          </section>

          {analysis && (
            <section className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
              <div>
                <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                  Вывод
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#16201C] dark:text-[#D5E1DC]">
                  {analysis.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-[#EDF1EF] pt-4 dark:border-[#263530] sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
                    Динамика боли
                  </h3>
                  <p className="mt-1 text-sm text-[#16201C] dark:text-[#D5E1DC]">
                    {analysis.painTrend}
                  </p>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#55625D] dark:text-[#9BAFA7]">
                    Сон, стресс и восстановление
                  </h3>
                  <p className="mt-1 text-sm text-[#16201C] dark:text-[#D5E1DC]">
                    {analysis.recoveryInsight}
                  </p>
                </div>
              </div>

              {analysis.hardStop && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#B3261E]/40 bg-[#B3261E]/12 p-3.5 text-sm text-[#7D1A14] dark:border-[#F07167]/50 dark:bg-[#B3261E]/25 dark:text-[#F5B0AB]">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      План остановлен из-за тревожных симптомов
                    </p>
                    <p className="text-xs sm:text-sm">
                      Применение нового плана скрыто. Пожалуйста, прекратите
                      занятия и обратитесь к врачу (при острых симптомах —
                      позвоните 112).
                    </p>
                  </div>
                </div>
              )}

              {!analysis.hardStop && analysis.strictReliefMode && (
                <div className="rounded-xl bg-[#9A5B13]/10 px-3.5 py-2.5 text-xs font-medium text-[#7B470D] dark:bg-[#E7A855]/15 dark:text-[#F0C17F]">
                  Щадящий режим: из-за высокой боли или отсутствия недавней
                  истории повышение нагрузки заблокировано.
                </div>
              )}

              {analysis.warnings?.length > 0 && (
                <div className="space-y-1.5 rounded-xl bg-[#B3261E]/8 p-3.5 text-sm text-[#7D1A14] dark:bg-[#B3261E]/20 dark:text-[#F5B0AB]">
                  <p className="text-xs font-semibold">Обратите внимание</p>
                  <ul className="list-disc space-y-1 pl-4 text-xs sm:text-sm">
                    {analysis.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.recommendations?.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                    Рекомендации на неделю
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-[#16201C] dark:text-[#D5E1DC]">
                    {analysis.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              {!analysis.hardStop && analysis.proposedPlan?.length > 0 && (
                <div className="space-y-3 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                      Предложенный план ({analysis.proposedPlan.length} упр.)
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      {canRollback && (
                        <button
                          type="button"
                          onClick={onRollbackPlan}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-xs font-medium text-[#16201C] hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {rollbackCount > 1
                            ? `Откатить (${rollbackCount})`
                            : 'Откатить'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowDiffModal(true)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F6F5C] px-4 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Применить план
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EDF1EF] dark:divide-[#263530]">
                    {analysis.proposedPlan.map((ex, idx) => (
                      <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                            {ex.name}
                          </p>
                          <span className="font-mono text-xs tabular-nums text-[#55625D] dark:text-[#9BAFA7]">
                            {PHASE_LABEL[ex.phase === 'TRAINING' ? ExercisePhase.TRAINING : ExercisePhase.LFK]}{' '}
                            · {ex.sets} × {ex.repsOrDuration}
                            {ex.targetWeightKg && ex.targetWeightKg > 0
                              ? ` · ${ex.targetWeightKg} кг`
                              : ''}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#1F6F5C] dark:text-[#43B398]">
                          {ex.changeReason}
                        </p>
                        {ex.notes && (
                          <p className="mt-0.5 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                            {ex.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right: Chat with AI Coach */}
        <section className="flex h-[560px] flex-col rounded-2xl border border-[#E0E7E4] bg-white dark:border-[#263530] dark:bg-[#17211E] lg:sticky lg:top-20 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#EDF1EF] px-4 py-3 dark:border-[#263530]">
            <div>
              <h2 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                Чат с AI-тренером
              </h2>
              <p className="text-[11px] text-[#55625D] dark:text-[#9BAFA7]">
                Знает ваш план, боль, сон и ограничения
              </p>
            </div>
            {chatMessages.length > 0 && (
              <button
                type="button"
                onClick={() => onSaveChat([])}
                aria-label="Очистить чат"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] hover:text-[#B3261E] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {chatMessages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                  Задайте любой вопрос о технике, боли, отдыхе или восстановлении:
                </p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendChat(q)}
                      className="rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-2 text-left text-xs font-medium text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-white dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#1F6F5C] text-white dark:bg-[#43B398] dark:text-[#0F1614]'
                        : 'bg-[#F0F4F2] text-[#16201C] dark:bg-[#22302B] dark:text-[#EBF2EF]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))
            )}

            {chatLoading && (
              <div className="flex items-center gap-2 text-xs text-[#55625D] dark:text-[#9BAFA7]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Думает над ответом...
              </div>
            )}
            {chatError && (
              <p className="rounded-xl bg-[#B3261E]/10 px-3 py-2 text-xs text-[#8D1E17] dark:bg-[#B3261E]/25 dark:text-[#F5B0AB]">
                {chatError}
              </p>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChat();
            }}
            className="flex items-center gap-2 border-t border-[#EDF1EF] p-3 dark:border-[#263530]"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Напишите вопрос..."
              className="min-h-[42px] flex-1 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-sm text-[#16201C] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF]"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              aria-label="Отправить"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#1F6F5C] text-white hover:bg-[#185849] disabled:opacity-45 dark:bg-[#43B398] dark:text-[#0F1614]"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>
      {showDiffModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1614]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setShowDiffModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-diff-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white dark:bg-[#17211E] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EDF1EF] px-5 py-4 dark:border-[#263530]">
              <div>
                <h2
                  id="plan-diff-title"
                  className="text-lg font-bold text-[#16201C] dark:text-[#EBF2EF]"
                >
                  Сравнение плана: было → стало
                </h2>
                <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
                  Проверьте изменения. Предыдущий план сохранится для отката.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDiffModal(false)}
                aria-label="Закрыть"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
              {planDiff.rows.map(({ before, after }, idx) => (
                <div
                  key={`${after.name}-${idx}`}
                  className="rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] p-3 text-xs dark:border-[#263530] dark:bg-[#0F1614]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                      {after.name}
                      {after.custom ? (
                        <span className="ml-2 text-[11px] font-medium text-[#9A5B13] dark:text-[#E7A855]">
                          custom
                        </span>
                      ) : null}
                    </p>
                    <span className="text-[11px] font-medium text-[#55625D] dark:text-[#9BAFA7]">
                      {before ? 'Изменение' : 'Новое упражнение'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                    <span className="text-[#55625D] dark:text-[#9BAFA7]">
                      {before
                        ? `${PHASE_LABEL[before.phase]} · ${before.sets} × ${before.repsOrDuration}${
                            before.targetWeightKg ? ` · ${before.targetWeightKg} кг` : ''
                          }`
                        : 'Не было в плане'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#1F6F5C] dark:text-[#43B398]" />
                    <span className="font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                      {PHASE_LABEL[
                        after.phase === 'TRAINING'
                          ? ExercisePhase.TRAINING
                          : ExercisePhase.LFK
                      ]}{' '}
                      · {after.sets} × {after.repsOrDuration}
                      {after.targetWeightKg ? ` · ${after.targetWeightKg} кг` : ''}
                    </span>
                  </div>

                  {after.changeReason && (
                    <p className="mt-1 text-[#1F6F5C] dark:text-[#43B398]">
                      {after.changeReason}
                    </p>
                  )}
                  {after.adjustments.length > 0 && (
                    <p className="mt-1 text-[#9A5B13] dark:text-[#E7A855]">
                      Сработали ограничения безопасности:{' '}
                      {after.adjustments.join('; ')}
                    </p>
                  )}
                </div>
              ))}

              {planDiff.removed.length > 0 && (
                <div className="rounded-xl border border-[#B3261E]/30 bg-[#B3261E]/6 p-3 text-xs text-[#7D1A14] dark:border-[#F07167]/35 dark:bg-[#B3261E]/18 dark:text-[#F5B0AB]">
                  <p className="font-semibold">
                    Будут убраны из текущего плана ({planDiff.removed.length}):
                  </p>
                  <p className="mt-1">
                    {planDiff.removed.map((r) => r.name).join(', ')}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#EDF1EF] px-5 py-4 dark:border-[#263530]">
              <button
                type="button"
                onClick={() => setShowDiffModal(false)}
                className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmApplyPlan}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1F6F5C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
              >
                <Check className="h-4 w-4" />
                Применить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
