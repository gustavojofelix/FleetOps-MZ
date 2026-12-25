import type { legal as source } from '../pt-MZ/legal';
import { TranslationOf } from '../../translation.types';

// Base text of the legal pages. To be reviewed by a lawyer before it is used with customers.
export const legal: TranslationOf<typeof source> = {
  back: 'Back',
  updated: 'Last updated: {date}',
  links: {
    terms: 'Terms of use',
    privacy: 'Privacy policy',
  },
  accept: {
    prefix: 'I have read and accept the',
    and: 'and the',
    required: 'To create the account you must accept the terms of use and the privacy policy.',
  },
  terms: {
    title: 'Terms of use',
    intro:
      'These terms govern the use of FleetOps MZ, a fleet and transport operations management application provided by {operator}. By creating an account or using the application, you accept these terms.',
    sections: {
      service: {
        title: '1. The service',
        body: 'FleetOps MZ lets a transport company record and follow its vehicles, drivers, trailers, customers, trips, fuel, expenses, maintenance and documents, and obtain indicators and reports from those records. The positions on the map marked as GPS are shared by the drivers from their phone, at the time shown; the others are estimated from the trips and their schedule. Currency conversions use the rates entered by the company itself and are indicative.',
      },
      account: {
        title: '2. Account and access',
        body: 'Each person uses their own account, with an e-mail and a password. You are responsible for keeping your password secret and for everything done with your account. The owner of the company decides who has access and with which role, and must remove the access of those who no longer need it.',
      },
      customerData: {
        title: '3. Company data',
        body: 'The data the company records in the application belongs to the company. {operator} processes that data only to provide the service, as described in the privacy policy. The company is responsible for the accuracy of what it records and for being entitled to record the personal data of its drivers, staff and customers.',
      },
      subscription: {
        title: '4. Trial, plans and payment',
        body: 'Every new company has a free trial. After the trial, use depends on a paid plan, activated once the payment is confirmed. Each plan has a limit of vehicles in service. When the trial or the paid period ends without renewal, the company becomes read-only: it can still consult and export its data but cannot change it until it renews. The plans and prices in force are those shown in the application or communicated by our team.',
      },
      acceptableUse: {
        title: '5. Acceptable use',
        body: 'You may not use the application for unlawful purposes, try to access the data of other companies, circumvent the limits of the plan, disrupt the service or resell access without written authorisation.',
      },
      availability: {
        title: '6. Availability and changes to the service',
        body: 'We work to keep the application available and secure, but we do not guarantee that it will run without interruptions or errors. There may be maintenance stoppages. Features may evolve; changes that significantly reduce the contracted service are announced with reasonable notice.',
      },
      liability: {
        title: '7. Liability',
        body: 'The application is a management support tool. Operational, financial and legal decisions remain with the company, which must confirm amounts and deadlines (for example, the validity of documents and inspections) before acting on them. To the extent permitted by law, {operator} is not liable for loss of profit or for indirect damage resulting from the use or the unavailability of the service.',
      },
      termination: {
        title: '8. End of use',
        body: 'The company may stop using the service at any time and ask for its data to be exported or deleted. We may suspend or end access in case of a breach of these terms or of non-payment, with prior notice whenever possible.',
      },
      changes: {
        title: '9. Changes to these terms',
        body: 'These terms may be updated. The version in force is the one published on this page, with the date of the last update. Relevant changes are communicated to the owners of the companies.',
      },
      law: {
        title: '10. Governing law',
        body: 'These terms are governed by the law of the Republic of Mozambique. Disputes that are not settled by agreement are submitted to the competent Mozambican courts.',
      },
      contact: {
        title: '11. Contact',
        body: 'For any question about these terms, contact the FleetOps MZ team through the support contacts you were given.',
      },
    },
  },
  privacy: {
    title: 'Privacy policy',
    intro: 'This policy explains which personal data is processed in FleetOps MZ, what for and with which safeguards. The service is provided by {operator}.',
    sections: {
      roles: {
        title: '1. Who is responsible for the data',
        body: 'The company that uses the application decides which data it records about its drivers, staff and customers, and is responsible for that processing. {operator} processes that data on behalf of the company, to provide the service. For the account data of each user (name, e-mail), {operator} is the controller.',
      },
      collected: {
        title: '2. Data we process',
        body: 'Account data: name, e-mail and password (stored encrypted, never in readable text). Company data: identification and contacts of the company and of its users and, at registration, the size of the fleet, the tools it uses, its reasons for changing and its plan and payment preferences. Operational data recorded by the company: drivers (name, contacts, driving licence and its validity), vehicles, customers, trips, costs and uploaded documents. Data recorded by drivers in the Driver app: trip steps, expenses and receipts, inspections, incidents, photos, and the name and signature of whoever receives a delivery. Location: the position of the phone when the driver records a step and allows it and, only if the driver turns on sharing for a trip, one position about every 5 minutes with the app open, between departure and arrival. If the driver accepts notifications, an identifier of the phone to deliver them. Technical records: who changed each record and when (audit) and the failures that occurred in the application (error message, screen where it happened, type of browser and user), used to fix problems.',
      },
      purposes: {
        title: '3. What we use it for',
        body: 'To authenticate users, provide the features of the application, generate notifications and reports, keep the data secure and consistent, give support and fix errors, and manage the subscription of the company. We do not sell personal data or use it for advertising.',
      },
      browser: {
        title: '4. Data kept in the browser',
        body: 'The application keeps in your browser only what it needs to work: the signed-in session and your preferences (language, theme, display currency). No advertising cookies or third-party tracking tools are used.',
      },
      processors: {
        title: '5. Who provides services to us',
        body: "The data is hosted with infrastructure providers: Supabase (database, authentication and files) and Netlify (hosting of the application). The map uses OpenStreetMap images, requested directly by the browser. Notifications on drivers' phones are delivered by Google (Firebase Cloud Messaging). These providers may have servers outside Mozambique and are bound to protect the data.",
      },
      security: {
        title: '6. Security',
        body: 'Each company only reaches its own data: the separation is enforced in the database and not just on the screens. Connections are encrypted, access depends on the role of each user and changes are recorded. No system is completely immune to incidents; if a data breach affects the company, we inform its owner without undue delay.',
      },
      retention: {
        title: '7. For how long',
        body: 'Data is kept while the company uses the service. When use ends, the company may ask for its data to be exported and deleted; backups are deleted in their normal rotation cycle. Shared positions are deleted after 90 days. Error records are deleted periodically. Demonstrations without registration, with everything entered in them, are deleted after 24 hours.',
      },
      rights: {
        title: '8. Rights of individuals',
        body: 'Anyone may ask to see, correct or delete their personal data. Drivers and staff should address the request to the company they work for, which decides about that data; we help the company to respond. Users may contact us directly about their account data.',
      },
      changes: {
        title: '9. Changes to this policy',
        body: 'This policy may be updated. The version in force is the one published on this page, with the date of the last update.',
      },
      contact: {
        title: '10. Contact',
        body: 'For privacy questions or to exercise your rights, contact the FleetOps MZ team through the support contacts you were given.',
      },
    },
  },
};
