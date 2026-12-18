import { ExercisePhase, FocusArea } from './types';

export interface LibraryExercise {
  id: string;
  name: string;
  zone: FocusArea;
  phase: ExercisePhase;
  difficulty: 'Лёгкий' | 'Средний' | 'Продвинутый';
  defaultSets: number;
  defaultReps: string;
  defaultWeightKg?: number;
  imageUrl?: string;
  shortDesc: string;
  steps: string[];
  breathing: string;
  mistakes: string[];
  contraindications?: FocusArea[];
  movementTags?: string[];
}

export const EXERCISE_LIBRARY: LibraryExercise[] = [
  {
    id: 'lib-cat-cow',
    name: 'Кошка–корова',
    zone: 'LOWER_BACK',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 2,
    defaultReps: '10 раз',
    imageUrl: '/src/assets/images/exercise_cat_cow_1797622002781.jpg',
    shortDesc: 'Мягкая мобилизация позвоночника и снятие утренней скованности.',
    steps: [
      'Встаньте на четвереньки: ладони строго под плечами, колени под тазом.',
      'На выдохе плавно округлите спину вверх и опустите голову.',
      'На вдохе мягко прогнитесь в грудном отделе, не заламывая поясницу.',
      'Двигайтесь медленно, без рывков и боли.',
    ],
    breathing: 'Вдох — мягкое раскрытие, выдох — округление спины.',
    mistakes: [
      'Слишком глубокий прогиб в пояснице.',
      'Спешка и задержка дыхания.',
      'Блокировка локтей в переразгибании.',
    ],
    contraindications: [],
    movementTags: ['flexion', 'extension', 'quadruped', 'kneeling'],
  },
  {
    id: 'lib-glute-bridge',
    name: 'Ягодичный мостик',
    zone: 'LOWER_BACK',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 3,
    defaultReps: '12 раз',
    imageUrl: '/src/assets/images/exercise_glute_bridge_1797622003537.jpg',
    shortDesc: 'Безопасное включение ягодиц и задней поверхности бедра.',
    steps: [
      'Лягте на спину, согните колени, стопы поставьте на ширине таза.',
      'Опираясь на пятки, плавно поднимите таз до прямой линии плечи–таз–колени.',
      'Сделайте паузу 2 секунды наверху, напрягая ягодицы.',
      'Медленно опустите таз на пол.',
    ],
    breathing: 'Выдох на подъёме, спокойный вдох на опускании.',
    mistakes: [
      'Переразгибание поясницы в верхней точке.',
      'Отрыв пяток от пола.',
      'Сведение коленей внутрь.',
    ],
    contraindications: [],
    movementTags: ['hip_extension', 'supine'],
  },
  {
    id: 'lib-bird-dog',
    name: 'Птица–собака (Bird-Dog)',
    zone: 'LOWER_BACK',
    phase: ExercisePhase.LFK,
    difficulty: 'Средний',
    defaultSets: 3,
    defaultReps: '8 раз на сторону',
    imageUrl: '/src/assets/images/exercise_bird_dog_1797622002717.jpg',
    shortDesc: 'Стабилизация поясницы и глубоких мышц кора в диагонали.',
    steps: [
      'Исходное положение — на четвереньках, взгляд в пол перед собой.',
      'Слегка напрягите пресс, удерживая позвоночник ровным.',
      'Одновременно вытяните правую руку вперёд и левую ногу назад до параллели с полом.',
      'Задержитесь на 2–3 секунды и плавно вернитесь, затем смените сторону.',
    ],
    breathing: 'Выдох при вытяжении, вдох при возврате.',
    mistakes: [
      'Прогиб поясницы при подъёме ноги слишком высоко.',
      'Разворот таза в сторону.',
      'Запрокидывание головы вверх.',
    ],
    contraindications: [],
    movementTags: ['quadruped', 'kneeling', 'shoulder_support', 'extension'],
  },
  {
    id: 'lib-dead-bug',
    name: 'Мёртвый жук (Dead Bug)',
    zone: 'GENERAL',
    phase: ExercisePhase.TRAINING,
    difficulty: 'Средний',
    defaultSets: 3,
    defaultReps: '8 раз на сторону',
    imageUrl: '/src/assets/images/exercise_dead_bug_1797622004109.jpg',
    shortDesc: 'Тренировка анти-разгибания поясницы и координации корпуса.',
    steps: [
      'Лягте на спину, поднимите руки вверх, а ноги согните в коленях под 90°.',
      'Мягко прижмите поясницу к коврику.',
      'Медленно опустите правую руку назад и выпрямите левую ногу над полом.',
      'Вернитесь в центр, не отрывая поясницу, и повторите другой стороной.',
    ],
    breathing: 'Длинный контролируемый выдох при вытяжении конечности.',
    mistakes: [
      'Отрыв поясницы и появление просвета под спиной.',
      'Слишком низкое опускание ноги до потери контроля.',
    ],
    contraindications: [],
    movementTags: ['core', 'supine', 'flexion'],
  },
  {
    id: 'lib-chin-tuck',
    name: 'Двойной подбородок (Chin Tuck)',
    zone: 'NECK_SHOULDERS',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 3,
    defaultReps: '10 раз',
    imageUrl: '/src/assets/images/exercise_chin_tuck_1797622004181.jpg',
    shortDesc: 'Разгрузка шеи и возвращение головы в нейтральное положение.',
    steps: [
      'Сядьте ровно с опорой на седалищные бугры, плечи опущены.',
      'Глядя прямо перед собой, мягко сдвиньте подбородок горизонтально назад.',
      'Задержитесь на 2–3 секунды, чувствуя лёгкое вытяжение задней поверхности шеи.',
      'Плавно расслабьтесь и повторите.',
    ],
    breathing: 'Спокойное ровное дыхание без задержек.',
    mistakes: [
      'Наклон головы вниз вместо горизонтального сдвига.',
      'Подъём плеч к ушам.',
    ],
    contraindications: [],
    movementTags: ['neck', 'seated'],
  },
  {
    id: 'lib-side-plank',
    name: 'Боковая планка с колен',
    zone: 'LOWER_BACK',
    phase: ExercisePhase.TRAINING,
    difficulty: 'Средний',
    defaultSets: 2,
    defaultReps: '25 сек на сторону',
    imageUrl: '/src/assets/images/exercise_side_plank_1797622004296.jpg',
    shortDesc: 'Безопасное укрепление косых мышц живота и стабилизаторов таза.',
    steps: [
      'Лягте на бок, локоть поставьте строго под плечом, колени согните.',
      'Поднимите таз, выстроив прямую линию от головы до коленей.',
      'Удерживайте положение указанное время без провала таза.',
      'Плавно опуститесь и повторите на другую сторону.',
    ],
    breathing: 'Короткое ровное дыхание без напряжения в шее.',
    mistakes: [
      'Провал плеча к уху.',
      'Смещение таза назад или вперёд.',
    ],
    contraindications: ['SHOULDER'],
    movementTags: ['plank', 'side_plank', 'shoulder_support', 'core_lateral', 'isometric_hold'],
  },
  {
    id: 'lib-heel-slides',
    name: 'Скольжение пяткой (Heel Slides)',
    zone: 'KNEE',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 2,
    defaultReps: '12 раз на ногу',
    shortDesc: 'Щадящее восстановление сгибания коленного сустава.',
    steps: [
      'Лягте на спину с выпрямленными ногами.',
      'Медленно подтяните пятку к ягодице, скользя по полу или коврику.',
      'Остановитесь в точке лёгкого натяжения без острой боли.',
      'Плавно выпрямите ногу обратно.',
    ],
    breathing: 'Свободное дыхание, расслабляйте стопу.',
    mistakes: [
      'Слишком резкое подтягивание через боль.',
      'Перекос таза.',
    ],
    contraindications: [],
    movementTags: ['knee_flexion', 'supine'],
  },
  {
    id: 'lib-quad-iso',
    name: 'Изометрия квадрицепса',
    zone: 'KNEE',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 3,
    defaultReps: '40 сек',
    shortDesc: 'Активация передней поверхности бедра без нагрузки на хрящ.',
    steps: [
      'Сядьте на пол, выпрямив ноги; под колено можно подложить небольшой валик.',
      'Мягко напрягите бедро, слегка вдавливая подколенную область вниз.',
      'Удерживайте напряжение 5 секунд, затем полностью расслабьтесь на 3 секунды.',
    ],
    breathing: 'Не задерживайте дыхание во время напряжения.',
    mistakes: [
      'Усиление боли внутри колена.',
      'Напряжение спины и шеи вместо бедра.',
    ],
    contraindications: [],
    movementTags: ['knee_iso', 'seated', 'isometric_hold'],
  },
  {
    id: 'lib-wall-sit',
    name: 'Полуприсед к стене (Wall Sit)',
    zone: 'KNEE',
    phase: ExercisePhase.TRAINING,
    difficulty: 'Средний',
    defaultSets: 2,
    defaultReps: '30 сек',
    shortDesc: 'Контролируемое укрепление ног и стабилизация колена.',
    steps: [
      'Прижмите спину к стене, стопы выведите немного вперёд.',
      'Опуститесь в комфортный неглубокий угол (не обязательно 90°).',
      'Держите колени направленными строго по носкам.',
    ],
    breathing: 'Ровное глубокое дыхание.',
    mistakes: [
      'Завал коленей внутрь.',
      'Упор руками в бёдра.',
    ],
    contraindications: [],
    movementTags: ['squat', 'knee_load', 'deep_knee', 'isometric_hold'],
  },
  {
    id: 'lib-pendulum',
    name: 'Маятник рукой',
    zone: 'SHOULDER',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 2,
    defaultReps: '45 сек на сторону',
    shortDesc: 'Мягкая декомпрессия плечевого сустава при скованности.',
    steps: [
      'Обопритесь здоровой рукой о стол или спинку стула и слегка наклонитесь.',
      'Расслабьте рабочую руку и позвольте ей свободно свисать вниз.',
      'Мягким покачиванием корпуса задайте лёгкие круги рукой.',
    ],
    breathing: 'Медленное расслабляющее дыхание.',
    mistakes: [
      'Активное вращение плечом за счёт мышц вместо инерции.',
      'Напряжение кисти и предплечья.',
    ],
    contraindications: [],
    movementTags: ['shoulder_mobility', 'decompression'],
  },
  {
    id: 'lib-wall-slides',
    name: 'Скольжение руками по стене',
    zone: 'SHOULDER',
    phase: ExercisePhase.LFK,
    difficulty: 'Средний',
    defaultSets: 3,
    defaultReps: '10 раз',
    shortDesc: 'Улучшение подвижности плеч и контроля лопаток.',
    steps: [
      'Встаньте спиной к стене, стопы на 10–15 см вперёд.',
      'Прижмите лопатки и предплечья к стене в удобной высоте.',
      'Плавно скользите руками вверх до комфортной точки, не задирая плечи.',
    ],
    breathing: 'Выдох на подъёме рук, вдох на опускании.',
    mistakes: [
      'Сильный прогиб поясницы при отрыве рёбер.',
      'Болезненный щелчок в верхней точке.',
    ],
    contraindications: [],
    movementTags: ['overhead', 'shoulder_elevation', 'scapular'],
  },
  {
    id: 'lib-band-ext-rot',
    name: 'Внешняя ротация с лентой',
    zone: 'SHOULDER',
    phase: ExercisePhase.TRAINING,
    difficulty: 'Средний',
    defaultSets: 3,
    defaultReps: '12 раз на руку',
    defaultWeightKg: 2,
    shortDesc: 'Укрепление вращательной манжеты плеча.',
    steps: [
      'Встаньте прямо, согните локти под 90° и прижмите их к корпусу.',
      'Возьмите лёгкую эспандер-ленту (или гантель малого веса лёжа на боку).',
      'Плавно отведите предплечье наружу, удерживая локоть прижатым к боку.',
      'Медленно вернитесь в исходное положение.',
    ],
    breathing: 'Выдох при раскрытии, вдох на возврате.',
    mistakes: [
      'Отрыв локтя от корпуса.',
      'Слишком большое сопротивление с рывком.',
    ],
    contraindications: [],
    movementTags: ['shoulder_rotation', 'band', 'resistance'],
  },
  {
    id: 'lib-thoracic-open',
    name: 'Раскрытие грудного отдела лёжа',
    zone: 'NECK_SHOULDERS',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 2,
    defaultReps: '8 раз на сторону',
    shortDesc: 'Снятие сутулости и улучшение ротации грудной клетки.',
    steps: [
      'Лягте на бок, колени согните перед собой, руки вытяните вместе.',
      'На вдохе откройте верхнюю руку дугой назад, сопровождая взглядом.',
      'Задержитесь на 2 секунды и на выдохе плавно закройте руку обратно.',
    ],
    breathing: 'Глубокий вдох при раскрытии грудной клетки.',
    mistakes: [
      'Отрыв верхнего колена от нижнего.',
      'Рывок в плечевом суставе.',
    ],
    contraindications: ['LOWER_BACK'],
    movementTags: ['rotation', 'twist', 'thoracic_rotation'],
  },
  {
    id: 'lib-breathing-relax',
    name: 'Диафрагмальное дыхание',
    zone: 'GENERAL',
    phase: ExercisePhase.LFK,
    difficulty: 'Лёгкий',
    defaultSets: 2,
    defaultReps: '60 сек',
    shortDesc: 'Снижение стресса и мышечного тонуса после тренировки.',
    steps: [
      'Лягте удобно на спину или сядьте с прямой спиной.',
      'Одну руку положите на живот, вторую на грудь.',
      'Медленно вдыхайте через нос на 4 счёта, мягко наполняя живот.',
      'Плавно выдыхайте на 6 счётов, отпуская напряжение в плечах и челюсти.',
    ],
    breathing: 'Соотношение примерно 4 сек вдох / 6 сек выдох.',
    mistakes: [
      'Форсированный глубокий вдох до головокружения.',
      'Подъём плеч на вдохе.',
    ],
    contraindications: [],
    movementTags: ['breathing', 'relaxation'],
  },
];

export function findLibraryImage(exerciseName: string): string | undefined {
  const norm = exerciseName.toLowerCase();
  const match = EXERCISE_LIBRARY.find(
    (item) =>
      item.imageUrl &&
      (item.name.toLowerCase() === norm ||
        norm.includes(item.name.toLowerCase().split('(')[0].trim()))
  );
  return match?.imageUrl;
}
