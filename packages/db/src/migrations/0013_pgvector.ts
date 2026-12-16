import { sql, type Kysely } from 'kysely';

// pgvector for Concert embeddings (#92, #105). Docker and CI run the pgvector/pgvector image, cloud sessions build it in scripts/cloud-setup.sh.
export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE EXTENSION IF NOT EXISTS vector`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP EXTENSION IF EXISTS vector`.execute(db);
}
