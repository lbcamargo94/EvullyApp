// Builds the TACO reference dataset (README §9.10) from the official spreadsheet.
//
//   node scripts/build-taco.mjs <Taco-4a-Edicao.xlsx>
//
// Source: NEPA/UNICAMP, Tabela Brasileira de Composição de Alimentos (TACO),
// 4ª edição revisada e ampliada, 2011. Reproduction is allowed with the source
// cited. Only the generated JSON is committed; the spreadsheet stays outside the
// repository. The dataset changes only with an app update.
//
// Each value keeps its state: a number, "tr" (traço), "na" (não se aplica) or
// null (sem dado: "*" under review or blank, not analysed). Nothing becomes 0.
import AdmZip from 'adm-zip';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTPUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../apps/desktop/src/modules/nutrition/adapters/reference/taco-4.json',
);

/** Spreadsheet column → nutrient key, with the header the column must have. */
const COLUMNS = [
  ['C', 'moisture', 'Umidade'],
  ['D', 'energyKcal', 'Energia'],
  ['E', 'energyKj', ''],
  ['F', 'protein', 'Proteína'],
  ['G', 'fat', 'Lipídeos'],
  ['H', 'cholesterol', 'Colesterol'],
  ['I', 'carbohydrate', 'idrato'],
  ['J', 'fiber', 'Alimentar'],
  ['K', 'ash', 'Cinzas'],
  ['L', 'calcium', 'Cálcio'],
  ['M', 'magnesium', 'Magnésio'],
  ['O', 'manganese', 'Manganês'],
  ['P', 'phosphorus', 'Fósforo'],
  ['Q', 'iron', 'Ferro'],
  ['R', 'sodium', 'Sódio'],
  ['S', 'potassium', 'Potássio'],
  ['T', 'copper', 'Cobre'],
  ['U', 'zinc', 'Zinco'],
  ['V', 'retinol', 'Retinol'],
  ['W', 're', 'RE'],
  ['X', 'rae', 'RAE'],
  ['Y', 'thiamine', 'Tiamina'],
  ['Z', 'riboflavin', 'Riboflavina'],
  ['AA', 'pyridoxine', 'Piridoxina'],
  ['AB', 'niacin', 'Niacina'],
  ['AC', 'vitaminC', 'C'],
];
const EXPECTED_FOODS = 597;

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/build-taco.mjs <Taco-4a-Edicao.xlsx>');
  process.exit(1);
}
const bytes = readFileSync(file);
const zip = new AdmZip(bytes);
const read = (path) => zip.readAsText(path, 'utf8');

const unxml = (s) =>
  s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
  unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
);

/** Rows of the first sheet ("CMVCol taco3", centesimal composition) as column → text. */
function rows() {
  const sheet = read('xl/worksheets/sheet1.xml');
  return [...sheet.matchAll(/<row [^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells = new Map();
    for (const c of row[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const raw = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? '')?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] ?? '')?.[1];
      const text = /t="s"/.test(c[2]) ? strings[Number(raw)] : (inline ?? raw ?? '');
      cells.set(c[1], unxml(text ?? '').trim());
    }
    return cells;
  });
}

/** Typing slips in the spreadsheet, by food code and nutrient. */
const CORRECTIONS = {
  // Carne, bovina, paleta, com gordura, crua: piridoxina typed as ",0,02".
  '373:pyridoxine': { from: ',0,02', to: '0.02' },
};

/** Below the 0.1 g/100 g quantification limit of the centesimal composition. */
const DIFFERENCE_LIMIT = 0.1;

function value(text, key) {
  if (text === 'Tr') return 'tr';
  if (text === 'NA') return 'na';
  if (text === '' || text === '*') return null;
  const n = Number(text);
  if (!Number.isFinite(n)) throw new Error(`Unexpected value: ${JSON.stringify(text)}`);
  if (n < 0) {
    // Carbohydrate is calculated by difference; four foods come out a few
    // hundredths below zero, which the table's own rule reads as traço.
    if (key === 'carbohydrate' && n > -DIFFERENCE_LIMIT) return 'tr';
    throw new Error(`Unexpected negative value: ${text}`);
  }
  return Math.round(n * 1000) / 1000;
}

function checkHeader(cells) {
  for (const [col, , header] of COLUMNS) {
    if (header && cells.get(col) !== header) {
      throw new Error(`Column ${col} should be "${header}", found "${cells.get(col)}"`);
    }
  }
}

function foodValues(code, cells) {
  return COLUMNS.map(([col, key]) => {
    const text = cells.get(col) ?? '';
    const fix = CORRECTIONS[`${code}:${key}`];
    if (fix && text !== fix.from) throw new Error(`Correction ${code}:${key} no longer applies`);
    return value(fix ? fix.to : text, key);
  });
}

const groups = [];
const foods = [];
let headerChecked = false;
for (const cells of rows()) {
  const a = cells.get('A') ?? '';
  if (a === 'Número do') {
    checkHeader(cells);
    headerChecked = true;
    continue;
  }
  if (a === 'Legenda') break;
  if (/^\d+$/.test(a)) {
    if (groups.length === 0) throw new Error(`Food ${a} before any group`);
    if (cells.get('N') !== a) throw new Error(`Food ${a}: second code column differs`);
    foods.push({
      code: a,
      name: cells.get('B'),
      group: groups.length - 1,
      values: foodValues(a, cells),
    });
  } else if (a && a !== 'Alimento' && !cells.get('B')) {
    groups.push(a);
  }
}

if (!headerChecked) throw new Error('Header row not found');
if (foods.length !== EXPECTED_FOODS) {
  throw new Error(`Expected ${EXPECTED_FOODS} foods, found ${foods.length}`);
}
if (new Set(foods.map((f) => f.code)).size !== foods.length) throw new Error('Repeated code');

const dataset = {
  source: 'taco',
  version: '4ª edição revisada e ampliada (2011)',
  citation:
    'Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada. NEPA/UNICAMP, Campinas, 2011.',
  sourceSha256: createHash('sha256').update(bytes).digest('hex'),
  per: '100 g',
  nutrients: COLUMNS.map(([, key]) => key),
  groups,
  foods,
};
writeFileSync(OUTPUT, `${JSON.stringify(dataset)}\n`);
console.log(`wrote ${foods.length} foods in ${groups.length} groups to ${OUTPUT}`);
