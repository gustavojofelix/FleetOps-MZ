// Firebase Cloud Messaging, HTTP v1. Only web-standard APIs, so it is tested without Deno.

import type { PushNotification, PushText } from './messages.ts';

/** The parts used of the key file Firebase gives for a service account. */
export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** `dead`: the app is no longer on that phone. `failed`: worth another try. */
export type SendResult = 'sent' | 'dead' | 'failed';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const encodeJson = (value: unknown): string => base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** Exchanges the service account for an access token that lasts an hour. */
export async function accessToken(account: ServiceAccount, request: typeof fetch = fetch, now = Date.now()): Promise<string> {
  const issuedAt = Math.floor(now / 1000);
  const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson({
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 3600,
  })}`;
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));

  const response = await request(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${base64Url(new Uint8Array(signature))}`,
    }),
  });
  if (!response.ok) throw new Error(`Google refused the service account (${response.status})`);
  return ((await response.json()) as { access_token: string }).access_token;
}

export function fcmMessage(notification: PushNotification, text: PushText, token: string): unknown {
  return {
    message: {
      token,
      notification: text,
      // What the app needs to open the right screen.
      data: {
        notificationId: notification.id,
        type: notification.type,
        entityType: notification.entityType,
        entityId: notification.entityId,
      },
      android: {
        priority: notification.priority === 'high' ? 'HIGH' : 'NORMAL',
        ttl: '86400s',
        // A newer message about the same thing takes the place of the earlier one.
        notification: { channel_id: 'dispatch', tag: `${notification.entityType}:${notification.entityId}` },
      },
    },
  };
}

export async function send(
  projectId: string,
  bearer: string,
  message: unknown,
  request: typeof fetch = fetch,
): Promise<SendResult> {
  try {
    const response = await request(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
    if (response.ok) return 'sent';
    const answer = await response.text();
    if (response.status === 404 && answer.includes('UNREGISTERED')) return 'dead';
    console.error(`[driver-push] FCM answered ${response.status}`);
    return 'failed';
  } catch {
    return 'failed';
  }
}
