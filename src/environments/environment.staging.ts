import { version } from '../../package.json';
import { Environment } from './environment.model';

/*
 * Staging project: `ng build --configuration staging`.
 * Fill in the URL and anon key when the staging Supabase project is created (docs/DEPLOYMENT.md).
 */
export const environment: Environment = {
  name: 'staging',
  supabaseUrl: 'https://STAGING-PROJECT-REF.supabase.co',
  supabaseAnonKey: 'STAGING-ANON-KEY',
  appVersion: `${version}-staging`,
};
