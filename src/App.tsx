import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ClipboardList,
  FileText,
  Moon,
  Play,
  Sparkles,
  Sun,
  SunMoon,
  User,
} from 'lucide-react';
import {
  AiAnalysisResult,
  AiChatMessage,
  AppTab,
  Exercise,
  ExerciseDraft,
  ExercisePhase,
  ReminderSettings,
  ReportPeriod,
  ThemeMode,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
} from './types';
import {
  AdaptiveEvent,
  AdaptivePreferences,
  AdaptiveState,
  AdaptiveSuggestion,
  analyzeAdaptiveBehavior,
  defaultAdaptiveState,
  loadAdaptiveState,
  recordAdaptiveEvent,
  saveAdaptiveState,
} from './adaptiveEngine';
import {
  clearWorkoutDraft,
  createBackupJson,
  createId,
  getCurrentTimeIso,
  getTodayIso,
  loadAiAnalysis,
  loadAiChat,
  loadExercises,
  loadPreviousPlanHistory,
  loadProfile,
  loadSessions,
  loadWellnessEntries,
  loadWorkoutDraft,
  MAX_PLAN_SNAPSHOTS,
  parseBackupJson,
  PlanSnapshot,
  saveAiAnalysis,
  saveAiChat,
  saveExercises,
  savePreviousPlanHistory,
  saveProfile,
  saveSessions,
  saveWellnessEntries,
  saveWorkoutDraft,
} from './storage';
import {
  deleteMediaItem,
  linkMediaToSession,
  listMediaItems,
  MediaItemWithUrl,
  saveMediaItem,
} from './mediaStore';
import { countSessionsLast7Days } from './reportGenerator';
import { instantiateTemplate, PlanTemplate } from './templates';
import { WorkoutView } from './components/WorkoutView';
import { PlanView } from './components/PlanView';
import { CalendarView } from './components/CalendarView';
import { ReportView } from './components/ReportView';
import { AiCoachView } from './components/AiCoachView';
import { ProfileModal } from './components/ProfileModal';
import { GuidedPlayerModal } from './components/GuidedPlayerModal';

const TABS: { key: AppTab; label: string; shortLabel: string; icon: typeof Play }[] = [
  { key: AppTab.WORKOUT, label: 'Тренировка', shortLabel: 'Занятие', icon: Play },
  { key: AppTab.PLAN, label: 'План', shortLabel: 'План', icon: ClipboardList },
  { key: AppTab.CALENDAR, label: 'Календарь', shortLabel: 'Календарь', icon: CalendarDays },
  { key: AppTab.REPORT, label: 'Отчёт', shortLabel: 'Отчёт', icon: FileText },
  { key: AppTab.AI, label: 'AI-тренер', shortLabel: 'AI-тренер', icon: Sparkles },
];

const KEY_REMINDER_LAST_FIRED = 'lfk_reminder_last_fired_v1';

function shouldBeDark(profile: UserProfile): boolean {
  if (profile.themeMode === 'dark') return true;
  if (profile.themeMode === 'light') return false;
  const hour = new Date().getHours();
  return hour < profile.dayStartHour || hour >= profile.dayEndHour;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.WORKOUT);
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [adaptive, setAdaptive] = useState<AdaptiveState>(() =>
    loadAdaptiveState()
  );
  const [showProfile, setShowProfile] = useState(false);
  const [showGuidedPlayer, setShowGuidedPlayer] = useState(false);

  const [exercises, setExercises] = useState<Exercise[]>(() => loadExercises());
  const [planHistory, setPlanHistory] = useState<PlanSnapshot[]>(() =>
    loadPreviousPlanHistory()
  );
  const [sessions, setSessions] = useState<WorkoutSession[]>(() =>
    loadSessions()
  );
  const [wellness, setWellness] = useState<Record<string, WellnessEntry>>(() =>
    loadWellnessEntries()
  );
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysisResult | null>(() =>
    loadAiAnalysis()
  );
  const [aiChat, setAiChat] = useState<AiChatMessage[]>(() => loadAiChat());

  // IndexedDB progress media
  const [mediaItems, setMediaItems] = useState<MediaItemWithUrl[]>([]);
  const mediaUrlsRef = useRef<string[]>([]);
  const [draftMediaIds, setDraftMediaIds] = useState<string[]>([]);

  // Persisted workout draft so progress survives page reload
  const initialDraft = useRef(loadWorkoutDraft());
  const [dateIso, setDateIso] = useState(
    initialDraft.current?.dateIso ?? getTodayIso()
  );
  const [timeIso, setTimeIso] = useState(
    initialDraft.current?.timeIso ?? getCurrentTimeIso()
  );
  const [painBefore, setPainBefore] = useState(
    initialDraft.current?.painBefore ?? 0
  );
  const [painAfter, setPainAfter] = useState(
    initialDraft.current?.painAfter ?? 0
  );
  const [fatigueRpe, setFatigueRpe] = useState(
    initialDraft.current?.fatigueRpe ?? 4
  );
  const [sessionNotes, setSessionNotes] = useState(
    initialDraft.current?.sessionNotes ?? ''
  );
  const [drafts, setDrafts] = useState<Record<string, ExerciseDraft>>(
    initialDraft.current?.drafts ?? {}
  );

  // Toast snackbar
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Auto time-based Light / Dark theme toggling
  useEffect(() => {
    const applyTheme = () => {
      const dark = shouldBeDark(profile);
      document.documentElement.classList.toggle('dark', dark);
    };
    applyTheme();
    if (profile.themeMode !== 'auto') return;
    const id = window.setInterval(applyTheme, 60_000);
    return () => window.clearInterval(id);
  }, [profile.themeMode, profile.dayStartHour, profile.dayEndHour]);

  // Load IndexedDB media items with clean ObjectURL management
  const refreshMedia = useCallback(async () => {
    const list = await listMediaItems();
    const prevUrls = mediaUrlsRef.current;
    mediaUrlsRef.current = list.map((item) => item.url);
    setMediaItems(list);
    prevUrls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    void refreshMedia();
  }, [refreshMedia]);

  // In-browser reminder polling (fires once per day)
  useEffect(() => {
    if (!profile.reminders.enabled) return;
    const checkReminder = () => {
      const now = new Date();
      const iso = getTodayIso(now);
      const jsDay = now.getDay(); // 0=Sun..6=Sat
      const dayNum = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
      if (!profile.reminders.days.includes(dayNum)) return;
      const hhmm = getCurrentTimeIso(now);
      if (hhmm < profile.reminders.time) return;
      try {
        if (localStorage.getItem(KEY_REMINDER_LAST_FIRED) === iso) return;
        localStorage.setItem(KEY_REMINDER_LAST_FIRED, iso);
      } catch {
        // Ignore storage error
      }
      const alreadyDoneToday = sessions.some((s) => s.dateIso === iso);
      if (alreadyDoneToday) return;
      const text = 'Время для занятия ЛФК / тренировки. Берегите себя!';
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('ЛФК → Тренировка', { body: text });
        } catch {
          showToast(text);
        }
      } else {
        showToast(text);
      }
    };
    checkReminder();
    const id = window.setInterval(checkReminder, 60_000);
    return () => window.clearInterval(id);
  }, [profile.reminders, sessions, showToast]);

  useEffect(() => {
    saveWorkoutDraft({
      dateIso,
      timeIso,
      painBefore,
      painAfter,
      fatigueRpe,
      sessionNotes,
      drafts,
    });
  }, [dateIso, timeIso, painBefore, painAfter, fatigueRpe, sessionNotes, drafts]);

  useEffect(() => {
    saveAdaptiveState(adaptive);
  }, [adaptive]);

  const trackEvent = useCallback((event: Omit<AdaptiveEvent, 'ts'>) => {
    setAdaptive((prev) => {
      if (!prev.prefs.autoAdapt && event.type !== 'SESSION_SAVE') return prev;
      return recordAdaptiveEvent(prev, event);
    });
  }, []);

  const adaptiveSummary = useMemo(
    () =>
      analyzeAdaptiveBehavior(
        adaptive,
        exercises,
        sessions,
        profile.defaultRestSeconds,
        profile.painThreshold
      ),
    [adaptive, exercises, sessions, profile.defaultRestSeconds, profile.painThreshold]
  );

  const weekSessionsCount = useMemo(
    () => countSessionsLast7Days(sessions),
    [sessions]
  );

  const updateExercises = (next: Exercise[]) => {
    setExercises(next);
    saveExercises(next);
  };

  const handleCycleTheme = () => {
    const order: ThemeMode[] = ['auto', 'light', 'dark'];
    const idx = order.indexOf(profile.themeMode);
    const nextMode = order[(idx + 1) % order.length];
    const updated = { ...profile, themeMode: nextMode };
    setProfile(updated);
    saveProfile(updated);
    const label =
      nextMode === 'auto'
        ? `Тема: авто (${updated.dayStartHour}:00–${updated.dayEndHour}:00)`
        : nextMode === 'light'
          ? 'Тема: светлая'
          : 'Тема: тёмная';
    showToast(label);
  };

  const handleToggleVoice = () => {
    const updated = { ...profile, voiceEnabled: !profile.voiceEnabled };
    setProfile(updated);
    saveProfile(updated);
  };

  const handleUpdateReminders = (nextReminders: ReminderSettings) => {
    const updated = { ...profile, reminders: nextReminders };
    setProfile(updated);
    saveProfile(updated);
  };

  const handleSaveWellness = (entry: WellnessEntry) => {
    const updated = { ...wellness, [entry.dateIso]: entry };
    setWellness(updated);
    saveWellnessEntries(updated);
    showToast('Дневник восстановления сохранён');
  };

  const handleSaveAiAnalysis = (next: AiAnalysisResult | null) => {
    setAiAnalysis(next);
    saveAiAnalysis(next);
  };

  const handleSaveAiChat = (next: AiChatMessage[]) => {
    setAiChat(next);
    saveAiChat(next);
  };

  const handleUploadMedia = async (file: File, note: string, isDraft = false) => {
    try {
      const id = createId();
      await saveMediaItem(
        {
          id,
          dateIso: isDraft ? dateIso : getTodayIso(),
          kind: file.type.startsWith('video/') ? 'video' : 'photo',
          mimeType: file.type || 'application/octet-stream',
          fileName: file.name,
          note,
          createdAt: Date.now(),
        },
        file
      );
      if (isDraft) {
        setDraftMediaIds((prev) => [...prev, id]);
      }
      await refreshMedia();
      showToast('Файл добавлен локально');
    } catch {
      showToast('Не удалось сохранить файл на устройстве');
    }
  };

  const handleDeleteMedia = async (id: string) => {
    try {
      await deleteMediaItem(id);
      setDraftMediaIds((prev) => prev.filter((x) => x !== id));
      await refreshMedia();
      showToast('Файл удалён');
    } catch {
      showToast('Не удалось удалить файл');
    }
  };

  const handleUpdateAdaptivePrefs = (patch: Partial<AdaptivePreferences>) => {
    setAdaptive((prev) => ({
      ...prev,
      prefs: { ...prev.prefs, ...patch },
    }));
  };

  const handleResetAdaptiveData = () => {
    const fresh = defaultAdaptiveState();
    setAdaptive({
      ...fresh,
      prefs: {
        ...fresh.prefs,
        autoAdapt: adaptive.prefs.autoAdapt,
      },
    });
    showToast('Журнал поведения очищен');
  };

  const handleDismissSuggestion = (id: string) => {
    setAdaptive((prev) => ({
      ...prev,
      prefs: {
        ...prev.prefs,
        dismissedIds: prev.prefs.dismissedIds.includes(id)
          ? prev.prefs.dismissedIds
          : [...prev.prefs.dismissedIds, id],
      },
    }));
  };

  const handleApplySuggestion = (suggestion: AdaptiveSuggestion) => {
    if (suggestion.kind === 'COMPACT_ON') {
      handleUpdateAdaptivePrefs({ compactCards: true });
      showToast('Включён компактный режим карточек');
    } else if (suggestion.kind === 'COMPACT_OFF') {
      handleUpdateAdaptivePrefs({ compactCards: false });
      showToast('Включён подробный режим карточек');
    } else if (suggestion.kind === 'LARGE_CONTROLS_ON') {
      handleUpdateAdaptivePrefs({ largeControls: true });
      showToast('Кнопки подходов увеличены');
    } else if (
      suggestion.kind === 'REST_PRESET' &&
      typeof suggestion.numericValue === 'number'
    ) {
      const updated = {
        ...profile,
        defaultRestSeconds: suggestion.numericValue,
      };
      setProfile(updated);
      saveProfile(updated);
      showToast(`Отдых по умолчанию: ${suggestion.numericValue} сек`);
    } else if (
      (suggestion.kind === 'SKIP_REVIEW' ||
        suggestion.kind === 'PAIN_LIGHTEN') &&
      suggestion.exerciseId
    ) {
      const target = exercises.find((e) => e.id === suggestion.exerciseId);
      if (target) {
        const nextSets = Math.max(1, target.sets - 1);
        updateExercises(
          exercises.map((e) =>
            e.id === target.id ? { ...e, sets: nextSets } : e
          )
        );
        showToast(`«${target.name}»: снижено до ${nextSets} подх.`);
      }
    } else if (
      suggestion.kind === 'EASY_PROGRESS' &&
      suggestion.exerciseId
    ) {
      handlePromoteFromReport(
        suggestion.exerciseId,
        suggestion.exerciseName ?? ''
      );
    }
    handleDismissSuggestion(suggestion.id);
  };

  const handlePeriodChange = (period: ReportPeriod) => {
    handleUpdateAdaptivePrefs({ preferredPeriod: period });
    trackEvent({ type: 'PERIOD_SELECT' });
  };

  const handleSaveProfile = (next: UserProfile) => {
    setProfile(next);
    saveProfile(next);
    showToast('Настройки сохранены');
  };

  const handleSaveExercise = (exercise: Exercise) => {
    const exists = exercises.some((e) => e.id === exercise.id);
    const updated = exists
      ? exercises.map((e) => (e.id === exercise.id ? exercise : e))
      : [...exercises, exercise];
    updateExercises(updated);
    showToast(exists ? 'Упражнение обновлено' : 'Упражнение добавлено в план');
  };

  const handleQuickAddExercise = (exercise: Exercise) => {
    updateExercises([...exercises, exercise]);
    showToast('Добавлено в план и текущее занятие');
  };

  const handleDuplicateExercise = (exercise: Exercise) => {
    const copy: Exercise = {
      ...exercise,
      id: createId(),
      name: `${exercise.name} (копия)`,
    };
    const idx = exercises.findIndex((e) => e.id === exercise.id);
    const updated = [...exercises];
    updated.splice(idx + 1, 0, copy);
    updateExercises(updated);
    showToast('Создана копия упражнения');
  };

  const handleIncrementSets = (exercise: Exercise) => {
    if (exercise.sets >= 20) return;
    const updated = exercises.map((e) =>
      e.id === exercise.id ? { ...e, sets: e.sets + 1 } : e
    );
    updateExercises(updated);
    showToast(`${exercise.name}: теперь ${exercise.sets + 1} подх.`);
  };

  const handleDeleteExercise = (id: string) => {
    updateExercises(exercises.filter((e) => e.id !== id));
    setDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    showToast('Упражнение удалено');
  };

  const handleTogglePhase = (exercise: Exercise) => {
    const nextPhase =
      exercise.phase === ExercisePhase.LFK
        ? ExercisePhase.TRAINING
        : ExercisePhase.LFK;
    updateExercises(
      exercises.map((e) =>
        e.id === exercise.id ? { ...e, phase: nextPhase } : e
      )
    );
    showToast(
      nextPhase === ExercisePhase.TRAINING
        ? 'Переведено в «Тренировка»'
        : 'Переведено в «ЛФК»'
    );
  };

  const handlePromoteFromReport = (
    exerciseId: string,
    exerciseName: string
  ) => {
    const found = exercises.find(
      (e) => e.id === exerciseId || e.name === exerciseName
    );
    if (!found) {
      showToast('Упражнение не найдено в текущем плане');
      return;
    }
    updateExercises(
      exercises.map((e) =>
        e.id === found.id ? { ...e, phase: ExercisePhase.TRAINING } : e
      )
    );
    showToast(`«${found.name}» переведено в «Тренировка»`);
  };

  const handleMoveExercise = (id: string, direction: 'up' | 'down') => {
    const idx = exercises.findIndex((e) => e.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= exercises.length) return;
    const next = [...exercises];
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    updateExercises(next);
  };

  const saveSnapshotBeforeReplace = (current: Exercise[]) => {
    if (current.length > 0) {
      const nextHistory = [
        { savedAt: new Date().toISOString(), exercises: current },
        ...planHistory,
      ].slice(0, MAX_PLAN_SNAPSHOTS);
      setPlanHistory(nextHistory);
      savePreviousPlanHistory(nextHistory);
    }
  };

  const handleReplacePlan = (next: Exercise[]) => {
    saveSnapshotBeforeReplace(exercises);
    updateExercises(next);
    const savedCount = Math.min(MAX_PLAN_SNAPSHOTS, planHistory.length + 1);
    showToast(
      `План обновлён (${next.length} упр.) — в истории откатов: ${savedCount}`
    );
  };

  const handleRollbackPlan = () => {
    if (planHistory.length === 0) return;
    const [latest, ...rest] = planHistory;
    updateExercises(latest.exercises);
    setPlanHistory(rest);
    savePreviousPlanHistory(rest);
    showToast(
      rest.length > 0
        ? `Предыдущий план восстановлен (осталось откатов: ${rest.length})`
        : 'Предыдущий план восстановлен'
    );
  };

  const handleAppendPlan = (items: Exercise[]) => {
    updateExercises([...exercises, ...items]);
    showToast(`Добавлено упражнений: ${items.length}`);
  };

  const handleApplyTemplate = (
    template: PlanTemplate,
    mode: 'replace' | 'append'
  ) => {
    const items = instantiateTemplate(template);
    if (mode === 'replace') {
      saveSnapshotBeforeReplace(exercises);
      updateExercises(items);
      showToast(`Загружен набор «${template.title}»`);
    } else {
      updateExercises([...exercises, ...items]);
      showToast(`Добавлен набор «${template.title}»`);
    }
  };

  const resetDraft = () => {
    setDateIso(getTodayIso());
    setTimeIso(getCurrentTimeIso());
    setPainBefore(0);
    setPainAfter(0);
    setFatigueRpe(4);
    setSessionNotes('');
    setDrafts({});
    setDraftMediaIds([]);
    clearWorkoutDraft();
  };

  const handleSaveSession = async (session: WorkoutSession) => {
    const updated = [session, ...sessions].sort((a, b) =>
      `${b.dateIso} ${b.timeIso}`.localeCompare(`${a.dateIso} ${a.timeIso}`)
    );
    setSessions(updated);
    saveSessions(updated);
    if (draftMediaIds.length > 0) {
      try {
        await linkMediaToSession(draftMediaIds, session.id);
        await refreshMedia();
      } catch {
        // Ignore link error
      }
    }
    trackEvent({ type: 'SESSION_SAVE' });
    resetDraft();
    showToast('Тренировка сохранена в историю');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSession = (id: string) => {
    const updated = sessions.filter((s) => s.id !== id);
    setSessions(updated);
    saveSessions(updated);
    showToast('Запись удалена из истории');
  };

  const handleExportBackup = () => {
    const json = createBackupJson(profile, exercises, sessions, wellness);
    const fileName = `lfk_backup_${getTodayIso()}.json`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Копия сохранена: ${fileName}`);
  };

  const handleImportBackup = (rawJson: string) => {
    const parsed = parseBackupJson(rawJson);
    if (!parsed) {
      showToast('Не удалось прочитать файл копии');
      return;
    }
    setProfile(parsed.profile);
    saveProfile(parsed.profile);
    setExercises(parsed.exercises);
    saveExercises(parsed.exercises);
    setSessions(parsed.sessions);
    saveSessions(parsed.sessions);
    setWellness(parsed.wellness);
    saveWellnessEntries(parsed.wellness);
    setShowProfile(false);
    showToast(`Восстановлено записей: ${parsed.sessions.length}`);
  };

  const ThemeIcon =
    profile.themeMode === 'auto'
      ? SunMoon
      : profile.themeMode === 'light'
        ? Sun
        : Moon;

  return (
    <div className="min-h-screen bg-[#F4F7F6] text-[#16201C] transition-colors dark:bg-[#0F1614] dark:text-[#EBF2EF]">
      {/* Top Bar: 3 zones on desktop, compact bar on mobile */}
      <header className="sticky top-0 z-30 border-b border-[#E0E7E4] bg-white/95 backdrop-blur-md dark:border-[#263530] dark:bg-[#141D1A]/95">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-16 lg:gap-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab(AppTab.WORKOUT)}
            className="text-base font-bold tracking-tight text-[#16201C] whitespace-nowrap shrink-0 dark:text-[#EBF2EF] lg:text-lg"
          >
            ЛФК → Тренировка
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            className="hidden h-full items-center gap-6 lg:flex"
            aria-label="Основная навигация"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key);
                    trackEvent({ type: 'TAB_SWITCH' });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#1F6F5C] dark:text-[#43B398]'
                      : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-t-full bg-[#1F6F5C] dark:bg-[#43B398]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme cycle + Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCycleTheme}
              title={`Тема: ${profile.themeMode === 'auto' ? 'авто по часам' : profile.themeMode === 'light' ? 'светлая' : 'тёмная'}`}
              aria-label="Переключить тему"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] text-[#55625D] transition-colors hover:border-[#1F6F5C]/40 hover:text-[#16201C] dark:border-[#263530] dark:bg-[#17211E] dark:text-[#9BAFA7] dark:hover:border-[#43B398]/50 dark:hover:text-[#EBF2EF]"
            >
              <ThemeIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              aria-label="Профиль и настройки"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 py-1.5 text-xs font-semibold text-[#16201C] transition-colors hover:border-[#1F6F5C]/40 hover:bg-white dark:border-[#263530] dark:bg-[#17211E] dark:text-[#EBF2EF] dark:hover:border-[#43B398]/50 whitespace-nowrap shrink-0"
            >
              <User className="h-3.5 w-3.5 text-[#1F6F5C] dark:text-[#43B398]" />
              <span className="max-w-[110px] truncate">
                {profile.name.trim() ? profile.name.trim() : 'Профиль'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        {activeTab === AppTab.WORKOUT && (
          <WorkoutView
            profile={profile}
            weekSessionsCount={weekSessionsCount}
            exercises={exercises}
            dateIso={dateIso}
            timeIso={timeIso}
            painBefore={painBefore}
            painAfter={painAfter}
            fatigueRpe={fatigueRpe}
            sessionNotes={sessionNotes}
            drafts={drafts}
            wellnessEntry={wellness[dateIso]}
            draftMediaCount={draftMediaIds.length}
            onSaveWellness={handleSaveWellness}
            onOpenGuidedPlayer={() => setShowGuidedPlayer(true)}
            onUploadDraftMedia={(file, note) => handleUploadMedia(file, note, true)}
            onChangeDateIso={setDateIso}
            onChangeTimeIso={setTimeIso}
            onChangePainBefore={setPainBefore}
            onChangePainAfter={setPainAfter}
            onChangeFatigueRpe={setFatigueRpe}
            onChangeSessionNotes={setSessionNotes}
            onUpdateDraft={(id, next) =>
              setDrafts((prev) => ({ ...prev, [id]: next }))
            }
            onQuickAddExercise={handleQuickAddExercise}
            onResetDraft={() => {
              resetDraft();
              showToast('Форма тренировки очищена');
            }}
            onSaveSession={(session) => {
              void handleSaveSession(session);
            }}
            onGoToPlan={() => setActiveTab(AppTab.PLAN)}
            onOpenProfile={() => setShowProfile(true)}
            compactCards={adaptive.prefs.compactCards}
            largeControls={adaptive.prefs.largeControls}
            topSuggestion={
              adaptive.prefs.autoAdapt
                ? adaptiveSummary.suggestions[0] ?? null
                : null
            }
            onApplySuggestion={handleApplySuggestion}
            onDismissSuggestion={handleDismissSuggestion}
            onTrackEvent={trackEvent}
          />
        )}

        {activeTab === AppTab.PLAN && (
          <PlanView
            exercises={exercises}
            onSaveExercise={handleSaveExercise}
            onDeleteExercise={handleDeleteExercise}
            onDuplicateExercise={handleDuplicateExercise}
            onIncrementSets={handleIncrementSets}
            onTogglePhase={handleTogglePhase}
            onMoveExercise={handleMoveExercise}
            onReplacePlan={handleReplacePlan}
            onAppendPlan={handleAppendPlan}
            onApplyTemplate={handleApplyTemplate}
            canRollback={planHistory.length > 0}
            rollbackCount={planHistory.length}
            onRollbackPlan={handleRollbackPlan}
          />
        )}

        {activeTab === AppTab.CALENDAR && (
          <CalendarView
            profile={profile}
            sessions={sessions}
            wellness={wellness}
            onUpdateReminders={handleUpdateReminders}
            onNotify={showToast}
          />
        )}

        {activeTab === AppTab.REPORT && (
          <ReportView
            profile={profile}
            sessions={sessions}
            currentPlan={exercises}
            wellness={wellness}
            mediaItems={mediaItems}
            preferredPeriod={adaptive.prefs.preferredPeriod}
            adaptiveSummary={adaptiveSummary}
            onChangePeriod={handlePeriodChange}
            onApplySuggestion={handleApplySuggestion}
            onDismissSuggestion={handleDismissSuggestion}
            onDeleteSession={handleDeleteSession}
            onPromoteExercise={handlePromoteFromReport}
            onUploadMedia={(file, note) => handleUploadMedia(file, note, false)}
            onDeleteMedia={handleDeleteMedia}
            onNotify={showToast}
          />
        )}

        {activeTab === AppTab.AI && (
          <AiCoachView
            profile={profile}
            exercises={exercises}
            sessions={sessions}
            wellness={wellness}
            adaptiveSummary={adaptiveSummary}
            analysis={aiAnalysis}
            chatMessages={aiChat}
            canRollback={planHistory.length > 0}
            rollbackCount={planHistory.length}
            onSaveAnalysis={handleSaveAiAnalysis}
            onSaveChat={handleSaveAiChat}
            onApplyProposedPlan={(nextPlan) => {
              handleReplacePlan(nextPlan);
              setActiveTab(AppTab.PLAN);
            }}
            onRollbackPlan={handleRollbackPlan}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (5 tabs) */}
      <nav
        aria-label="Мобильная навигация"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E0E7E4] bg-white/95 backdrop-blur-md pb-safe dark:border-[#263530] dark:bg-[#141D1A]/95 lg:hidden"
      >
        <div className="grid h-[60px] grid-cols-5 items-center">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#1F6F5C] dark:text-[#43B398]'
                    : 'text-[#55625D] hover:text-[#16201C] dark:text-[#9BAFA7] dark:hover:text-[#EBF2EF]'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[10px] font-medium whitespace-nowrap">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {showGuidedPlayer && (
        <GuidedPlayerModal
          exercises={exercises}
          drafts={drafts}
          profile={profile}
          onUpdateDraft={(id, next) =>
            setDrafts((prev) => ({ ...prev, [id]: next }))
          }
          onToggleVoice={handleToggleVoice}
          onClose={() => setShowGuidedPlayer(false)}
          onFinish={() => {
            setShowGuidedPlayer(false);
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          }}
        />
      )}

      {showProfile && (
        <ProfileModal
          profile={profile}
          adaptivePrefs={adaptive.prefs}
          adaptiveSummary={adaptiveSummary}
          onUpdateAdaptivePrefs={handleUpdateAdaptivePrefs}
          onResetAdaptiveData={handleResetAdaptiveData}
          onSaveProfile={handleSaveProfile}
          onApplyTemplate={handleApplyTemplate}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onClose={() => setShowProfile(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#16201C] px-4 py-2.5 text-sm font-medium text-white shadow-lg whitespace-nowrap dark:bg-[#EBF2EF] dark:text-[#0F1614] lg:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
