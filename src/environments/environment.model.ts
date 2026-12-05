/** Settings that differ per deployment. Chosen at build time: see `fileReplacements` in angular.json. */
export interface Environment {
  name: 'production' | 'staging' | 'e2e';
  supabaseUrl: string;
  /**
   * The anon (publishable) key is meant to ship in the browser: data is protected by Row Level
   * Security, not by hiding this key. NEVER put the service_role key in the frontend.
   */
  supabaseAnonKey: string;
  /** Shown in error reports, so a report can be matched to a release. */
  appVersion: string;
}
