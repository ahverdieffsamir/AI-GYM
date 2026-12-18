import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Send,
  Sparkles,
  Trash2,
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

interface AiCoachViewProps {
  profile: UserProfile;
  exercises: Exercise[];
  sessions: WorkoutSession[];
  wellness: Record<string, WellnessEntry>;
  adaptiveSummary: AdaptiveSummary;
  analysis: AiAnalysisResult | null;
  chatMessages: AiChatMessage[];
  onSaveAnalysis: (analysis: AiAnalysisResult | null) => void;
  onSaveChat: (messages: AiChatMessage[]) => void;
  onApplyProposedPlan: (nextPlan: Exercise[]) => void;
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
  onSaveAnalysis,
  onSaveChat,
  onApplyProposedPlan,
  onNotify,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('7');
  const [extraQuestion, setExtraQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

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

  const wellnessText = useMemo(() => {
    const sum = computeSummary(sessions, period, profile.painThreshold);
    return formatWellnessForReport(wellness, sum.startDateIso, sum.endDateIso);
  }, [sessions, period, profile.painThreshold, wellness]);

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

  const applyPlan = () => {
    if (!analysis?.proposedPlan?.length) return;
    const mapped: Exercise[] = analysis.proposedPlan.map((item) => ({
      id: createId(),
      name: item.name,
      phase:
        item.phase === 'TRAINING'
          ? ExercisePhase.TRAINING
          : ExercisePhase.LFK,
      sets: Math.max(1, Math.min(20, Math.round(item.sets || 3))),
      repsOrDuration: item.repsOrDuration || '10 раз',
      targetWeightKg:
        item.targetWeightKg && item.targetWeightKg > 0
          ? item.targetWeightKg
          : undefined,
      notes: item.notes || '',
      schedule: 'ANY',
      imageUrl: findLibraryImage(item.name),
    }));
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

              {analysis.proposedPlan?.length > 0 && (
                <div className="space-y-3 border-t border-[#EDF1EF] pt-4 dark:border-[#263530]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#16201C] dark:text-[#EBF2EF]">
                      Предложенный план ({analysis.proposedPlan.length} упр.)
                    </h3>
                    <button
                      type="button"
                      onClick={applyPlan}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F6F5C] px-4 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Применить план
                    </button>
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
    </div>
  );
};
