// FleetOps MZ — edge function `driver-access`.
//
// Creates, resets and removes the login a driver uses in the FleetOps Driver mobile app.
// The driver signs in with their phone number and a PIN; no SMS is sent. Behind that, the login
// is an Auth user whose e-mail is an alias built from the phone number (`<digits>@<domain>`).
//
// Request (POST, with the manager's access token):
//   { "action": "grant" | "reset" | "revoke", "driverId": "<uuid>" }
// Response:
//   grant / reset → { "loginPhone": "258841234567", "pin": "493027" }   (the PIN is shown once)
//   revoke        → { "revoked": true }
//   error         → { "error": "<code>" } with a 4xx / 5xx status
//
// Who may call it is decided by the database (`driver_access_target`), with the caller's token.
// The service-role key never leaves this function.

import { createClient } from 'jsr:@supabase/supabase-js@2';

/** Must match `driverLoginDomain` in the Driver app's environment. */
const LOGIN_DOMAIN = Deno.env.get('DRIVER_LOGIN_DOMAIN') ?? 'drivers.fleetops.app';
const PIN_LENGTH = 6;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Action = 'grant' | 'reset' | 'revoke';

interface Target {
  driverId: string;
  organizationId: string;
  phone: string;
  userId: string | null;
  status: string;
}

class Failure extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/**
 * Digits of the phone number in international form. A national Mozambican mobile number
 * (9 digits starting with 8) gets the country code 258.
 */
export function loginPhone(phone: string): string {
  let digits = phone.replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 9 && digits.startsWith('8')) digits = `258${digits}`;
  if (digits.length < 9 || digits.length > 15) throw new Failure('phone_invalid', 422);
  return digits;
}

/** A PIN from the system's random source, never from Math.random. */
function newPin(): string {
  const values = crypto.getRandomValues(new Uint32Array(PIN_LENGTH));
  return Array.from(values, (value) => (value % 10).toString()).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const authorization = request.headers.get('Authorization');
    if (!authorization) throw new Failure('not_authenticated', 401);

    const { action, driverId } = (await request.json().catch(() => ({}))) as { action?: Action; driverId?: string };
    if (!driverId || !['grant', 'reset', 'revoke'].includes(action ?? '')) throw new Failure('bad_request', 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    // As the caller: the database decides whether this person may manage this driver.
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data, error } = await asCaller.rpc('driver_access_target', { p_driver_id: driverId });
    if (error) {
      if (error.code === 'P0002') throw new Failure('driver_not_found', 404);
      if (error.code === '42501') throw new Failure('forbidden', 403);
      throw new Failure('not_authenticated', 401);
    }
    const target = data as Target;

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const setLink = async (userId: string | null): Promise<void> => {
      const { error: linkError } = await admin
        .from('drivers')
        .update({ user_id: userId, access_granted_at: userId ? new Date().toISOString() : null })
        .eq('id', target.driverId);
      if (linkError) throw new Failure(linkError.code === '23505' ? 'login_in_use' : 'link_failed', 409);
    };

    if (action === 'revoke') {
      if (target.userId) {
        await setLink(null);
        const { error: deleteError } = await admin.auth.admin.deleteUser(target.userId);
        if (deleteError) throw new Failure('revoke_failed', 500);
      }
      return json({ revoked: true });
    }

    if (target.status === 'inactive') throw new Failure('driver_inactive', 409);
    const phone = loginPhone(target.phone);
    const email = `${phone}@${LOGIN_DOMAIN}`;
    const pin = newPin();
    // The app asks for a new PIN on the first sign-in after a grant or a reset.
    const metadata = { account_type: 'driver', must_change_pin: true };

    if (action === 'grant') {
      if (target.userId) throw new Failure('already_granted', 409);
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password: pin,
        email_confirm: true,
        user_metadata: metadata,
      });
      if (createError || !created.user) {
        // The same phone number already signs in as a driver somewhere else.
        throw new Failure(createError?.status === 422 ? 'phone_in_use' : 'create_failed', createError?.status === 422 ? 409 : 500);
      }
      try {
        await setLink(created.user.id);
      } catch (failure) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw failure;
      }
    } else {
      if (!target.userId) throw new Failure('not_granted', 409);
      // Also follows a changed phone number: the driver signs in with the current one.
      const { error: updateError } = await admin.auth.admin.updateUserById(target.userId, {
        email,
        password: pin,
        email_confirm: true,
        user_metadata: metadata,
      });
      if (updateError) throw new Failure(updateError.status === 422 ? 'phone_in_use' : 'reset_failed', updateError.status === 422 ? 409 : 500);
    }

    return json({ loginPhone: phone, pin });
  } catch (failure) {
    if (failure instanceof Failure) return json({ error: failure.code }, failure.status);
    console.error(failure);
    return json({ error: 'unexpected' }, 500);
  }
});
