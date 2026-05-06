import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { runGymEnrichment } from '@/lib/data_ingest/enrichPipeline';

loadEnv({ path: path.resolve(process.cwd(), '.env.local'), override: false });
loadEnv();

const args = process.argv.slice(2);
const read = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

async function main() {
  const gymId = read('gym-id');
  const maxPages = Number(read('max-pages') ?? '8');
  const limit = Number(read('limit') ?? '0') || undefined;
  const summary = await runGymEnrichment({
    gymIds: gymId ? [gymId] : undefined,
    limit,
    maxPages,
    dryRun: args.includes('--dry-run'),
    skipLlm: args.includes('--skip-llm'),
    forceLlm: args.includes('--force-llm'),
    staleOnly: args.includes('--stale-only'),
  });
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
