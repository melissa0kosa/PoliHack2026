import { signInOnStart } from '@/lib/sign-in';

function fakeClient({
  sessionUserId,
  anonUserId,
  anonError,
  throws,
}: {
  sessionUserId?: string;
  anonUserId?: string;
  anonError?: string;
  throws?: boolean;
}) {
  const signInAnonymously = jest.fn(async () => ({
    data: { user: anonUserId ? { id: anonUserId } : null },
    error: anonError ? { message: anonError } : null,
  }));
  const getSession = jest.fn(async () => {
    if (throws) throw new Error('network down');
    return { data: { session: sessionUserId ? { user: { id: sessionUserId } } : null } };
  });
  // Only the two auth methods used by signInOnStart are faked.
  const client = { auth: { getSession, signInAnonymously } } as never;
  return { client, signInAnonymously };
}

describe('signInOnStart', () => {
  it('reuses a stored session without signing in again', async () => {
    const { client, signInAnonymously } = fakeClient({ sessionUserId: 'u1' });
    await expect(signInOnStart(client, null)).resolves.toEqual({
      status: 'signedIn',
      userId: 'u1',
    });
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it('signs in anonymously when there is no session', async () => {
    const { client, signInAnonymously } = fakeClient({ anonUserId: 'anon-1' });
    await expect(signInOnStart(client, null)).resolves.toEqual({
      status: 'signedIn',
      userId: 'anon-1',
    });
    expect(signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('goes offline when anonymous sign-in is rejected', async () => {
    const { client } = fakeClient({ anonError: 'Anonymous sign-ins are disabled' });
    await expect(signInOnStart(client, null)).resolves.toEqual({
      status: 'offline',
      reason: 'Anonymous sign-ins are disabled',
    });
  });

  it('goes offline when Supabase cannot be reached', async () => {
    const { client } = fakeClient({ throws: true });
    await expect(signInOnStart(client, null)).resolves.toEqual({
      status: 'offline',
      reason: 'Could not reach Supabase',
    });
  });

  it('goes offline with the config error when there is no client', async () => {
    await expect(signInOnStart(null, 'Supabase is not configured')).resolves.toEqual({
      status: 'offline',
      reason: 'Supabase is not configured',
    });
  });
});
