// FleetOps MZ — edge function `driver-push`.
//
// Sends the notifications of the drivers to their phones through Firebase Cloud Messaging. Nobody
// calls it but the database (`private.request_driver_push()`), which proves itself with a secret
// both sides know. The call carries no data: the function asks the database what is waiting.
//
// Secrets (npx supabase secrets set …):
//   DRIVER_PUSH_SECRET    the same value as `driver_push_secret` in the Vault
//   FCM_SERVICE_ACCOUNT   the JSON key file of the Firebase service account, whole
//
// It runs without a user's token (`verify_jwt = false` in supabase/config.toml).

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { dispatch, sameSecret } from './dispatch.ts';
import type { ServiceAccount } from './fcm.ts';
import type { PushNotification } from './messages.ts';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!sameSecret(request.headers.get('x-push-secret'), Deno.env.get('DRIVER_PUSH_SECRET'))) return json({ error: 'forbidden' }, 403);

  try {
    const key = Deno.env.get('FCM_SERVICE_ACCOUNT');
    // Before anything is claimed: an attempt without the key would be wasted.
    if (!key) return json({ error: 'not_configured' }, 503);
    const account = JSON.parse(key) as ServiceAccount;
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const result = await dispatch(
      {
        claim: async (limit) => {
          const { data, error } = await admin.rpc('claim_driver_pushes', { p_limit: limit });
          if (error) throw new Error(error.message);
          return data as PushNotification[];
        },
        settle: async (sent, deadTokens) => {
          const { error } = await admin.rpc('settle_driver_pushes', { p_sent: sent, p_dead_tokens: deadTokens });
          if (error) throw new Error(error.message);
        },
      },
      account,
    );
    return json(result);
  } catch (error) {
    // Never the key or a token: only what went wrong.
    console.error('[driver-push]', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'internal' }, 500);
  }
});
