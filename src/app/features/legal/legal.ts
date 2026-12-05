/** Who provides the service, as named in the legal pages. */
export const LEGAL_OPERATOR = 'Alvor Software';

/** Day the legal texts (i18n namespace `legal`) were last changed. */
export const LEGAL_UPDATED_ON = '2026-12-05';

export type LegalDocument = 'terms' | 'privacy';

/** Sections of each document, in reading order (keys of `legal.<document>.sections`). */
export const LEGAL_SECTIONS: Readonly<Record<LegalDocument, readonly string[]>> = {
  terms: ['service', 'account', 'customerData', 'subscription', 'acceptableUse', 'availability', 'liability', 'termination', 'changes', 'law', 'contact'],
  privacy: ['roles', 'collected', 'purposes', 'browser', 'processors', 'security', 'retention', 'rights', 'changes', 'contact'],
};
