import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { dispatch, sameSecret } from '../../supabase/functions/driver-push/dispatch';
import type { ServiceAccount } from '../../supabase/functions/driver-push/fcm';
import { PushNotification, pushText } from '../../supabase/functions/driver-push/messages';

/* The edge function `driver-push` without Deno: everything but the few lines of index.ts. */

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ACCOUNT: ServiceAccount = {
  project_id: 'fleetops-test',
  client_email: 'push@fleetops-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
};

const notification = (id: string, tokens: string[], extra: Partial<PushNotification> = {}): PushNotification => ({
  id,
  type: 'tripAssigned',
  params: { reference: 'TR-0009', destination: 'Tete' },
  priority: 'high',
  entityType: 'trip',
  entityId: 'trip-9',
  devices: tokens.map((token) => ({ token, language: token.startsWith('en') ? 'en' : 'pt' })),
  ...extra,
});

function setUp(batches: PushNotification[][], fcm: (token: string) => Response = () => new Response('{}')) {
  const settled: { sent: string[]; dead: string[] }[] = [];
  const messages: any[] = [];
  const logins: URLSearchParams[] = [];
  const queue = {
    claim: async () => batches.shift() ?? [],
    settle: async (sent: string[], dead: string[]) => void settled.push({ sent, dead }),
  };
  const request = (async (url: string, init: RequestInit) => {
    if (url.includes('oauth2')) {
      logins.push(init.body as URLSearchParams);
      return Response.json({ access_token: 'bearer-1' });
    }
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/fleetops-test/messages:send');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer bearer-1' });
    const { message } = JSON.parse(init.body as string);
    messages.push(message);
    return fcm(message.token);
  }) as typeof fetch;
  return { run: () => dispatch(queue, ACCOUNT, request), settled, messages, logins };
}

describe('the push function', () => {
  it('sends in the language of each phone, with what the app needs to open the trip', async () => {
    const { run, messages, settled, logins } = setUp([[notification('n1', ['pt-1', 'en-1'])]]);
    expect(await run()).toEqual({ sent: 1, failed: 0 });
    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual({
      token: 'pt-1',
      notification: { title: 'Nova viagem', body: 'A viagem TR-0009 foi-lhe atribuída.' },
      data: { notificationId: 'n1', type: 'tripAssigned', entityType: 'trip', entityId: 'trip-9' },
      android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: 'dispatch', tag: 'trip:trip-9' } },
    });
    expect(messages[1].notification.body).toBe('Trip TR-0009 was assigned to you.');
    expect(settled).toEqual([{ sent: ['n1'], dead: [] }]);

    // Google accepts the login: signed with the key of the service account.
    const [header, claims, signature] = logins[0].get('assertion')!.split('.');
    expect(verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
      iss: ACCOUNT.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    });
  });

  it('does not log in to Google when nothing is waiting', async () => {
    const { run, logins, settled } = setUp([]);
    expect(await run()).toEqual({ sent: 0, failed: 0 });
    expect(logins).toHaveLength(0);
    expect(settled).toHaveLength(0);
  });

  it('forgets a phone without the app, and tries again only what reached nobody', async () => {
    const answers: Record<string, () => Response> = {
      dead: () => new Response('{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 }),
      down: () => new Response('{}', { status: 503 }),
      ok: () => new Response('{}'),
    };
    const { run, settled } = setUp(
      [[notification('gone', ['dead']), notification('later', ['down']), notification('one-of-two', ['down', 'ok']), notification('dead-and-down', ['dead', 'down'])]],
      (token) => answers[token](),
    );
    expect(await run()).toEqual({ sent: 2, failed: 2 });
    expect(settled[0].sent.sort()).toEqual(['gone', 'one-of-two']);
    expect(settled[0].dead).toEqual(['dead', 'dead']);
  });

  it('has a text for every kind of notification, without details of the company', () => {
    const types = [
      'tripAssigned',
      'tripScheduleChanged',
      'tripUpdated',
      'tripCancelled',
      'tripRemoved',
      'deliveryEvidenceRequired',
      'expenseApproved',
      'expenseRejected',
      'incidentFollowUp',
      'documentExpiring',
      'documentExpired',
    ];
    for (const type of types) {
      for (const language of ['pt', 'en'] as const) {
        const text = pushText({ type, params: { reference: 'REF-1', supplier: 'Galp', document: 'Seguro do Armando', destination: 'Tete' } }, language);
        expect(text?.title, type).toBeTruthy();
        expect(`${text?.title} ${text?.body}`, type).not.toMatch(/Galp|Armando|Tete|\{\{/);
      }
    }
    expect(pushText({ type: 'unknown', params: {} }, 'pt')).toBeNull();
  });

  it('answers only to the database', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    for (const [given, expected] of [['abd', 'abc'], ['ab', 'abc'], [null, 'abc'], ['', ''], ['abc', undefined]] as const) {
      expect(sameSecret(given, expected)).toBe(false);
    }
  });
});
