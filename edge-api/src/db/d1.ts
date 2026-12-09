import type { Database } from "../gates";

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] | null }>;
}

export interface D1DatabaseBinding {
  prepare(query: string): D1PreparedStatement;
}

export function adaptD1Database(database: D1DatabaseBinding): Database {
  return {
    async query(sql, params = []) {
      const prepared = database.prepare(sql);
      const statement = params.length > 0 ? prepared.bind(...params) : prepared;
      const result = await statement.all();
      return { rows: result.results ?? [] };
    },
  };
}
