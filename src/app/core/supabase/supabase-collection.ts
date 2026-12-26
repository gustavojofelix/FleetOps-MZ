import { inject, signal } from '@angular/core';
import { EntityInput, IDS_PER_REQUEST, ListQuery, PagedResult, SortSpec } from '../data-access/query.model';
import { addDays, toIsoDateTime } from '../formatting/date-utils';
import { CurrencyCode, Money } from '../models';
import { CurrentOrganization } from './current-organization.service';
import { SUPABASE, isUuid, toError } from './supabase-client';

type Row = Record<string, unknown>;

/** The PostgREST filter builder, kept loose so subclasses can chain any filter. */
export type FilterBuilder = any;

export const toSnake = (key: string): string => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
export const toCamel = (key: string): string => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * Generic Supabase-backed CrudRepository for one tenant table.
 *
 * Mapping conventions (keep tables aligned with them):
 * - columns are the snake_case form of the model fields (`plateNumber` ↔ `plate_number`);
 * - `Money` fields listed in `moneyFields` are stored as `<field>_amount` + `<field>_currency`;
 * - `organization_id` is set from the signed-in user's organization on insert;
 * - `id`, `organization_id`, `created_at`, `updated_at` are never written by the client.
 * Tenant isolation and write permissions are enforced by RLS, not here.
 */
export abstract class SupabaseCollection<T extends { id: string }, Q extends ListQuery = ListQuery> {
  protected readonly client = inject(SUPABASE);
  protected readonly organization = inject(CurrentOrganization);
  private readonly version = signal(0);

  readonly changes = this.version.asReadonly();

  protected abstract readonly table: string;
  /**
   * View to read from, when some columns of the table are only for some roles: it has the same
   * columns, null where the role may not see them. Writes always go to the table.
   */
  protected readonly readFrom: string | null = null;
  /** PostgREST select, e.g. `'*, vehicle_status_changes(*)'`. */
  protected readonly select: string = '*';
  /** Columns matched (ilike) by the free-text search. */
  protected abstract readonly searchColumns: readonly string[];
  protected abstract readonly defaultSort: SortSpec;
  /** Frontend sort fields that are not a plain snake_case column (e.g. `name` → `last_name`). */
  protected readonly sortAliases: Record<string, string> = {};
  protected readonly moneyFields: readonly string[] = [];
  /** Model fields that are not columns of this table (embedded relations, derived values). */
  protected readonly readOnlyFields: readonly string[] = [];
  /** Write '' as null (optional date/number columns whose forms send ''). */
  protected readonly emptyAsNull: readonly string[] = [];
  /** Read null as '' (nullable columns whose model type is a non-null string). */
  protected readonly nullAsEmpty: readonly string[] = [];
  /** Embedded relations to order, e.g. `[{ table: 'trip_events', column: 'timestamp' }]`. */
  protected readonly embeddedOrder: readonly { table: string; column: string }[] = [];

  /** Select for a query; override to read a lighter row when the query asks for it. */
  protected selectFor(_query: Q): string {
    return this.select;
  }

  /** Entity-specific filters (status, type, …). */
  protected abstract applyFilters(request: FilterBuilder, query: Q): FilterBuilder;

  async list(query: Q = {} as Q): Promise<PagedResult<T>> {
    if (!query.pageSize) {
      // "Every match": read in blocks, PostgREST never returns more than its row limit at once.
      const items = (await this.readAll(() => this.filtered(query, false))).map((row) => this.fromRow(row));
      return { items, total: items.length, page: 1, pageSize: items.length };
    }
    const page = Math.max(1, query.page ?? 1);
    const from = (page - 1) * query.pageSize;
    const { data, error, count } = await this.filtered(query, true).range(from, from + query.pageSize - 1);
    if (error) throw toError(error);
    const items = (data as unknown as Row[]).map((row) => this.fromRow(row));
    return { items, total: count ?? items.length, page, pageSize: query.pageSize };
  }

  /** Number of rows matching the query, without reading them. */
  async count(query: Q = {} as Q): Promise<number> {
    let request = this.client.from(this.source).select('id', { count: 'exact', head: true });
    request = this.search(this.applyFilters(request, query), query);
    const { error, count } = await request;
    if (error) throw toError(error);
    return count ?? 0;
  }

  async all(): Promise<T[]> {
    return (await this.readAll(() => this.filtered({} as Q, false))).map((row) => this.fromRow(row));
  }

  async getById(id: string): Promise<T | undefined> {
    if (!isUuid(id)) return undefined;
    const { data, error } = await this.order(this.client.from(this.source).select(this.select).eq('id', id)).maybeSingle();
    if (error) throw toError(error);
    return data ? this.fromRow(data as unknown as Row) : undefined;
  }

  async getByIds(ids: readonly string[]): Promise<T[]> {
    const unique = [...new Set(ids.filter(isUuid))];
    const requests: Promise<Row[]>[] = [];
    for (let start = 0; start < unique.length; start += IDS_PER_REQUEST) {
      const chunk = unique.slice(start, start + IDS_PER_REQUEST);
      requests.push(
        Promise.resolve(this.order(this.client.from(this.source).select(this.select).in('id', chunk))).then(({ data, error }) => {
          if (error) throw toError(error);
          return (data ?? []) as Row[];
        }),
      );
    }
    return (await Promise.all(requests)).flat().map((row) => this.fromRow(row));
  }

  async create(input: EntityInput<T>): Promise<T> {
    const row = { ...this.toRow(input as Partial<EntityInput<T>>), organization_id: this.organization.organizationId() };
    const { data, error } = await this.client.from(this.table).insert(row).select(this.returning).single();
    if (error) throw toError(error);
    this.bump();
    return this.written(data as unknown as Row);
  }

  async update(id: string, changes: Partial<EntityInput<T>>): Promise<T> {
    const { data, error } = await this.client.from(this.table).update(this.toRow(changes)).eq('id', id).select(this.returning).single();
    if (error) throw toError(error);
    this.bump();
    return this.written(data as unknown as Row);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from(this.table).delete().eq('id', id);
    if (error) throw toError(error);
    this.bump();
  }

  /** Demo-only operation in the contract: real data is never reset from the browser. */
  reset(): void {}

  /** Call after any mutation (including RPCs) so reactive queries refetch. */
  protected bump(): void {
    this.version.update((v) => v + 1);
  }

  /** For changes made by the database on this table (triggers, RPCs of other repositories). */
  markChanged(): void {
    this.bump();
  }

  private get source(): string {
    return this.readFrom ?? this.table;
  }

  /** A write to a table with hidden columns can only answer with the id. */
  private get returning(): string {
    return this.readFrom ? 'id' : this.select;
  }

  private async written(row: Row): Promise<T> {
    if (!this.readFrom) return this.fromRow(row);
    const item = await this.getById(row['id'] as string);
    if (!item) throw new Error(`${this.table} ${String(row['id'])} not found`);
    return item;
  }

  protected fromRow(row: Row): T {
    const item: Row = {};
    for (const [column, value] of Object.entries(row)) item[toCamel(column)] = value;
    for (const field of this.moneyFields) {
      // Null when the role may not see it: the screens leave it out (revenue.view).
      item[field] = { amount: Number(item[`${field}Amount`] ?? 0), currency: (item[`${field}Currency`] ?? 'MZN') as CurrencyCode } satisfies Money;
      delete item[`${field}Amount`];
      delete item[`${field}Currency`];
    }
    for (const field of this.nullAsEmpty) if (item[field] === null) item[field] = '';
    return item as unknown as T;
  }

  protected toRow(input: Partial<EntityInput<T>>): Row {
    const row: Row = {};
    const skip = new Set(['id', 'organizationId', 'createdAt', 'updatedAt', ...this.readOnlyFields]);
    for (const [field, value] of Object.entries(input as Row)) {
      if (skip.has(field) || value === undefined) continue;
      if (this.moneyFields.includes(field)) {
        const money = value as Money | null;
        row[`${toSnake(field)}_amount`] = money?.amount ?? 0;
        row[`${toSnake(field)}_currency`] = money?.currency ?? 'MZN';
        continue;
      }
      row[toSnake(field)] = this.emptyAsNull.includes(field) && value === '' ? null : value;
    }
    return row;
  }

  /** Select with the query's filters, search and sort (always ending on `id`, so blocks never overlap). */
  private filtered(query: Q, withCount: boolean): FilterBuilder {
    const columns = this.selectFor(query);
    const select = this.client.from(this.source).select(columns, withCount ? { count: 'exact' } : undefined);
    const request = this.search(this.applyFilters(select, query), query);
    const sort = query.sort ?? this.defaultSort;
    return this.order(request.order(this.sortColumn(sort.field), { ascending: sort.direction === 'asc' }).order('id'), columns);
  }

  private search(request: FilterBuilder, query: Q): FilterBuilder {
    const term = sanitizeSearch(query.search);
    if (!term || !this.searchColumns.length) return request;
    return request.or(this.searchColumns.map((column) => `${column}.ilike.%${term}%`).join(','));
  }

  /** Reads every row of a request, one block at a time. `build` must return a fresh request. */
  protected async readAll(build: () => FilterBuilder): Promise<Row[]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += READ_BLOCK) {
      const { data, error } = await build().range(from, from + READ_BLOCK - 1);
      if (error) throw toError(error);
      const block = (data ?? []) as Row[];
      rows.push(...block);
      if (block.length < READ_BLOCK) return rows;
    }
  }

  private sortColumn(field: string): string {
    return this.sortAliases[field] ?? toSnake(field);
  }

  /** Orders the embedded relations that the select actually reads. */
  private order(request: FilterBuilder, columns: string = this.select): FilterBuilder {
    for (const embedded of this.embeddedOrder) {
      if (columns.includes(embedded.table)) request = request.order(embedded.column, { referencedTable: embedded.table });
    }
    return request;
  }
}

/** Rows per request when reading a whole result. Must not exceed the API row limit (`max_rows`). */
export const READ_BLOCK = 1000;

/** Inclusive calendar-date range on a `date` column. */
export function dateRange(request: FilterBuilder, column: string, from?: string | null, to?: string | null): FilterBuilder {
  if (from) request = request.gte(column, from);
  if (to) request = request.lt(column, addDays(to, 1));
  return request;
}

/** Inclusive calendar-date range on a `timestamptz` column: days start at midnight company time. */
export function timestampRange(request: FilterBuilder, column: string, from?: string | null, to?: string | null): FilterBuilder {
  if (from) request = request.gte(column, toIsoDateTime(from));
  if (to) request = request.lt(column, toIsoDateTime(addDays(to, 1)));
  return request;
}

/** Adds `.eq(column, value)` only when a filter value is set. */
export function eqIf(request: FilterBuilder, column: string, value: unknown): FilterBuilder {
  return value === null || value === undefined || value === '' ? request : request.eq(column, value);
}

/** Characters with meaning in PostgREST `or=(…)` / ilike filters are dropped from user search. */
export function sanitizeSearch(search: string | undefined): string {
  return (search ?? '').replace(/[,()*%\\"]/g, ' ').trim();
}
