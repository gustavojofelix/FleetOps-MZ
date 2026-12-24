import { audit } from './audit';
import { auth } from './auth';
import { common } from './common';
import { customers } from './customers';
import { dashboard } from './dashboard';
import { dispatch } from './dispatch';
import { documents } from './documents';
import { drivers } from './drivers';
import { expenses } from './expenses';
import { fuel } from './fuel';
import { incidents } from './incidents';
import { landing } from './landing';
import { legal } from './legal';
import { maintenance } from './maintenance';
import { navigation } from './navigation';
import { notifications } from './notifications';
import { profitability } from './profitability';
import { reports } from './reports';
import { search } from './search';
import { platform } from './platform';
import { settings } from './settings';
import { subscription } from './subscription';
import { countries, currencies, entities, validation } from './shared';
import { shell } from './shell';
import { trailers } from './trailers';
import { trips } from './trips';
import { users } from './users';
import { vehicles } from './vehicles';

/** Source dictionary: Portuguese (Mozambique). Every other language is typed against it. */
export const translations = {
  common,
  auth,
  navigation,
  shell,
  search,
  currencies,
  countries,
  entities,
  validation,
  dashboard,
  vehicles,
  drivers,
  trailers,
  customers,
  trips,
  incidents,
  dispatch,
  fuel,
  expenses,
  maintenance,
  profitability,
  reports,
  documents,
  notifications,
  users,
  audit,
  platform,
  settings,
  subscription,
  landing,
  legal,
};

export type SourceTranslations = typeof translations;
