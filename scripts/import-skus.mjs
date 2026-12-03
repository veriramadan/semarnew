import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((items) => items.some((item) => item.trim() !== ''));
}

const source = resolve(process.argv[2] ?? '../cli/data/skus.csv');
const target = resolve(import.meta.dir, '../functions/lib/sku-seed.ts');
const [header, ...lines] = parseCsv(readFileSync(source, 'utf8'));
const columns = header.map((item) => item.trim());
const index = Object.fromEntries(columns.map((name, position) => [name, position]));
for (const name of ['code', 'name', 'category', 'subcategory', 'price', 'validity', 'quota', 'packType', 'addon', 'recurring', 'purchaseModes']) {
  if (index[name] === undefined) throw new Error(`CSV is missing the ${name} column`);
}

const codes = new Set();
let hotRank = 0;
const rows = lines.map((items) => {
  const read = (name) => (items[index[name]] ?? '').trim();
  const code = read('code');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) throw new Error(`Invalid code: ${code}`);
  if (codes.has(code)) throw new Error(`Duplicate code: ${code}`);
  codes.add(code);
  const price = Number(read('price'));
  if (!Number.isInteger(price) || price < 0) throw new Error(`Invalid price for ${code}`);
  const hot = read('subcategory') === 'Paling Dicari Warga';
  if (hot) hotRank += 1;
  return {
    code,
    name: read('name'),
    category: read('category'),
    subcategory: read('subcategory'),
    price,
    validity: read('validity'),
    quota: read('quota'),
    packType: read('packType'),
    addon: read('addon') === 'true',
    recurring: read('recurring') === 'true',
    purchaseModes: read('purchaseModes'),
    hotRank: hot ? hotRank : 0,
  };
});

const body = `export interface SkuSeedRow {
  code: string;
  name: string;
  category: string;
  subcategory: string;
  price: number;
  validity: string;
  quota: string;
  packType: string;
  addon: boolean;
  recurring: boolean;
  purchaseModes: string;
  hotRank: number;
}

export const SKU_SEED: SkuSeedRow[] = ${JSON.stringify(rows, null, 2)};
`;

writeFileSync(target, body);
console.log(`Wrote ${rows.length} SKUs (${hotRank} hot) to ${target}`);
