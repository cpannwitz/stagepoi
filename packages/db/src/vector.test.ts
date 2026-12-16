import { afterAll, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb } from './index.ts';
import { testDatabaseUrl } from './test-global-setup.ts';

// pgvector is available wherever tests run: Docker, CI and cloud sessions (#105)
const db = createDb(testDatabaseUrl);
afterAll(() => db.destroy());

it('stores vectors and finds the nearest by cosine distance', async () => {
  // One connection, so the temporary table is visible to every query
  const nearest = await db.connection().execute(async (conn) => {
    await sql`CREATE TEMP TABLE vector_check (name text PRIMARY KEY, embedding vector(3) NOT NULL)`.execute(conn);
    await sql`INSERT INTO vector_check VALUES ('jazz', '[1,0,0]'), ('techno', '[0,1,0]'), ('swing', '[0.9,0.1,0]')`.execute(conn);
    const { rows } = await sql<{ name: string }>`
      SELECT name FROM vector_check ORDER BY embedding <=> ${'[1,0.05,0]'}::vector LIMIT 2
    `.execute(conn);
    await sql`DROP TABLE vector_check`.execute(conn);
    return rows.map((r) => r.name);
  });

  expect(nearest).toEqual(['jazz', 'swing']);
});
