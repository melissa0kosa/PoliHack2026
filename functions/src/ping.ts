/** Pure handler for the ping function, kept separate so it can be unit tested. */
export function pingHandler(uid: string | undefined): { ok: true; uid: string | null; time: string } {
  return { ok: true, uid: uid ?? null, time: new Date().toISOString() };
}
