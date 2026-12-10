import { parseArgs } from 'node:util';
import { createDb } from '@stagepoi/db';
import { MODEL_ID, openRouterModel } from '@stagepoi/pipeline/llm.ts';
import { startTracing } from '@stagepoi/pipeline/tracing.ts';
import { diff, draft, pin, run } from './evals.ts';

// The frontier model that drafts labels. Through OpenRouter's ZDR endpoints only, like every call with Source content
// (docs/legal/openrouter.md); `zdr: true` fails the call if it has none.
const DRAFT_MODEL_ID = 'anthropic/claude-opus-5.5';

const model = (id: string) => {
  const m = openRouterModel(id);
  if (!m) throw new Error('OPENROUTER_API_KEY is not set');
  return m;
};

// `run` and `diff` read Fetches alike.
const readerOptions = { model: { type: 'string', default: MODEL_ID }, llm: { type: 'boolean', default: false } } as const;

const commands = {
  // `pin <source slug>...`: adds each Source's newest successful Fetch to the eval set.
  pin: async (db, slugs) => console.table(await pin(db, slugs)),
  // `draft [--model <id>]`: drafts labels for pinned Fetches without any, and the same-Concert pairs between them.
  draft: async (db, args) => {
    const { values } = parseArgs({ args, options: { model: { type: 'string', default: DRAFT_MODEL_ID } } });
    await draft(db, model(values.model));
  },
  // `run [--model <id>] [--llm]`: scores the model, with the Sources' own readers or the LLM extractor for every Fetch.
  run: async (db, args) => {
    const { values } = parseArgs({ args, options: readerOptions });
    console.table(await run(db, model(values.model), { modelId: values.model, llm: values.llm }));
  },
  // `diff [source slug...] [--model <id>] [--llm]`: prints which Listing and field each reader gets wrong, locally.
  diff: async (db, args) => {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: readerOptions });
    await diff(db, openRouterModel(values.model), { llm: values.llm, sources: positionals }); // deterministic readers need no key
  },
} satisfies Record<string, (db: ReturnType<typeof createDb>, args: string[]) => Promise<void>>;

const name = process.argv[2];
if (!name || !(name in commands)) {
  console.error(`usage: evals <${Object.keys(commands).join('|')}> [source slug... | --model <id> | --llm]`);
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

// Traces and experiments go to Langfuse masked (docs/legal/langfuse-cloud.md); a run must be recorded there, a diff stays local.
const shutdownTracing = name === 'diff' ? undefined : startTracing();
if (!shutdownTracing && name === 'run') throw new Error('LANGFUSE_PUBLIC_KEY is not set: eval runs are recorded as Langfuse experiments');
const db = createDb(url);
try {
  await commands[name as keyof typeof commands](db, process.argv.slice(3));
} finally {
  await db.destroy();
  await shutdownTracing?.();
}
