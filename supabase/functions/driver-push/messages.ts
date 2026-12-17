// What a push message says. It can appear on a locked phone, so it names the trip or the record and
// nothing else: no customer, no amount, no reason. The app shows the rest once it is open.

export type Language = 'pt' | 'en';

export interface PushNotification {
  id: string;
  type: string;
  params: Record<string, string>;
  priority: string;
  entityType: string;
  entityId: string;
  devices: { token: string; language: Language }[];
}

export interface PushText {
  title: string;
  body: string;
}

const TEXTS: Record<Language, Record<string, PushText>> = {
  pt: {
    tripAssigned: { title: 'Nova viagem', body: 'A viagem {{reference}} foi-lhe atribuída.' },
    tripScheduleChanged: { title: 'Horário alterado', body: 'Os horários da viagem {{reference}} mudaram.' },
    tripUpdated: { title: 'Viagem alterada', body: 'Os dados da viagem {{reference}} mudaram.' },
    tripCancelled: { title: 'Viagem cancelada', body: 'A viagem {{reference}} foi cancelada.' },
    tripRemoved: { title: 'Viagem retirada', body: 'A viagem {{reference}} já não lhe está atribuída.' },
    deliveryEvidenceRequired: { title: 'Falta a prova de entrega', body: 'Registe a prova de entrega da viagem {{reference}}.' },
    expenseApproved: { title: 'Despesa aprovada', body: 'A despesa {{reference}} foi aprovada.' },
    expenseRejected: { title: 'Despesa rejeitada', body: 'A despesa {{reference}} foi rejeitada. Veja o motivo na aplicação.' },
    incidentFollowUp: { title: 'Resposta ao incidente', body: 'As operações responderam ao incidente {{reference}}.' },
    documentExpiring: { title: 'Documento a expirar', body: 'Um documento expira em breve. Veja os documentos na aplicação.' },
    documentExpired: { title: 'Documento expirado', body: 'Um documento expirou. Veja os documentos na aplicação.' },
  },
  en: {
    tripAssigned: { title: 'New trip', body: 'Trip {{reference}} was assigned to you.' },
    tripScheduleChanged: { title: 'Schedule changed', body: 'The times of trip {{reference}} changed.' },
    tripUpdated: { title: 'Trip changed', body: 'The details of trip {{reference}} changed.' },
    tripCancelled: { title: 'Trip cancelled', body: 'Trip {{reference}} was cancelled.' },
    tripRemoved: { title: 'Trip taken off', body: 'Trip {{reference}} is no longer assigned to you.' },
    deliveryEvidenceRequired: { title: 'Proof of delivery missing', body: 'Record the proof of delivery of trip {{reference}}.' },
    expenseApproved: { title: 'Expense approved', body: 'Expense {{reference}} was approved.' },
    expenseRejected: { title: 'Expense rejected', body: 'Expense {{reference}} was rejected. See the reason in the app.' },
    incidentFollowUp: { title: 'Answer to your incident', body: 'Operations answered incident {{reference}}.' },
    documentExpiring: { title: 'Document expiring', body: 'A document expires soon. See the documents in the app.' },
    documentExpired: { title: 'Document expired', body: 'A document has expired. See the documents in the app.' },
  },
};

export function pushText(notification: Pick<PushNotification, 'type' | 'params'>, language: Language): PushText | null {
  const text = TEXTS[language]?.[notification.type];
  if (!text) return null;
  const fill = (template: string) => template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => notification.params[name] ?? '');
  return { title: fill(text.title), body: fill(text.body) };
}
