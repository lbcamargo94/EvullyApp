import { z } from 'zod';

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD');

export const foodUnitSchema = z.enum(['g', 'ml', 'portion']);

const grams = z.number().min(0);

/** A number, "traço", "não se aplica" or null (no data); never a made-up zero. */
export const referenceValueSchema = z.union([
  z.number().min(0),
  z.literal('trace'),
  z.literal('not_applicable'),
  z.null(),
]);

/** Highlighted micronutrients a food from a reference table keeps (README §9.10). */
export const micronutrientsSchema = z.object({
  cholesterol: referenceValueSchema,
  calcium: referenceValueSchema,
  iron: referenceValueSchema,
  potassium: referenceValueSchema,
  magnesium: referenceValueSchema,
  zinc: referenceValueSchema,
  vitaminC: referenceValueSchema,
});

/** A day's total; `missing` items had no data, so the total is incomplete. */
export const micronutrientTotalSchema = z.object({
  key: z.enum([
    'fiber',
    'sodium',
    'cholesterol',
    'calcium',
    'iron',
    'potassium',
    'magnesium',
    'zinc',
    'vitaminC',
  ]),
  total: z.number().nullable(),
  missing: z.number().int().min(0),
});

/** Shape checks only; ranges and consistency live in packages/domain (README §9.2). */
export const foodInputSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(80, 'Use até 80 caracteres'),
  brand: z.string().trim().max(60, 'Use até 60 caracteres').nullable(),
  referenceAmount: z.number().positive('Informe a quantidade'),
  referenceUnit: foodUnitSchema,
  caloriesKcal: z.number().min(0),
  proteinG: grams,
  carbohydrateG: grams,
  fatG: grams,
  fiberG: grams.nullable(),
  sodiumMg: z.number().min(0).nullable(),
  source: z.string().trim().max(120, 'Use até 120 caracteres').nullable(),
});

export const updateFoodInputSchema = foodInputSchema.extend({ id: z.uuid() });
export const foodIdInputSchema = z.object({ id: z.uuid() });

/** Foods are a household catalog shared by all profiles (README §6.1). */
export const foodSchema = foodInputSchema.extend({
  id: z.string(),
  /** Set when the food came from a reference table (README §9.10); its values are locked. */
  referenceSource: z.enum(['taco']).nullable(),
  referenceCode: z.string().nullable(),
  /** Per the reference amount; null for foods typed by the user. */
  micronutrients: micronutrientsSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** "Usar este alimento" (README §9.10): a reference food by its code. */
export const useReferenceFoodInputSchema = z.object({ code: z.string().regex(/^\d{1,6}$/) });

/** The catalog item; `created` is false when the food was already in the catalog. */
export const useReferenceFoodResultSchema = z.object({ food: foodSchema, created: z.boolean() });

// ------------------------------------------------------------ food logs (README §9.3–9.5)

export const mealTypeSchema = z.enum([
  'breakfast',
  'morning_snack',
  'lunch',
  'pre_workout',
  'dinner',
  'supper',
  'custom',
]);

const mealRef = {
  mealType: mealTypeSchema,
  /** Only for `custom` meals. */
  mealName: z.string().trim().max(40, 'Use até 40 caracteres').nullable(),
};

export const nutritionDayInputSchema = z.object({ profileId: z.uuid(), date: localDate });

export const foodLogInputSchema = z.object({
  profileId: z.uuid(),
  logDate: localDate,
  ...mealRef,
  foodId: z.uuid(),
  quantity: z.number().positive('Informe a quantidade'),
});

export const foodLogIdInputSchema = z.object({ profileId: z.uuid(), id: z.uuid() });

export const updateFoodLogQuantityInputSchema = foodLogIdInputSchema.extend({
  quantity: z.number().positive('Informe a quantidade'),
});

export const setFoodLogConsumedInputSchema = foodLogIdInputSchema.extend({
  consumed: z.boolean(),
});

export const setMealConsumedInputSchema = nutritionDayInputSchema.extend({
  ...mealRef,
  consumed: z.boolean(),
});

const nutrientsSchema = z.object({
  caloriesKcal: z.number(),
  proteinG: z.number(),
  carbohydrateG: z.number(),
  fatG: z.number(),
  fiberG: z.number().nullable(),
  sodiumMg: z.number().nullable(),
});

const macroTotalsSchema = nutrientsSchema.pick({
  caloriesKcal: true,
  proteinG: true,
  carbohydrateG: true,
  fatG: true,
});

/** A logged food as kept on the day: names and nutrients are copies (README §9.4). */
export const foodLogSchema = z.object({
  id: z.string(),
  logDate: localDate,
  ...mealRef,
  foodId: z.string(),
  foodName: z.string(),
  brand: z.string().nullable(),
  quantity: z.number(),
  unit: foodUnitSchema,
  nutrients: nutrientsSchema,
  /** For the logged quantity, copied with the food; null without data. */
  micronutrients: micronutrientsSchema.nullable(),
  consumedAt: z.string().nullable(),
});

// ------------------------------------------------------------ targets and water (README §9.4.1, §9.6)

const targetValues = {
  caloriesKcal: z.number().positive('Informe as calorias'),
  proteinG: z.number().min(0),
  carbohydrateG: z.number().min(0).nullable(),
  fatG: z.number().min(0).nullable(),
  waterMl: z.number().min(0).nullable(),
};

export const nutritionTargetInputSchema = z.object({ profileId: z.uuid(), ...targetValues });

export const nutritionTargetSchema = z.object({
  id: z.string(),
  effectiveFrom: localDate,
  ...targetValues,
  createdAt: z.string(),
});

export const waterLogInputSchema = z.object({
  profileId: z.uuid(),
  date: localDate,
  amountMl: z.number().positive('Informe a quantidade'),
});

export const waterLogIdInputSchema = z.object({ profileId: z.uuid(), id: z.uuid() });

const waterLogSchema = z.object({ id: z.string(), amountMl: z.number(), loggedAt: z.string() });

export const nutritionDaySchema = z.object({
  date: localDate,
  logs: z.array(foodLogSchema),
  totals: z.object({ planned: macroTotalsSchema, consumed: macroTotalsSchema }),
  /** Micronutrients of what was consumed (README §9.10). */
  micronutrients: z.array(micronutrientTotalSchema),
  /** Target in force on the day, or null when the profile has none. */
  target: nutritionTargetSchema.nullable(),
  water: z.object({ totalMl: z.number(), logs: z.array(waterLogSchema) }),
});

/**
 * Consumed calories and protein of each day with consumed logs, oldest first,
 * with the target in force on that day (README §13.2).
 */
export const nutritionHistorySchema = z.array(
  z.object({
    date: localDate,
    caloriesKcal: z.number(),
    proteinG: z.number(),
    carbohydrateG: z.number(),
    fatG: z.number(),
    targetCaloriesKcal: z.number().nullable(),
    targetProteinG: z.number().nullable(),
    /** Optional targets (README §9.6). */
    targetCarbohydrateG: z.number().nullable(),
    targetFatG: z.number().nullable(),
    /** Micronutrients consumed on the day (README §9.10). */
    micronutrients: z.array(micronutrientTotalSchema),
  }),
);

// ------------------------------------------------------------ meal shortcuts (README §9.5)

const mealAt = z.object({ date: localDate, ...mealRef });

export const copyMealInputSchema = z.object({
  profileId: z.uuid(),
  from: mealAt,
  to: mealAt,
});

export const saveMealTemplateInputSchema = mealAt.extend({
  profileId: z.uuid(),
  name: z.string().trim().min(1, 'Informe o nome').max(40, 'Use até 40 caracteres'),
});

export const applyMealTemplateInputSchema = mealAt.extend({
  profileId: z.uuid(),
  templateId: z.uuid(),
});

export const mealTemplateIdInputSchema = z.object({ profileId: z.uuid(), id: z.uuid() });

/** A favorite meal: foods and quantities; values come from the current foods. */
export const mealTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  items: z.array(
    z.object({
      foodId: z.string(),
      foodName: z.string(),
      brand: z.string().nullable(),
      quantity: z.number(),
      unit: foodUnitSchema,
      caloriesKcal: z.number(),
    }),
  ),
  caloriesKcal: z.number(),
});

// ------------------------------------------------------------ module questionnaire (README §9)

const standardMealSchema = mealTypeSchema.exclude(['custom']);

const preferenceValues = {
  meals: z.array(standardMealSchema).max(6),
  trackWater: z.boolean(),
  restrictions: z.string().trim().max(280, 'Use até 280 caracteres').nullable(),
};

export const nutritionPreferencesInputSchema = z.object({
  profileId: z.uuid(),
  ...preferenceValues,
});

export const nutritionPreferencesSchema = z.object({
  /** `pending` until the questionnaire is answered or skipped. */
  status: z.enum(['pending', 'completed', 'skipped']),
  ...preferenceValues,
});

export type FoodUnit = z.infer<typeof foodUnitSchema>;
export type NutritionPreferencesInput = z.infer<typeof nutritionPreferencesInputSchema>;
export type NutritionPreferencesDto = z.infer<typeof nutritionPreferencesSchema>;
export type NutritionTargetInput = z.infer<typeof nutritionTargetInputSchema>;
export type NutritionTargetDto = z.infer<typeof nutritionTargetSchema>;
export type WaterLogInput = z.infer<typeof waterLogInputSchema>;
export type CopyMealInput = z.infer<typeof copyMealInputSchema>;
export type SaveMealTemplateInput = z.infer<typeof saveMealTemplateInputSchema>;
export type ApplyMealTemplateInput = z.infer<typeof applyMealTemplateInputSchema>;
export type MealTemplateDto = z.infer<typeof mealTemplateSchema>;
export type MealType = z.infer<typeof mealTypeSchema>;
export type FoodLogInput = z.infer<typeof foodLogInputSchema>;
export type FoodLogDto = z.infer<typeof foodLogSchema>;
export type NutritionDay = z.infer<typeof nutritionDaySchema>;
export type MicronutrientTotalDto = z.infer<typeof micronutrientTotalSchema>;
export type NutritionHistory = z.infer<typeof nutritionHistorySchema>;
export type SetMealConsumedInput = z.infer<typeof setMealConsumedInputSchema>;
export type FoodInput = z.infer<typeof foodInputSchema>;
export type UpdateFoodInput = z.infer<typeof updateFoodInputSchema>;
export type FoodDto = z.infer<typeof foodSchema>;
export type UseReferenceFoodResult = z.infer<typeof useReferenceFoodResultSchema>;

// ------------------------------------------------- nutrition reference (README §9.10)

/** Same keys as REFERENCE_NUTRIENTS in packages/domain. */
export const referenceNutrientKeySchema = z.enum([
  'energyKcal',
  'energyKj',
  'protein',
  'carbohydrate',
  'fat',
  'fiber',
  'cholesterol',
  'sodium',
  'calcium',
  'iron',
  'potassium',
  'magnesium',
  'zinc',
  'phosphorus',
  'manganese',
  'copper',
  'vitaminC',
  'retinol',
  're',
  'rae',
  'thiamine',
  'riboflavin',
  'pyridoxine',
  'niacin',
  'moisture',
  'ash',
]);

export const referenceFoodSchema = z.object({
  code: z.string(),
  name: z.string(),
  group: z.string(),
  values: z.record(referenceNutrientKeySchema, referenceValueSchema),
});

export const referenceDatasetSchema = z.object({
  source: z.literal('taco'),
  version: z.string(),
  citation: z.string(),
  groups: z.array(z.string()),
  foods: z.array(referenceFoodSchema),
});

export type ReferenceFoodDto = z.infer<typeof referenceFoodSchema>;
export type ReferenceDatasetDto = z.infer<typeof referenceDatasetSchema>;
