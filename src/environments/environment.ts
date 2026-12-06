import { version } from '../../package.json';
import { Environment } from './environment.model';

/** Production project (also used by `ng serve`). */
export const environment: Environment = {
  name: 'production',
  supabaseUrl: 'https://wvyibznxvicorywiapgu.supabase.co',
  supabaseAnonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind2eWliem54dmljb3J5d2lhcGd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNzk4MTMsImV4cCI6MjEwOTk1NTgxM30.Zb1QGEnLTlCXSDeihoPZqnszl1v-XEnsIfvpFwdLKrE',
  appVersion: version,
};
