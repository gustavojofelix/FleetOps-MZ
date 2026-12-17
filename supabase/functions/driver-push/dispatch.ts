// Takes the notifications waiting in the database, sends them, and says what became of them.

import { accessToken, fcmMessage, send, ServiceAccount } from './fcm.ts';
import { PushNotification, pushText } from './messages.ts';

export interface PushQueue {
  claim(limit: number): Promise<PushNotification[]>;
  settle(sent: string[], deadTokens: string[]): Promise<void>;
}

const BATCH = 100;
/** One call empties the queue; a burst larger than this is left for the next one. */
const MAX_BATCHES = 10;

export async function dispatch(queue: PushQueue, account: ServiceAccount, request: typeof fetch = fetch): Promise<{ sent: number; failed: number }> {
  let bearer: string | null = null;
  let sent = 0;
  let failed = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const notifications = await queue.claim(BATCH);
    if (!notifications.length) break;
    bearer ??= await accessToken(account, request);

    const done: string[] = [];
    const dead: string[] = [];
    await Promise.all(
      notifications.map(async (notification) => {
        const results = await Promise.all(
          notification.devices.map(async ({ token, language }) => {
            const text = pushText(notification, language);
            // A kind this version does not know waits in the app.
            if (!text) return 'sent' as const;
            const result = await send(account.project_id, bearer!, fcmMessage(notification, text, token), request);
            if (result === 'dead') dead.push(token);
            return result;
          }),
        );
        // Tried again only if no phone got it: a second one must not repeat the first.
        if (results.includes('sent') || !results.includes('failed')) {
          done.push(notification.id);
        }
      }),
    );
    await queue.settle(done, dead);
    sent += done.length;
    failed += notifications.length - done.length;
    if (notifications.length < BATCH) break;
  }
  return { sent, failed };
}

/** Compares in a time that says nothing about where the difference is. */
export function sameSecret(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || given.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}
