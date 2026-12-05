import type { platform as source } from '../pt-MZ/platform';
import { TranslationOf } from '../../translation.types';

export const platform: TranslationOf<typeof source> = {
  title: 'Platform administration',
  subtitle: 'Reserved for the FleetOps team',
  navLabel: 'Platform sections',
  backToApp: 'Back to the application',
  menuLink: 'Platform administration',
  tabs: {
    errors: 'Errors',
  },
  errors: {
    title: 'Application errors',
    subtitle: 'Failures recorded in the browsers of the users of every company, newest first.',
    clearOlder: 'Delete older than {days} days',
    clearAll: 'Delete all',
    cleared: {
      one: '{count} error deleted.',
      other: '{count} errors deleted.',
    },
    columns: {
      when: 'Date',
      message: 'Message',
      where: 'Where',
      company: 'Company',
      version: 'Version',
    },
    detail: {
      user: 'User',
      browser: 'Browser',
    },
    confirm: {
      allTitle: 'Delete all errors?',
      olderTitle: 'Delete the errors older than {days} days?',
      message: 'Deleted errors cannot be recovered.',
    },
    empty: {
      title: 'No errors recorded',
      description: 'The application has not recorded any failure.',
    },
  },
};
