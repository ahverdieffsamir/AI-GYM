import { Exercise, ExercisePhase, FocusArea } from './types';
import { createId } from './storage';

export interface PlanTemplate {
  id: FocusArea;
  title: string;
  description: string;
  exercises: Omit<Exercise, 'id'>[];
}

export const PLAN_TEMPLATES: PlanTemplate[] = [
  {
    id: 'GENERAL',
    title: 'Базовый старт (ЛФК)',
    description: 'Мягкая мобилизация, кор и восстановление дыхания на каждый день.',
    exercises: [
      {
        name: 'Кошка–корова',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '10 раз',
        notes: 'Плавно, без резкой боли, в такт дыханию',
        schedule: 'DAILY',
      },
      {
        name: 'Ягодичный мостик',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '12 раз',
        notes: 'Пауза 2 сек в верхней точке',
        schedule: 'ANY',
      },
      {
        name: 'Птица–собака (Bird-Dog)',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '8 раз на сторону',
        notes: 'Держать поясницу нейтральной',
        schedule: 'ANY',
      },
      {
        name: 'Мёртвый жук (Dead Bug)',
        phase: ExercisePhase.TRAINING,
        sets: 3,
        repsOrDuration: '8 раз на сторону',
        notes: 'Поясница прижата к полу',
        schedule: 'MWF',
      },
      {
        name: 'Дыхание и мягкая растяжка',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '60 сек',
        notes: 'Медленный выдох, расслабление',
        schedule: 'DAILY',
      },
    ],
  },
  {
    id: 'LOWER_BACK',
    title: 'Поясница и кор',
    description: 'Стабилизация позвоночника и снятие напряжения без осевой нагрузки.',
    exercises: [
      {
        name: 'Кошка–корова',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '10 раз',
        notes: 'Работайте в комфортной амплитуде без прострелов',
        schedule: 'DAILY',
      },
      {
        name: 'Наклон таза лёжа',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '12 раз',
        notes: 'Мягко прижимайте поясницу на выдохе',
        schedule: 'DAILY',
      },
      {
        name: 'Птица–собака (Bird-Dog)',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '8 раз на сторону',
        notes: 'Без прогиба в пояснице, пауза 2 сек',
        schedule: 'MWF',
      },
      {
        name: 'Ягодичный мостик',
        phase: ExercisePhase.TRAINING,
        sets: 3,
        repsOrDuration: '12 раз',
        notes: 'Включайте ягодицы, не переразгибайте поясницу',
        schedule: 'MWF',
      },
      {
        name: 'Боковая планка с колен',
        phase: ExercisePhase.TRAINING,
        sets: 2,
        repsOrDuration: '20 сек на сторону',
        notes: 'Ровная линия корпуса, спокойное дыхание',
        schedule: 'TTS',
      },
      {
        name: 'Поза ребёнка',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '45 сек',
        notes: 'Мягкая разгрузка в конце занятия',
        schedule: 'DAILY',
      },
    ],
  },
  {
    id: 'NECK_SHOULDERS',
    title: 'Шея и верх спины',
    description: 'Снятие зажимов, подвижность грудного отдела и контроль лопаток.',
    exercises: [
      {
        name: 'Двойной подбородок (Chin Tuck)',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '10 раз',
        notes: 'Мягкое движение назад, без запрокидывания головы',
        schedule: 'DAILY',
      },
      {
        name: 'Круги плечами назад',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '12 раз',
        notes: 'Медленно, с акцентом на опускание лопаток',
        schedule: 'DAILY',
      },
      {
        name: 'Раскрытие грудного отдела лёжа на боку',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '8 раз на сторону',
        notes: 'Колени прижаты к полу, взгляд следует за рукой',
        schedule: 'ANY',
      },
      {
        name: 'Сведение лопаток (Y-W)',
        phase: ExercisePhase.TRAINING,
        sets: 3,
        repsOrDuration: '10 раз',
        notes: 'Шея длинная и расслабленная',
        schedule: 'MWF',
      },
      {
        name: 'Мягкая растяжка трапеции',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '30 сек на сторону',
        notes: 'Без рывков, только лёгкое натяжение',
        schedule: 'DAILY',
      },
    ],
  },
  {
    id: 'KNEE',
    title: 'Колено',
    description: 'Безопасная активация бедра и контроль стабильности сустава.',
    exercises: [
      {
        name: 'Скольжение пяткой (Heel Slides)',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '12 раз на ногу',
        notes: 'Плавно сгибайте колено в комфортной амплитуде',
        schedule: 'DAILY',
      },
      {
        name: 'Изометрия квадрицепса',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '8 × 5 сек',
        notes: 'Лёгкое напряжение передней поверхности бедра',
        schedule: 'DAILY',
      },
      {
        name: 'Подъём прямой ноги лёжа',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '10 раз на ногу',
        notes: 'Колено выпрямлено, контролируйте опускание',
        schedule: 'MWF',
      },
      {
        name: 'Ягодичный мостик',
        phase: ExercisePhase.TRAINING,
        sets: 3,
        repsOrDuration: '12 раз',
        notes: 'Стопы устойчиво на полу, колени не заваливать внутрь',
        schedule: 'MWF',
      },
      {
        name: 'Полуприсед к стене (Wall Sit)',
        phase: ExercisePhase.TRAINING,
        sets: 2,
        repsOrDuration: '25 сек',
        notes: 'Угол в колене без острой боли',
        schedule: 'TTS',
      },
    ],
  },
  {
    id: 'SHOULDER',
    title: 'Плечевой сустав',
    description: 'Бережное возвращение подвижности и укрепление ротаторов.',
    exercises: [
      {
        name: 'Маятник рукой',
        phase: ExercisePhase.LFK,
        sets: 2,
        repsOrDuration: '45 сек на сторону',
        notes: 'Полностью расслабленная рука, движение корпусом',
        schedule: 'DAILY',
      },
      {
        name: 'Скольжение руками по стене (Wall Slides)',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '10 раз',
        notes: 'Поднимайте руки до комфортной высоты',
        schedule: 'ANY',
      },
      {
        name: 'Ретракция лопаток стоя',
        phase: ExercisePhase.LFK,
        sets: 3,
        repsOrDuration: '12 раз',
        notes: 'Плечи вниз, пауза 2 сек',
        schedule: 'DAILY',
      },
      {
        name: 'Внешняя ротация с лёгкой лентой',
        phase: ExercisePhase.TRAINING,
        sets: 3,
        repsOrDuration: '12 раз на руку',
        notes: 'Локоть прижат к корпусу, медленный возврат',
        schedule: 'MWF',
      },
      {
        name: 'Отжимания от стены',
        phase: ExercisePhase.TRAINING,
        sets: 2,
        repsOrDuration: '10 раз',
        notes: 'Контроль лопаток, без зажима в плече',
        schedule: 'TTS',
      },
    ],
  },
];

export function instantiateTemplate(template: PlanTemplate): Exercise[] {
  return template.exercises.map((item) => ({
    ...item,
    id: createId(),
  }));
}
