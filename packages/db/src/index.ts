import { Kysely, PostgresDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import type { DB } from './schema.ts';
import * as m0001 from './migrations/0001_initial.ts';
import * as m0002 from './migrations/0002_politeness.ts';
import * as m0003 from './migrations/0003_listing_facts.ts';
import * as m0004 from './migrations/0004_reader_config.ts';
import * as m0005 from './migrations/0005_dedupe.ts';
import * as m0006 from './migrations/0006_source_retired.ts';
import * as m0007 from './migrations/0007_special_cases.ts';
import * as m0008 from './migrations/0008_review.ts';
import * as m0009 from './migrations/0009_llm_extractor.ts';
import * as m0010 from './migrations/0010_llm_judge.ts';
import * as m0011 from './migrations/0011_linkless_ticket_offer.ts';
import * as m0012 from './migrations/0012_unparsed_time_text.ts';
import * as m0013 from './migrations/0013_pgvector.ts';

export type { DB } from './schema.ts';
export type Db = Kysely<DB>;

// date columns stay 'YYYY-MM-DD' strings instead of shifting through a JS Date
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export function createDb(connectionString: string): Db {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }),
  });
}

export async function migrateToLatest(db: Kysely<any>): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => ({ '0001_initial': m0001, '0002_politeness': m0002, '0003_listing_facts': m0003, '0004_reader_config': m0004, '0005_dedupe': m0005, '0006_source_retired': m0006, '0007_special_cases': m0007, '0008_review': m0008, '0009_llm_extractor': m0009, '0010_llm_judge': m0010, '0011_linkless_ticket_offer': m0011, '0012_unparsed_time_text': m0012, '0013_pgvector': m0013 }) },
  });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error;
}
