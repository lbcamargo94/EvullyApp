import type { ReferenceNutrientKey, ReferenceUnit, ReferenceValue } from '@evully/domain';

const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const two = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** As the table prints them: fewer decimals for bigger numbers. */
export function formatReferenceNumber(value: number): string {
  if (value >= 100) return whole.format(value);
  if (value >= 1) return one.format(value);
  return two.format(value);
}

export const referenceStateLabels = {
  trace: 'traço',
  not_applicable: 'não se aplica',
  missing: 'sem dado',
} as const;

const unitText: Record<ReferenceUnit, string> = {
  '%': '%',
  kcal: 'kcal',
  kJ: 'kJ',
  g: 'g',
  mg: 'mg',
  mcg: 'µg',
};

/** "12,3 g", "traço", "não se aplica" or "sem dado"; never a zero that is not in the table. */
export function formatReferenceValue(value: ReferenceValue, unit: ReferenceUnit): string {
  if (value === null) return referenceStateLabels.missing;
  if (value === 'trace') return referenceStateLabels.trace;
  if (value === 'not_applicable') return referenceStateLabels.not_applicable;
  return `${formatReferenceNumber(value)} ${unitText[unit]}`;
}

export const nutrientLabels: Record<ReferenceNutrientKey, string> = {
  energyKcal: 'Energia',
  energyKj: 'Energia (kJ)',
  protein: 'Proteína',
  carbohydrate: 'Carboidrato',
  fat: 'Gorduras',
  fiber: 'Fibra alimentar',
  cholesterol: 'Colesterol',
  sodium: 'Sódio',
  calcium: 'Cálcio',
  iron: 'Ferro',
  potassium: 'Potássio',
  magnesium: 'Magnésio',
  zinc: 'Zinco',
  phosphorus: 'Fósforo',
  manganese: 'Manganês',
  copper: 'Cobre',
  vitaminC: 'Vitamina C',
  retinol: 'Retinol',
  re: 'Vitamina A (RE)',
  rae: 'Vitamina A (RAE)',
  thiamine: 'Tiamina (B1)',
  riboflavin: 'Riboflavina (B2)',
  pyridoxine: 'Piridoxina (B6)',
  niacin: 'Niacina (B3)',
  moisture: 'Umidade',
  ash: 'Cinzas',
};

export const referenceMessages = {
  tab: 'Composição',
  intro:
    'Consulte a composição de alimentos na Tabela Brasileira de Composição de Alimentos (TACO), sem internet. Os valores são por 100 g do alimento como descrito no nome (cru, cozido, grelhado…).',
  searchTitle: 'Buscar alimento',
  search: 'Buscar na TACO',
  searchPlaceholder: 'Ex.: arroz cozido, frango grelhado',
  group: 'Grupo',
  allGroups: 'Todos os grupos',
  results: (n: number, limit: number) =>
    n === 0
      ? 'Nenhum alimento encontrado.'
      : n >= limit
        ? `Primeiros ${n} alimentos`
        : `${n} ${n === 1 ? 'alimento' : 'alimentos'}`,
  typeToSearch: 'Digite o nome de um alimento ou escolha um grupo.',
  summary: (kcal: string, protein: string) => `${kcal} · proteína ${protein} · por 100 g`,
  loading: 'Carregando a tabela…',
  failed: 'Não foi possível carregar a tabela de composição.',
  detailEmpty: 'Escolha um alimento na lista para ver a composição.',
  per100: 'Por 100 g',
  mainTitle: 'Energia e macronutrientes',
  highlightTitle: 'Micronutrientes em destaque',
  allTitle: 'Todos os nutrientes',
  showAll: 'Ver todos os nutrientes',
  hideAll: 'Ocultar a lista completa',
  nutrient: 'Nutriente',
  amount: 'Por 100 g',
  carbohydrateNote: 'Carboidrato total, calculado por diferença; inclui a fibra.',
  legendTitle: 'Como ler',
  legend: [
    'traço: quantidade pequena demais para medir com precisão.',
    'não se aplica: o nutriente não existe nesse alimento.',
    'sem dado: a tabela não traz a análise; não conta como zero.',
  ],
  source: (citation: string, code: string) => `Fonte: ${citation} Alimento nº ${code}.`,
  quantity: 'Calcular para (g)',
  quantityHint: 'Os valores da coluna ao lado mudam junto; traço e sem dado continuam como estão.',
  quantityInvalid: 'Use uma quantidade de 1 a 5.000 g.',
  inQuantity: (grams: string) => `Em ${grams} g`,
  use: 'Usar este alimento',
  using: 'Adicionando…',
  useHint:
    'Cria um item no catálogo de Alimentos, por 100 g, com a fonte e o número da TACO. Traço e não se aplica entram como 0.',
  created: (name: string) => `${name} foi adicionado aos Alimentos.`,
  existing: (name: string) => `${name} já está nos Alimentos.`,
  openInCatalog: 'Ver em Alimentos',
  cannotUse: (nutrients: string) =>
    `A TACO não traz ${nutrients} deste alimento, então ele não pode ir para o catálogo. Cadastre-o em Alimentos com os valores do rótulo.`,
  useFailed: 'Não foi possível adicionar o alimento. Tente novamente.',
  dayTitle: 'Micronutrientes do dia',
  dayIntro:
    'Soma do que foi marcado como consumido. Alimentos cadastrados à mão trazem só fibra e sódio; os da TACO trazem os outros também.',
  dayTotal: 'Consumido',
  dayData: 'Dados',
  complete: 'completo',
  incomplete: (withData: number, items: number) =>
    `incompleto: dado em ${withData} de ${items} ${items === 1 ? 'item' : 'itens'}`,
  duplicate:
    'Já existe nos Alimentos um item seu com esse nome. Renomeie esse item para usar o da TACO.',
};

/** "energia, proteína e gorduras". */
export function listNutrients(keys: readonly ReferenceNutrientKey[]): string {
  const names = keys.map((k) => nutrientLabels[k].toLowerCase());
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}
