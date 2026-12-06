// Points the e2e build at the local Supabase that is running.
// Usage: API_URL=... ANON_KEY=... node tools/e2e-env.mjs   (the names `supabase status -o env` prints)
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../src/environments/environment.e2e.ts', import.meta.url);
const { API_URL: url, ANON_KEY: key } = process.env;
if (!url || !key) {
  console.log('API_URL / ANON_KEY not set: keeping the default local values.');
  process.exit(0);
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  console.error(`Refusing to point the e2e build at ${url}: the tests create and expire companies, so they only run against a local Supabase.`);
  process.exit(1);
}
const source = readFileSync(file, 'utf8')
  .replace(/supabaseUrl: '[^']*'/, `supabaseUrl: '${url}'`)
  .replace(/supabaseAnonKey:\s*'[^']*'/, `supabaseAnonKey:\n    '${key}'`);
writeFileSync(file, source);
console.log(`environment.e2e.ts now points at ${url}`);
