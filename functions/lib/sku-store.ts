import type { SkuInput, SkuPageView, SkuView } from '../../shared/types.ts';
import type { D1DatabaseLike } from './d1.ts';
import type { Env } from './config.ts';
import { SKU_SEED } from './sku-seed.ts';

export interface SkuQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  category?: string;
  hot?: boolean;
}

export interface SkuStore {
  page(query?: SkuQuery): Promise<SkuPageView>;
  get(code: string): Promise<SkuView | null>;
  create(input: SkuInput): Promise<SkuView | null>;
  update(code: string, input: SkuInput): Promise<SkuView | null>;
  remove(code: string): Promise<boolean>;
  hot(): Promise<SkuView[]>;
  setHot(codes: string[]): Promise<boolean>;
}

interface SkuRow {
  code: string;
  name: string;
  category: string;
  subcategory: string;
  price: number;
  validity: string;
  quota: string;
  pack_type: string;
  addon: number;
  recurring: number;
  purchase_modes: string;
  hot: number;
  hot_rank: number;
}

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 48;

function priceLabel(price: number): string {
  return `Rp ${price.toLocaleString('id-ID')}`;
}

function viewOf(row: SkuRow): SkuView {
  return {
    code: row.code,
    name: row.name,
    category: row.category,
    subcategory: row.subcategory,
    price: row.price,
    priceLabel: priceLabel(row.price),
    validity: row.validity,
    quota: row.quota,
    packType: row.pack_type,
    addon: row.addon === 1,
    recurring: row.recurring === 1,
    purchaseModes: row.purchase_modes,
    hot: row.hot === 1,
    hotRank: row.hot_rank,
  };
}

function rowOf(input: SkuInput): Omit<SkuRow, 'hot' | 'hot_rank'> {
  return {
    code: input.code,
    name: input.name,
    category: input.category,
    subcategory: input.subcategory,
    price: input.price,
    validity: input.validity,
    quota: input.quota,
    pack_type: input.packType,
    addon: input.addon ? 1 : 0,
    recurring: input.recurring ? 1 : 0,
    purchase_modes: input.purchaseModes,
  };
}

export function seedRows(): SkuRow[] {
  return SKU_SEED.map((item) => ({
    code: item.code,
    name: item.name,
    category: item.category,
    subcategory: item.subcategory,
    price: item.price,
    validity: item.validity,
    quota: item.quota,
    pack_type: item.packType,
    addon: item.addon ? 1 : 0,
    recurring: item.recurring ? 1 : 0,
    purchase_modes: item.purchaseModes,
    hot: item.hotRank > 0 ? 1 : 0,
    hot_rank: item.hotRank,
  }));
}

function pageBounds(total: number, query: SkuQuery): { page: number; pageSize: number; totalPages: number } {
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(query.page ?? 1)));
  return { page, pageSize, totalPages };
}

function categoryList(rows: SkuRow[]): string[] {
  return [...new Set(rows.map((row) => row.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
}

class MemorySkuStore implements SkuStore {
  private rows = new Map<string, SkuRow>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.rows = new Map(seedRows().map((row) => [row.code, row]));
  }

  async page(query: SkuQuery = {}): Promise<SkuPageView> {
    const needle = (query.q ?? '').trim().toLowerCase();
    const filtered = [...this.rows.values()].filter((row) => {
      if (query.category && row.category !== query.category) return false;
      if (query.hot !== undefined && (row.hot === 1) !== query.hot) return false;
      if (!needle) return true;
      return [row.name, row.code, row.subcategory].join(' ').toLowerCase().includes(needle);
    });
    filtered.sort((a, b) => a.name.localeCompare(b.name, 'id') || a.code.localeCompare(b.code));
    const bounds = pageBounds(filtered.length, query);
    const start = (bounds.page - 1) * bounds.pageSize;
    return {
      items: filtered.slice(start, start + bounds.pageSize).map(viewOf),
      total: filtered.length,
      allTotal: this.rows.size,
      page: bounds.page,
      pageSize: bounds.pageSize,
      totalPages: bounds.totalPages,
      categories: categoryList([...this.rows.values()]),
    };
  }

  async get(code: string): Promise<SkuView | null> {
    const row = this.rows.get(code);
    return row ? viewOf(row) : null;
  }

  async create(input: SkuInput): Promise<SkuView | null> {
    if (this.rows.has(input.code)) return null;
    const row: SkuRow = { ...rowOf(input), hot: 0, hot_rank: 0 };
    this.rows.set(row.code, row);
    return viewOf(row);
  }

  async update(code: string, input: SkuInput): Promise<SkuView | null> {
    const current = this.rows.get(code);
    if (!current) return null;
    if (input.code !== code && this.rows.has(input.code)) return null;
    const next: SkuRow = { ...rowOf(input), hot: current.hot, hot_rank: current.hot_rank };
    if (input.code !== code) this.rows.delete(code);
    this.rows.set(next.code, next);
    return viewOf(next);
  }

  async remove(code: string): Promise<boolean> {
    return this.rows.delete(code);
  }

  async hot(): Promise<SkuView[]> {
    return [...this.rows.values()]
      .filter((row) => row.hot === 1)
      .sort((a, b) => a.hot_rank - b.hot_rank || a.name.localeCompare(b.name, 'id'))
      .map(viewOf);
  }

  async setHot(codes: string[]): Promise<boolean> {
    if (codes.some((code) => !this.rows.has(code))) return false;
    for (const row of this.rows.values()) {
      row.hot = 0;
      row.hot_rank = 0;
    }
    codes.forEach((code, index) => {
      const row = this.rows.get(code);
      if (row) {
        row.hot = 1;
        row.hot_rank = index + 1;
      }
    });
    return true;
  }
}

const memoryStore = new MemorySkuStore();
const d1Ready = new WeakMap<D1DatabaseLike, Promise<void>>();

function whereClause(query: SkuQuery): { clause: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  const needle = (query.q ?? '').trim();
  if (needle) {
    parts.push('(name LIKE ? OR code LIKE ? OR subcategory LIKE ?)');
    const pattern = `%${needle}%`;
    params.push(pattern, pattern, pattern);
  }
  if (query.category) {
    parts.push('category = ?');
    params.push(query.category);
  }
  if (query.hot !== undefined) {
    parts.push('hot = ?');
    params.push(query.hot ? 1 : 0);
  }
  return { clause: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params };
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS skus (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    subcategory TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL DEFAULT 0,
    validity TEXT NOT NULL DEFAULT '',
    quota TEXT NOT NULL DEFAULT '',
    pack_type TEXT NOT NULL DEFAULT '0',
    addon INTEGER NOT NULL DEFAULT 0,
    recurring INTEGER NOT NULL DEFAULT 0,
    purchase_modes TEXT NOT NULL DEFAULT '',
    hot INTEGER NOT NULL DEFAULT 0,
    hot_rank INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS skus_name ON skus(name)',
  'CREATE INDEX IF NOT EXISTS skus_category ON skus(category)',
  'CREATE INDEX IF NOT EXISTS skus_hot ON skus(hot, hot_rank)',
];

const INSERT_COLUMNS =
  'code, name, category, subcategory, price, validity, quota, pack_type, addon, recurring, purchase_modes, hot, hot_rank, updated_at';

async function ensureD1(db: D1DatabaseLike): Promise<void> {
  const existing = d1Ready.get(db);
  if (existing) return existing;
  const task = (async () => {
    await db.batch(SCHEMA.map((statement) => db.prepare(statement)));
    const count = await db.prepare('SELECT COUNT(*) AS n FROM skus').first<{ n: number }>();
    if ((count?.n ?? 0) > 0) return;
    const now = new Date().toISOString();
    const rows = seedRows();
    for (let index = 0; index < rows.length; index += 50) {
      const chunk = rows.slice(index, index + 50).map((row) =>
        db
          .prepare(`INSERT OR IGNORE INTO skus (${INSERT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(
            row.code,
            row.name,
            row.category,
            row.subcategory,
            row.price,
            row.validity,
            row.quota,
            row.pack_type,
            row.addon,
            row.recurring,
            row.purchase_modes,
            row.hot,
            row.hot_rank,
            now,
          ),
      );
      await db.batch(chunk);
    }
  })().catch((error) => {
    d1Ready.delete(db);
    throw error;
  });
  d1Ready.set(db, task);
  return task;
}

class D1SkuStore implements SkuStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async page(query: SkuQuery = {}): Promise<SkuPageView> {
    await ensureD1(this.db);
    const where = whereClause(query);
    const count = await this.db
      .prepare(`SELECT COUNT(*) AS n FROM skus ${where.clause}`)
      .bind(...where.params)
      .first<{ n: number }>();
    const bounds = pageBounds(count?.n ?? 0, query);
    const rows = await this.db
      .prepare(`SELECT * FROM skus ${where.clause} ORDER BY name COLLATE NOCASE ASC, code ASC LIMIT ? OFFSET ?`)
      .bind(...where.params, bounds.pageSize, (bounds.page - 1) * bounds.pageSize)
      .all<SkuRow>();
    const categories = await this.db
      .prepare("SELECT DISTINCT category FROM skus WHERE TRIM(category) <> '' ORDER BY category COLLATE NOCASE")
      .all<{ category: string }>();
    const allTotal = await this.db.prepare('SELECT COUNT(*) AS n FROM skus').first<{ n: number }>();
    return {
      items: rows.results.map(viewOf),
      total: count?.n ?? 0,
      allTotal: allTotal?.n ?? 0,
      page: bounds.page,
      pageSize: bounds.pageSize,
      totalPages: bounds.totalPages,
      categories: categories.results.map((row) => row.category),
    };
  }

  async get(code: string): Promise<SkuView | null> {
    await ensureD1(this.db);
    const row = await this.db.prepare('SELECT * FROM skus WHERE code = ?').bind(code).first<SkuRow>();
    return row ? viewOf(row) : null;
  }

  async create(input: SkuInput): Promise<SkuView | null> {
    await ensureD1(this.db);
    if (await this.get(input.code)) return null;
    const row = rowOf(input);
    await this.db
      .prepare(`INSERT INTO skus (${INSERT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`)
      .bind(
        row.code,
        row.name,
        row.category,
        row.subcategory,
        row.price,
        row.validity,
        row.quota,
        row.pack_type,
        row.addon,
        row.recurring,
        row.purchase_modes,
        new Date().toISOString(),
      )
      .run();
    return this.get(input.code);
  }

  async update(code: string, input: SkuInput): Promise<SkuView | null> {
    await ensureD1(this.db);
    if (!(await this.get(code))) return null;
    if (input.code !== code && (await this.get(input.code))) return null;
    const row = rowOf(input);
    await this.db
      .prepare(
        `UPDATE skus SET code = ?, name = ?, category = ?, subcategory = ?, price = ?, validity = ?, quota = ?,
         pack_type = ?, addon = ?, recurring = ?, purchase_modes = ?, updated_at = ? WHERE code = ?`,
      )
      .bind(
        row.code,
        row.name,
        row.category,
        row.subcategory,
        row.price,
        row.validity,
        row.quota,
        row.pack_type,
        row.addon,
        row.recurring,
        row.purchase_modes,
        new Date().toISOString(),
        code,
      )
      .run();
    return this.get(input.code);
  }

  async remove(code: string): Promise<boolean> {
    await ensureD1(this.db);
    const result = await this.db.prepare('DELETE FROM skus WHERE code = ?').bind(code).run();
    return (result.meta.changes ?? 0) > 0;
  }

  async hot(): Promise<SkuView[]> {
    await ensureD1(this.db);
    const rows = await this.db
      .prepare('SELECT * FROM skus WHERE hot = 1 ORDER BY hot_rank ASC, name COLLATE NOCASE ASC')
      .all<SkuRow>();
    return rows.results.map(viewOf);
  }

  async setHot(codes: string[]): Promise<boolean> {
    await ensureD1(this.db);
    if (codes.length) {
      const placeholders = codes.map(() => '?').join(', ');
      const found = await this.db
        .prepare(`SELECT code FROM skus WHERE code IN (${placeholders})`)
        .bind(...codes)
        .all<{ code: string }>();
      if (found.results.length !== codes.length) return false;
    }
    const statements = [this.db.prepare('UPDATE skus SET hot = 0, hot_rank = 0')];
    codes.forEach((code, index) => {
      statements.push(this.db.prepare('UPDATE skus SET hot = 1, hot_rank = ? WHERE code = ?').bind(index + 1, code));
    });
    await this.db.batch(statements);
    return true;
  }
}

export function getSkuStore(env: Env): SkuStore {
  return env.DB ? new D1SkuStore(env.DB) : memoryStore;
}

export function resetSkuStore(): void {
  memoryStore.reset();
}
