import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractApiError(err: unknown): { status: number; message: string } {
  const msg =
    err instanceof Error ? err.message : 'Неизвестная ошибка AI-сервиса';
  if (msg.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message:
        'Ключ Gemini API не настроен. Проверьте его в панели Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Превышен лимит запросов к AI. Подождите немного или проверьте тариф ключа.',
    };
  }
  if (
    msg.includes('403') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 403,
      message:
        'Проблема с доступом Gemini API. Проверьте ключ в панели Settings > Secrets.',
    };
  }
  return { status: 502, message: `Ошибка AI-сервиса: ${msg}` };
}

const ANALYZE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Краткий понятный вывод по неделе/периоду на русском языке.',
    },
    painTrend: {
      type: 'string',
      description: 'Разбор динамики боли до/после и в конкретных упражнениях.',
    },
    recoveryInsight: {
      type: 'string',
      description:
        'Связь тренировок, сна, стресса и утренней скованности (если данные есть).',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Важные предупреждения по безопасности и боли.',
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '3–5 конкретных практических шагов на следующую неделю.',
    },
    proposedPlan: {
      type: 'array',
      description: 'Обновлённый план упражнений на следующую неделю.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          phase: { type: 'string', enum: ['LFK', 'TRAINING'] },
          sets: { type: 'integer' },
          repsOrDuration: { type: 'string' },
          targetWeightKg: { type: 'number' },
          notes: { type: 'string' },
          changeReason: { type: 'string' },
        },
        required: ['name', 'phase', 'sets', 'repsOrDuration', 'notes', 'changeReason'],
      },
    },
  },
  required: [
    'summary',
    'painTrend',
    'recoveryInsight',
    'warnings',
    'recommendations',
    'proposedPlan',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    try {
      const { reportText, wellnessSummary, extraQuestion } = req.body ?? {};
      if (typeof reportText !== 'string' || !reportText.trim()) {
        res.status(400).json({ error: 'Пустой текст отчёта для анализа.' });
        return;
      }

      const ai = getAiClient();
      const userPrompt = [
        'Проанализируй данные пользователя и верни структурированный разбор и обновлённый план.',
        '',
        '=== ОТЧЁТ ТРЕНИРОВОК И ПРОФИЛЬ ===',
        reportText.slice(0, 24000),
        wellnessSummary
          ? `\n=== ДНЕВНИК ВОССТАНОВЛЕНИЯ (СОН / СТРЕСС / СКОВАННОСТЬ) ===\n${String(wellnessSummary).slice(0, 6000)}`
          : '',
        extraQuestion
          ? `\n=== ДОПОЛНИТЕЛЬНЫЙ ВОПРОС ПОЛЬЗОВАТЕЛЯ ===\n${String(extraQuestion).slice(0, 1000)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Ты бережный и грамотный специалист по ЛФК и адаптивным тренировкам. ' +
          'Отвечай ТОЛЬКО на русском языке в формате заданной JSON-схемы. ' +
          'Не ставь медицинских диагнозов и не назначай лекарства; при острой/нарастающей боли (>= порога пользователя) обязательно рекомендуй очную консультацию врача. ' +
          'Сохраняй безопасную прогрессию: если боль >= порога или заметно выросла после занятия, облегчи упражнение (меньше подходов/повторов или замени на более щадящий вариант ЛФК). ' +
          'Если боль <= 2/10 и упражнение уверенно выполняется, предложи плавный рост (повторы, время, небольшой вес или перевод из LFK в TRAINING). ' +
          'Учитывай сон, стресс, скованность, привычный темп, комментарии и ограничения пользователя. ' +
          'В proposedPlan всегда возвращай 4–7 чётких упражнений с кратким понятным changeReason (что и почему изменено). ' +
          'Если целевой вес не нужен (упражнение с собственным весом), указывай 0.',
        input: userPrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYZE_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI вернул пустой ответ. Попробуйте ещё раз.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        res.status(502).json({ error: 'Не удалось разобрать ответ AI. Повторите попытку.' });
        return;
      }

      res.json({ analysis: parsed, analyzedAt: new Date().toISOString() });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const { messages, contextText } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Не передано сообщение для чата.' });
        return;
      }

      const ai = getAiClient();
      const recentMessages = messages.slice(-12).filter(
        (m): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(
            m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim()
          )
      );

      if (recentMessages.length === 0) {
        res.status(400).json({ error: 'Пустое сообщение.' });
        return;
      }

      const formattedConversation = recentMessages
        .map((m) =>
          m.role === 'user'
            ? `Пользователь: ${m.content.trim().slice(0, 2000)}`
            : `Тренер: ${m.content.trim().slice(0, 2000)}`
        )
        .join('\n\n');

      const input = [
        contextText
          ? `Контекст пользователя (профиль, план, свежие тренировки, сон и стресс):\n${String(contextText).slice(0, 20000)}\n`
          : '',
        'История диалога:',
        formattedConversation,
        '\nОтветь на последнее сообщение пользователя кратко, понятно и по делу (обычно 3–7 предложений или короткий список).',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Ты персональный AI-тренер по ЛФК и плавному переходу к тренировкам. ' +
          'Отвечай по-русски, спокойно, понятно и практично, опираясь на переданный контекст пользователя (боль, сон, стресс, скованность, веса, ограничения, темп). ' +
          'Не ставь диагнозы, при тревожных симптомах (острая/иррадиирующая боль, онемение, отёк, высокая температура) советуй обратиться к врачу. ' +
          'Не используй громоздкие шаблоны и канцелярит.',
        input,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'AI вернул пустой ответ.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect() inside /@vite/client even when
    // hmr: false and ws: false are configured in middlewareMode. Serve the real
    // client module with the WebSocket connect call disabled so proxied dev
    // previews never emit WebSocket connection errors.
    app.get('/@vite/client', async (req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl);
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
