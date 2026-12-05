import { version } from '../../package.json';
import { Environment } from './environment.model';

/**
 * Local Supabase (`supabase start`), used by the end-to-end tests. The key below is the public
 * anon key every local Supabase starts with; tools/e2e-env.mjs rewrites this file when the local
 * instance reports a different one.
 */
export const environment: Environment = {
  name: 'e2e',
  supabaseUrl: 'http://127.0.0.1:54321',
  supabaseAnonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0',
  appVersion: version,
};
