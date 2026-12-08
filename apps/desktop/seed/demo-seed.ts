import {
  addDaysToLocalDate,
  buildCoachContext,
  isoWeekday,
  isStepsHabit,
  ConflictError,
  type CoachContextDraft,
  type CoachContextSources,
  type LocalDate,
} from '@evully/domain';
import { createHash } from 'node:crypto';
import type { HealthDocumentFiles } from '../src/modules/health/ports/health-repository';
import type { Clock } from '../src/modules/shared/ports';
import { localParts } from '../src/modules/shared/system-adapters';
import type { IpcHandlers } from '../src/shared/ipc-channels';
import { memoryCoach } from '../tests/helpers';

/**
 * Demo history for the development database: a new profile with about four
 * months of records in every module, built through the app's own use cases
 * so every rule and validation applies. Every run builds the same history.
 * Extend it whenever a module gains records worth seeing.
 */

export const DEMO_PROFILE_NAME = 'Demo';
const DAYS = 120;
const PROJECT_DAYS_AGO = 90;
const TARGET_CHANGE_DAYS_AGO = 60;
const TRAINING_WEEKDAYS = [1, 2, 4, 5];
const CARDIO_WEEKDAYS = [3, 6, 7];

/** A clock the seed moves day by day; local times use the machine's time zone. */
export interface SeedClock extends Clock {
  set(date: LocalDate, time: string): void;
}

export function seedClock(today: LocalDate): SeedClock {
  let date = today;
  let time = '07:00';
  const localToIso = (d: LocalDate, t: string) => new Date(`${d}T${t}:00`).toISOString();
  return {
    nowIso: () => localToIso(date, time),
    today: () => date,
    localTime: () => time,
    localToIso,
    isoToLocal: (iso) => localParts(new Date(iso)),
    set(d, t) {
      date = d;
      time = t;
    },
  };
}

/** Deterministic pseudo-random numbers (mulberry32). */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    between: (min: number, max: number) => min + next() * (max - min),
    int: (min: number, max: number) => Math.floor(min + next() * (max - min + 1)),
    chance: (p: number) => next() < p,
  };
}
type Random = ReturnType<typeof random>;

const round1 = (n: number) => Math.round(n * 10) / 10;
const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes after midnight of `date` → local date and `HH:mm` (may roll over). */
function at(date: LocalDate, minutes: number): [LocalDate, string] {
  const days = Math.floor(minutes / 1440);
  const rest = minutes - days * 1440;
  return [addDaysToLocalDate(date, days), `${pad(Math.floor(rest / 60))}:${pad(rest % 60)}`];
}

type FoodUnit = 'g' | 'ml' | 'portion';
const food = (
  name: string,
  referenceUnit: FoodUnit,
  referenceAmount: number,
  caloriesKcal: number,
  proteinG: number,
  carbohydrateG: number,
  fatG: number,
) => ({
  name: `${name} (demo)`,
  brand: null,
  referenceAmount,
  referenceUnit,
  caloriesKcal,
  proteinG,
  carbohydrateG,
  fatG,
  fiberG: null,
  sodiumMg: null,
  source: null,
});

/** Shared household catalog: marked "(demo)" so they are easy to tell apart. */
const FOODS = {
  oats: food('Aveia em flocos', 'g', 100, 394, 13.9, 66.6, 8.5),
  banana: food('Banana prata', 'g', 100, 98, 1.3, 26, 0.1),
  whey: food('Whey protein', 'g', 30, 120, 24, 3, 1.5),
  egg: food('Ovo cozido', 'portion', 1, 72, 6.3, 0.4, 4.8),
  bread: food('Pão integral', 'g', 50, 123, 4.7, 24, 1.7),
  rice: food('Arroz branco cozido', 'g', 100, 128, 2.5, 28.1, 0.2),
  beans: food('Feijão carioca cozido', 'g', 100, 76, 4.8, 13.6, 0.5),
  chicken: food('Peito de frango grelhado', 'g', 100, 165, 31, 0, 3.6),
  beef: food('Patinho moído', 'g', 100, 219, 35.9, 0, 7.3),
  salad: food('Salada verde', 'g', 100, 15, 1.2, 2.5, 0.2),
  yogurt: food('Iogurte natural', 'g', 170, 104, 6.5, 8, 5),
  potato: food('Batata-doce cozida', 'g', 100, 77, 0.6, 18.4, 0.1),
};
type FoodKey = keyof typeof FOODS;

/** Taken from the TACO with "Usar este alimento" (README §9.10), as code and grams. */
const TACO_SNACK: [string, number][] = [
  ['182', 120], // Banana, prata, crua
  ['589', 15], // Castanha-do-Brasil, crua
];
type MealType = 'breakfast' | 'lunch' | 'pre_workout' | 'dinner';

const MEALS: Record<MealType, [FoodKey, number, number][]> = {
  breakfast: [
    ['oats', 40, 60],
    ['banana', 90, 130],
    ['egg', 2, 3],
  ],
  lunch: [
    ['rice', 120, 180],
    ['beans', 80, 120],
    ['chicken', 130, 170],
    ['salad', 60, 100],
  ],
  pre_workout: [
    ['yogurt', 170, 170],
    ['whey', 30, 30],
    ['bread', 50, 50],
  ],
  dinner: [
    ['potato', 150, 200],
    ['beef', 120, 150],
    ['salad', 60, 100],
  ],
};

export interface SeedResult {
  profileId: string;
  days: number;
  weights: number;
  measurements: number;
  foodLogs: number;
  workouts: number;
  cardio: number;
  nights: number;
  exams: number;
}

interface Context {
  handlers: IpcHandlers;
  clock: SeedClock;
  rnd: Random;
  profileId: string;
  result: SeedResult;
}

async function ensureFoods(handlers: IpcHandlers) {
  const existing = await handlers['foods:list'](undefined);
  const ids = {} as Record<FoodKey, string>;
  for (const [key, input] of Object.entries(FOODS) as [FoodKey, (typeof FOODS)[FoodKey]][]) {
    const found = existing.find((f) => f.name === input.name);
    ids[key] = found ? found.id : (await handlers['foods:create'](input)).id;
  }
  return ids;
}

async function weighIn(ctx: Context, date: LocalDate, day: number) {
  if (day < DAYS && ctx.rnd.chance(0.15)) return;
  const weekend = isoWeekday(date) >= 6 ? 0.3 : 0;
  const weightKg = round1(92.4 - 0.05 * day + weekend + ctx.rnd.between(-0.5, 0.5));
  ctx.clock.set(date, '07:10');
  await ctx.handlers['weights:register']({
    profileId: ctx.profileId,
    measuredOn: date,
    measuredAt: ctx.clock.localToIso(date, '07:10'),
    weightKg,
    tagIds: [],
    notes: null,
  });
  ctx.result.weights++;
}

async function measure(ctx: Context, date: LocalDate, day: number, types: Map<string, string>) {
  if (day % 14 !== 0) return;
  // The right thigh barely moves: it raises the tracking suggestion (README §20.2).
  const values = {
    waist: 98 - 0.045 * day,
    abdomen: 101 - 0.05 * day,
    hips: 108 - 0.025 * day,
    right_thigh: 58.4 - 0.001 * day,
  };
  ctx.clock.set(date, '07:15');
  await ctx.handlers['measurements:register']({
    profileId: ctx.profileId,
    measuredOn: date,
    measuredAt: ctx.clock.localToIso(date, '07:15'),
    values: Object.entries(values).flatMap(([code, cm]) => {
      const id = types.get(code);
      const noise = code === 'right_thigh' ? 0.1 : 0.3;
      return id
        ? [{ measurementTypeId: id, valueCm: round1(cm + ctx.rnd.between(-noise, noise)) }]
        : [];
    }),
    notes: null,
  });
  ctx.result.measurements++;
}

async function sleep(ctx: Context, date: LocalDate) {
  if (ctx.rnd.chance(0.07)) return;
  const weekend = isoWeekday(date) >= 6 ? 60 : 0;
  const [bedDate, bed] = at(addDaysToLocalDate(date, -1), 22 * 60 + 50 + ctx.rnd.int(0, 80));
  const [, wake] = at(date, 6 * 60 + 20 + weekend + ctx.rnd.int(0, 60));
  ctx.clock.set(date, '10:00');
  await ctx.handlers['sleep:register']({
    profileId: ctx.profileId,
    sleepDate: date,
    bedTime: ctx.clock.localToIso(bedDate, bed),
    sleepTime: null,
    wakeTime: ctx.clock.localToIso(date, wake),
    quality: ctx.rnd.int(2, 5),
    notes: null,
  });
  ctx.result.nights++;
}

/**
 * Supper with foods from the TACO (README §9.10): eaten yesterday, so the day
 * shows its micronutrients, kept as a favorite meal and planned again today.
 */
async function tacoSnack(ctx: Context, today: LocalDate) {
  const yesterday = addDaysToLocalDate(today, -1);
  ctx.clock.set(yesterday, '21:00');
  for (const [code, quantity] of TACO_SNACK) {
    const { food } = await ctx.handlers['foods:use-reference']({ code });
    await ctx.handlers['nutrition:add']({
      profileId: ctx.profileId,
      logDate: yesterday,
      mealType: 'supper',
      mealName: null,
      foodId: food.id,
      quantity,
    });
    ctx.result.foodLogs++;
  }
  const supper = { profileId: ctx.profileId, mealType: 'supper' as const, mealName: null };
  await ctx.handlers['nutrition:set-meal-consumed']({ ...supper, date: yesterday, consumed: true });
  const favorite = await ctx.handlers['meal-templates:save']({
    ...supper,
    date: yesterday,
    name: 'Ceia com banana e castanha',
  });
  ctx.clock.set(today, '08:00');
  await ctx.handlers['meal-templates:apply']({ ...supper, date: today, templateId: favorite.id });
  ctx.result.foodLogs += TACO_SNACK.length;
}

/** Planned meals; past ones are mostly marked consumed, today only breakfast. */
async function eat(ctx: Context, date: LocalDate, foods: Record<FoodKey, string>, today: boolean) {
  if (!today && ctx.rnd.chance(0.05)) return;
  ctx.clock.set(date, '08:00');
  for (const [mealType, items] of Object.entries(MEALS) as [
    MealType,
    [FoodKey, number, number][],
  ][]) {
    for (const [key, min, max] of items) {
      await ctx.handlers['nutrition:add']({
        profileId: ctx.profileId,
        logDate: date,
        mealType,
        mealName: null,
        foodId: foods[key],
        quantity: ctx.rnd.int(min, max),
      });
      ctx.result.foodLogs++;
    }
    const consumed = today ? mealType === 'breakfast' : ctx.rnd.chance(0.92);
    if (consumed) {
      await ctx.handlers['nutrition:set-meal-consumed']({
        profileId: ctx.profileId,
        date,
        mealType,
        mealName: null,
        consumed: true,
      });
    }
  }
  for (let glass = today ? 2 : ctx.rnd.int(4, 7); glass > 0; glass--) {
    await ctx.handlers['water:add']({ profileId: ctx.profileId, date, amountMl: 500 });
  }
}

async function habits(
  ctx: Context,
  date: LocalDate,
  ids: { steps: string; creatine: string },
  cardioDay: boolean,
  today: boolean,
) {
  ctx.clock.set(date, today ? '08:00' : '22:00');
  const log = (habitId: string, value: number) =>
    ctx.handlers['habits:log']({ profileId: ctx.profileId, habitId, date, value });
  if (today) await log(ids.steps, ctx.rnd.int(1500, 3500));
  else if (!ctx.rnd.chance(0.05)) {
    await log(ids.steps, ctx.rnd.int(4500, 11000) + (cardioDay ? 3000 : 0));
  }
  if (ctx.rnd.chance(0.85)) await log(ids.creatine, 1);
}

/** Walking on weekdays, a run on Wednesdays, sometimes cycling at the weekend. */
function cardioKind(cycling: boolean, running: boolean) {
  if (cycling) return { activityType: 'cycling', kmPerMinute: 0.3, intensity: 'moderate' } as const;
  if (running)
    return { activityType: 'running', kmPerMinute: 0.15, intensity: 'moderate' } as const;
  return { activityType: 'walking', kmPerMinute: 0.09, intensity: 'light' } as const;
}

async function cardio(ctx: Context, date: LocalDate) {
  if (!ctx.rnd.chance(0.8)) return;
  const weekend = isoWeekday(date) >= 6;
  const cycling = weekend && ctx.rnd.chance(0.3);
  // A run on Wednesdays (no random draw, so the rest of the seed stays the
  // same): "Cardio por atividade" has three activities (README §20.3).
  const running = !weekend && isoWeekday(date) === 3;
  const kind = cardioKind(cycling, running);
  const durationMinutes = cycling ? ctx.rnd.int(50, 70) : ctx.rnd.int(35, 60);
  const time = weekend ? '09:00' : '18:00';
  ctx.clock.set(date, weekend ? '10:30' : '19:30');
  await ctx.handlers['cardio:register']({
    profileId: ctx.profileId,
    sessionDate: date,
    startedAt: ctx.clock.localToIso(date, time),
    activityType: kind.activityType,
    activityName: null,
    durationMinutes,
    distanceKm: round1(durationMinutes * kind.kmPerMinute),
    steps: null,
    intensity: kind.intensity,
    heartRateAverage: null,
    notes: null,
  });
  ctx.result.cardio++;
}

/** First load of an exercise, from its id: the same on every run. */
function firstLoad(exerciseId: string) {
  let hash = 0;
  for (const char of exerciseId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return 10 + (hash % 9) * 5;
}

type Session = Awaited<ReturnType<IpcHandlers['workout-sessions:start']>>;
type Performance = Session['performances'][number];

function repRange(rx: Performance['prescription']) {
  const minReps = rx?.minReps ?? 8;
  return { minReps, maxReps: rx?.maxReps ?? Math.max(minReps, 12), minRir: rx?.minRir ?? 2 };
}

function setValues(rnd: Random, p: Performance, prefilled: number | null, topReps: boolean) {
  if (p.targetType === 'seconds') {
    const seconds = p.prescription?.maxSeconds ?? p.prescription?.minSeconds ?? 45;
    return { weightKg: null, repetitions: null, durationSeconds: seconds, rir: null };
  }
  const increment = p.suggestion ? (p.suggestion.incrementKg ?? 2.5) : 0;
  const { minReps, maxReps, minRir } = repRange(p.prescription);
  // A heavier load restarts at the bottom of the range (double progression).
  const reps = increment ? minReps : topReps ? maxReps : rnd.int(minReps, maxReps);
  return {
    weightKg: (prefilled ?? firstLoad(p.exerciseId)) + increment,
    repetitions: reps,
    durationSeconds: null,
    rir: minRir,
  };
}

/** Today's workout is always done, in the morning, to show it finished on Hoje. */
async function train(ctx: Context, date: LocalDate, workoutDayId: string, today: boolean) {
  if (!today && ctx.rnd.chance(0.12)) return;
  const { handlers, profileId, rnd } = ctx;
  ctx.clock.set(date, today ? '06:30' : '18:30');
  const session = await handlers['workout-sessions:start']({ profileId, workoutDayId });
  for (const p of session.performances) {
    const topReps = rnd.chance(0.35);
    for (const set of p.sets) {
      await handlers['workout-sets:update']({
        profileId,
        id: set.id,
        ...setValues(rnd, p, set.weightKg, topReps),
        completed: true,
        notes: null,
      });
    }
  }
  ctx.clock.set(date, today ? '07:40' : '19:40');
  await handlers['workout-sessions:finish']({ profileId, id: session.id, notes: null });
  ctx.result.workouts++;
}

/** Profile, questionnaire, plan, habits and first targets on the first day. */
async function start(handlers: IpcHandlers, clock: SeedClock, first: LocalDate) {
  clock.set(first, '07:00');
  const profile = await handlers['profiles:create']({
    name: DEMO_PROFILE_NAME,
    birthDate: '1994-05-12',
    sex: 'male',
    heightCm: 178,
  });
  const profileId = profile.id;
  const state = await handlers['tracking:accept']({
    profileId,
    answers: {
      project: null,
      focusAreas: ['waist', 'hips'],
      weightDisplay: 'trend',
      interests: { menstrualCycle: null, progressPhotos: null, pin: null, weighingDevice: null },
      suggestion: null,
    },
  });
  // Also tracks the right thigh, so "Sinais" can suggest the right calf.
  const catalog = await handlers['tracking:catalog'](undefined);
  const thigh = catalog.find((t) => t.code === 'right_thigh');
  if (!thigh) throw new Error('Measurement catalog changed: update the seed');
  const tracked = await handlers['tracking:set-measurements']({
    profileId,
    measurementTypeIds: [...state.measurementTypes.map((t) => t.id), thigh.id],
  });
  // Weighing, workout, water, habit and weekly summary reminders are on (README §25), with quiet hours at night.
  const reminders = await handlers['reminders:get']({ profileId });
  await handlers['reminders:set']({
    profileId,
    preferences: reminders.preferences.map((p) => ({
      ...p,
      enabled: ['weighing', 'workout', 'water', 'habits', 'weekly_summary'].includes(p.type),
    })),
    quietHours: { start: '22:00', end: '06:30' },
  });
  const plan = await handlers['workout-plans:import-template']({
    profileId,
    template: 'cutting_2026',
  });
  const habitList = await handlers['habits:add-examples']({ profileId });
  const steps = habitList.find(isStepsHabit);
  const creatine = habitList.find((h) => h.type === 'boolean');
  if (!steps || !creatine) throw new Error('Habit examples changed: update the seed');
  return {
    profileId,
    types: new Map(tracked.measurementTypes.map((t) => [t.code, t.id])),
    trainingDays: new Map(
      plan.days.flatMap((d) =>
        d.weekday !== null && TRAINING_WEEKDAYS.includes(d.weekday)
          ? [[d.weekday, d.id] as const]
          : [],
      ),
    ),
    habitIds: { steps: steps.id, creatine: creatine.id },
  };
}

async function setTargets(ctx: Context, date: LocalDate, phase: 'first' | 'second') {
  const { handlers, profileId } = ctx;
  ctx.clock.set(date, '07:05');
  await handlers['nutrition-targets:set']({
    profileId,
    caloriesKcal: phase === 'first' ? 2300 : 2150,
    proteinG: phase === 'first' ? 180 : 185,
    carbohydrateG: null,
    fatG: null,
    waterMl: 3000,
  });
  if (phase === 'second') {
    await handlers['cardio-target:set']({ profileId, sessionsPerWeek: 3, minutesPerWeek: 150 });
    await handlers['sleep-target:set']({ profileId, minutesPerNight: 450 });
  }
}

/** Builds the demo profile ending on `today`. Refuses when one already exists. */
/** Workouts and Nutrition open on their content, not on the first-visit questionnaire. */
async function answerQuestionnaires(ctx: Context): Promise<void> {
  await ctx.handlers['workout-preferences:answer']({
    profileId: ctx.profileId,
    experience: 'intermediate',
    daysPerWeek: 5,
    location: 'gym',
    equipment: ['barbell', 'dumbbells', 'machines', 'cables', 'bench'],
  });
  await ctx.handlers['nutrition-preferences:answer']({
    profileId: ctx.profileId,
    meals: ['breakfast', 'morning_snack', 'lunch', 'pre_workout', 'dinner', 'supper'],
    trackWater: true,
    restrictions: null,
  });
}

export async function seedDemo(
  handlers: IpcHandlers,
  clock: SeedClock,
  today: LocalDate,
): Promise<SeedResult> {
  const profiles = [
    ...(await handlers['profiles:list'](undefined)),
    ...(await handlers['profiles:list-archived'](undefined)),
  ];
  if (profiles.some((p) => p.name === DEMO_PROFILE_NAME)) {
    throw new ConflictError(
      'seed.demo_exists',
      `A "${DEMO_PROFILE_NAME}" profile already exists: delete it in the app to seed again`,
    );
  }
  const first = addDaysToLocalDate(today, -DAYS);
  const foods = await ensureFoods(handlers);
  const setup = await start(handlers, clock, first);
  const ctx: Context = {
    handlers,
    clock,
    rnd: random(20261103),
    profileId: setup.profileId,
    result: {
      profileId: setup.profileId,
      days: DAYS + 1,
      weights: 0,
      measurements: 0,
      foodLogs: 0,
      workouts: 0,
      cardio: 0,
      nights: 0,
      exams: 0,
    },
  };
  await setTargets(ctx, first, 'first');
  await answerQuestionnaires(ctx);

  for (let day = 0; day <= DAYS; day++) {
    const date = addDaysToLocalDate(first, day);
    const isToday = day === DAYS;
    const weekday = isoWeekday(date);
    const cardioDay = CARDIO_WEEKDAYS.includes(weekday);
    if (day === DAYS - PROJECT_DAYS_AGO) {
      clock.set(date, '07:00');
      const project = await handlers['projects:create']({
        profileId: ctx.profileId,
        name: 'Projeto Verão',
        objective: 'fat_loss',
        startDate: date,
        targetDate: addDaysToLocalDate(date, 150),
      });
      // Optional pace band (README §7.1), read by the "Ritmo fora da faixa" signal.
      await handlers['projects:set-rate-band']({
        profileId: ctx.profileId,
        id: project.id,
        weeklyRateMinKg: -0.75,
        weeklyRateMaxKg: -0.25,
      });
    }
    if (day === DAYS - TARGET_CHANGE_DAYS_AGO) await setTargets(ctx, date, 'second');
    await sleep(ctx, date);
    await weighIn(ctx, date, day);
    await measure(ctx, date, day, setup.types);
    const workoutDayId = setup.trainingDays.get(weekday);
    if (workoutDayId) await train(ctx, date, workoutDayId, isToday);
    await eat(ctx, date, foods, isToday);
    if (isToday) {
      await habits(ctx, date, setup.habitIds, false, true);
      continue;
    }
    if (cardioDay) await cardio(ctx, date);
    await habits(ctx, date, setup.habitIds, cardioDay, false);
    if (day % SIGNAL_REVIEW_DAYS === 0) await reviewSignals(ctx, date);
  }
  await tacoSnack(ctx, today);
  await healthExams(ctx, today);
  await coachCheckIn(ctx, today);
  await coach(ctx, today);
  // Today's evaluation leaves the current signals open on the Dashboard.
  await handlers['recommendations:list']({ profileId: ctx.profileId });
  return ctx.result;
}

/** Lab-style result with the laboratory's own range (README §24.2). */
const lab = (
  analyteCode: string,
  unit: string,
  value: number,
  min: number | null,
  max: number | null,
) => ({
  analyteCode,
  analyteName: '',
  value,
  unit,
  referenceMin: min,
  referenceMax: max,
  referenceText: null,
});

/**
 * The Saúde area is on with three exams showing the three levels (README §24.4):
 * vitamin D starts under the laboratory range and comes back (Informativo),
 * glucose is above it only in the last exam (Atenção) and ferritin is under it
 * in the last two (Avaliação profissional recomendada).
 */
async function healthExams(ctx: Context, today: LocalDate) {
  const { handlers, profileId } = ctx;
  ctx.clock.set(today, '12:00');
  await handlers['health:set-settings']({ profileId, enabled: true });
  const exams: [number, number, number, number][] = [
    // days ago, vitamin D, ferritin, fasting glucose
    [110, 18, 85, 94],
    [60, 27, 28, 91],
    [12, 34, 24, 102],
  ];
  let lastExamId: string | null = null;
  for (const [daysAgo, vitaminD, ferritin, glucose] of exams) {
    ({ id: lastExamId } = await handlers['health:register']({
      profileId,
      collectedOn: addDaysToLocalDate(today, -daysAgo),
      laboratory: 'Laboratório Exemplo',
      notes: null,
      results: [
        lab('vitamin_d', 'ng/mL', vitaminD, 20, 60),
        lab('ferritin', 'ng/mL', ferritin, 30, 400),
        lab('fasting_glucose', 'mg/dL', glucose, 70, 99),
        lab('total_cholesterol', 'mg/dL', 178, null, 190),
        lab('hdl', 'mg/dL', 52, 40, null),
        lab('tsh', 'µUI/mL', 2.1, 0.4, 4.5),
      ],
    }));
  }
  // The most recent exam has its laboratory PDF (seedHealthFiles answers the dialog).
  if (lastExamId) await handlers['health:attach-document']({ profileId, examId: lastExamId });
  ctx.result.exams = exams.length;
}

/**
 * The Coach (README §21.5) gets the consent, a model, two connection tests in
 * the usage log (one refused key, then one that works) and a conversation.
 * Then it is turned off again: the Coach stays hidden until the test with a
 * real key, and the data is ready for when it comes back. The key exists only
 * in the seed's memory (seedCoach), so nothing is sent anywhere.
 */
async function coach(ctx: Context, today: LocalDate) {
  const { handlers, profileId } = ctx;
  ctx.clock.set(today, '12:30');
  await handlers['coach:set-enabled']({ profileId, enabled: true });
  await handlers['coach:save-key']({ profileId, apiKey: 'demo-key-not-real-0000000000' });
  SEED_COACH.state.check = { ok: false, error: 'invalid_key' };
  await handlers['coach:test-connection']({ profileId });
  ctx.clock.set(today, '12:35');
  SEED_COACH.state.check = { ok: true, modelIds: ['gpt-demo', 'gpt-demo-mini'] };
  await handlers['coach:test-connection']({ profileId });
  await handlers['coach:set-model']({ profileId, model: 'gpt-demo-mini' });
  await coachConversation(ctx, today);
  await handlers['coach:set-enabled']({ profileId, enabled: false });
}

/**
 * The local Coach's weekly check-in (README §21.6), which needs no AI: the
 * demo profile's weighings and nights of the last 7 days. Asked before the
 * AI conversations, so they stay first in the list.
 */
async function coachCheckIn(ctx: Context, today: LocalDate) {
  const { handlers, profileId } = ctx;
  const weights = await handlers['weights:list']({ profileId });
  const nights = await handlers['sleep:list']({ profileId });
  const context = buildCoachContext(
    {
      ...EMPTY_COACH_SOURCES,
      objective: 'fat_loss',
      weights: weights.map((w) => ({ date: w.measuredOn, value: w.weightKg })),
      nights: nights.map((n) => ({ date: n.sleepDate, value: n.durationMinutes })),
      sleepTargetMinutes: 480,
    },
    ['body', 'sleep'],
    7,
    today,
  );
  ctx.clock.set(today, '12:20');
  const result = await handlers['coach:check-in']({ profileId, context });
  if (!result.ok) throw new Error('The demo check-in was not saved');
  // A ready-made question (README §21.6): the weight pace over 30 days.
  const month = buildCoachContext(
    {
      ...EMPTY_COACH_SOURCES,
      objective: 'fat_loss',
      weights: weights.map((w) => ({ date: w.measuredOn, value: w.weightKg })),
    },
    ['body'],
    30,
    today,
  );
  ctx.clock.set(today, '12:25');
  const asked = await handlers['coach:ask-local']({ profileId, question: 'pace', context: month });
  if (!asked.ok) throw new Error('The demo question was not saved');
  // Rule proposals of the local Coach (README §21.6), left open to decide.
  ctx.clock.set(today, '12:30');
  const target = await handlers['coach:propose-local-target']({
    profileId,
    context: buildCoachContext(EMPTY_COACH_SOURCES, ['body', 'nutrition'], 30, today),
  });
  if (!target.ok) throw new Error('The demo target review was not saved');
  // Questions for the consultation, printed in the report (README §21.6).
  for (const text of [
    'Posso aumentar o cardio sem perder massa?',
    'A proteína de 185 g por dia está adequada?',
  ]) {
    await handlers['coach:add-consult-question']({ profileId, text });
  }
  const [plan] = (await handlers['workout-plans:list']({ profileId })).filter(
    (p) => p.status === 'active',
  );
  if (!plan) return;
  ctx.clock.set(today, '12:35');
  const workout = await handlers['coach:propose-local-workout']({
    profileId,
    planId: plan.id,
    context: buildCoachContext(EMPTY_COACH_SOURCES, ['training'], 30, today),
  });
  if (!workout.ok) throw new Error('The demo workout review was not saved');
}

const EMPTY_COACH_SOURCES: CoachContextSources = {
  objective: null,
  weights: [],
  measurements: [],
  sessions: [],
  plans: [],
  nutrition: [],
  nights: [],
  sleepTargetMinutes: null,
  cardio: [],
  cardioTargetMinutes: null,
  steps: null,
  stepsTarget: null,
  habits: [],
};

/**
 * One demo conversation, answered by the seed's fake provider, so the Coach
 * screen and "ver o que foi enviado" have something to show. The context is
 * the real one of the demo profile (body and sleep, last 30 days).
 */
async function coachConversation(ctx: Context, today: LocalDate) {
  const { handlers, profileId } = ctx;
  const weights = await handlers['weights:list']({ profileId });
  const nights = await handlers['sleep:list']({ profileId });
  const sources: CoachContextSources = {
    objective: 'fat_loss',
    weights: weights.map((w) => ({ date: w.measuredOn, value: w.weightKg })),
    measurements: [],
    sessions: [],
    plans: [],
    nutrition: [],
    nights: nights.map((n) => ({ date: n.sleepDate, value: n.durationMinutes })),
    sleepTargetMinutes: 480,
    cardio: [],
    cardioTargetMinutes: null,
    steps: null,
    stepsTarget: null,
    habits: [],
  };
  const context = buildCoachContext(sources, ['body', 'sleep'], 30, today);
  ctx.clock.set(today, '12:40');
  SEED_COACH.state.answer = {
    ok: true,
    text:
      'Esta é uma resposta de demonstração, escrita pelo seed: o perfil demo não tem chave ' +
      'e nada foi enviado à OpenAI. Abra "Ver o que foi enviado" para ver o contexto.',
    inputTokens: 640,
    outputTokens: 70,
  };
  await handlers['coach:send']({
    profileId,
    conversationId: null,
    message: 'Como foi meu último mês?',
    context,
  });
  // A monthly summary of the same 30 days (alpha.3), asked a few minutes later.
  ctx.clock.set(today, '12:50');
  SEED_COACH.state.answer = {
    ok: true,
    text:
      'O que melhorou\nResumo de demonstração, escrito pelo seed.\n\n' +
      'O que piorou\nNada a destacar.\n\n' +
      'O que faltou registrar\nNada a destacar.\n\n' +
      'Nada foi enviado à OpenAI: o perfil demo não tem chave.',
    inputTokens: 700,
    outputTokens: 60,
  };
  await handlers['coach:summary']({ profileId, period: 'month', context });
  await coachProposals(ctx, today, buildCoachContext(sources, ['body', 'nutrition'], 30, today));
  await coachWorkoutProposal(
    ctx,
    today,
    buildCoachContext(sources, ['body', 'training'], 30, today),
  );
}

/**
 * One workout plan proposal (alpha.5), left open so the card shows its
 * buttons: one more set on the first exercise of the first active plan. The
 * plan itself does not change.
 */
async function coachWorkoutProposal(ctx: Context, today: LocalDate, context: CoachContextDraft) {
  const { handlers, profileId } = ctx;
  const plans = await handlers['workout-plans:list']({ profileId });
  const plan = plans.find((p) => p.status === 'active' && p.days.some((d) => d.exercises.length));
  if (!plan) throw new Error('The demo profile has no active plan');
  ctx.clock.set(today, '13:05');
  SEED_COACH.state.answer = {
    ok: true,
    text: JSON.stringify({
      changes: [{ item: 'e1', sets: 'plus_1', reps: 'keep', swap: 'keep' }],
      explanation:
        'Proposta de demonstração, escrita pelo seed: uma série a mais no primeiro exercício. ' +
        'Nada foi enviado à OpenAI.',
    }),
    inputTokens: 1100,
    outputTokens: 80,
  };
  const result = await handlers['coach:propose-workout']({ profileId, planId: plan.id, context });
  if (!result.ok) throw new Error('The demo workout proposal was not saved');
}

/**
 * Two nutrition target proposals (alpha.4): the first one rejected, the
 * second accepted as proposed. It keeps the target's numbers, so the demo
 * history only gains a target with source 'coach'.
 */
async function coachProposals(ctx: Context, today: LocalDate, context: CoachContextDraft) {
  const { handlers, profileId } = ctx;
  const proposeAt = async (time: string, calories: string, explanation: string) => {
    ctx.clock.set(today, time);
    SEED_COACH.state.answer = {
      ok: true,
      text: JSON.stringify({ calories, protein: 'keep', explanation }),
      inputTokens: 820,
      outputTokens: 90,
    };
    const result = await handlers['coach:propose-target']({ profileId, context });
    if (!result.ok) throw new Error('The demo proposal was not saved');
    const [proposal] = await handlers['coach:proposals']({
      profileId,
      conversationId: result.conversation.id,
    });
    if (!proposal) throw new Error('The demo proposal was not saved');
    return proposal.id;
  };
  const rejected = await proposeAt(
    '12:55',
    'minus_100',
    'Proposta de demonstração, escrita pelo seed: reduzir 100 kcal. Nada foi enviado à OpenAI.',
  );
  await handlers['coach:decide']({
    profileId,
    proposalId: rejected,
    decision: { action: 'reject' },
  });
  const accepted = await proposeAt(
    '13:00',
    'keep',
    'Proposta de demonstração, escrita pelo seed: manter a meta atual. Nada foi enviado à OpenAI.',
  );
  await handlers['coach:decide']({
    profileId,
    proposalId: accepted,
    decision: { action: 'accept' },
  });
}

/** Coach adapters of the seed: the key stays in memory and the provider never uses the network. */
const SEED_COACH = memoryCoach();
export const seedCoach = {
  secrets: SEED_COACH.secrets,
  provider: SEED_COACH.provider,
  reportFiles: SEED_COACH.reportFiles,
  available: true,
};

/** Days between the seed's looks at Sinais, so the history has decisions. */
const SIGNAL_REVIEW_DAYS = 7;

/**
 * Opens Sinais in the evening and snoozes or dismisses what is open, alternately.
 * The tracking suggestion stays open, so the demo can accept it.
 */
async function reviewSignals(ctx: Context, date: LocalDate) {
  ctx.clock.set(date, '21:00');
  const { open } = await ctx.handlers['recommendations:list']({ profileId: ctx.profileId });
  const review = open.filter((s) => s.ruleId !== 'tracking_suggestion');
  for (const [i, signal] of review.entries()) {
    await ctx.handlers['recommendations:decide']({
      profileId: ctx.profileId,
      id: signal.id,
      decision: i % 2 === 0 ? 'dismissed' : 'snoozed',
    });
  }
}

/** A one-page PDF with no personal data, generated here so the repo holds no binary. */
const DEMO_PDF = new TextEncoder().encode(
  [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj',
    'trailer << /Root 1 0 R >>',
    '%%EOF',
  ].join('\n'),
);

/** Answers the PDF dialog of the demo seed with DEMO_PDF; nothing is opened or saved. */
export const seedHealthFiles: HealthDocumentFiles = {
  choosePdf: async () => ({
    fileName: 'laudo-exemplo.pdf',
    bytes: DEMO_PDF,
    sha256: createHash('sha256').update(DEMO_PDF).digest('hex'),
  }),
  saveCopy: async () => false,
  open: async () => undefined,
};
