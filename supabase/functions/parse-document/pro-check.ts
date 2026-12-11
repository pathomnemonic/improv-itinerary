// Server side Pro check for cloud reading. The app's own gate is a courtesy; this is the one that
// counts. It asks the same question the app does, daybench.get_my_pro(), with the CALLER'S own token, so
// it can only ever hear about the caller and needs no service key. Anything other than a clear
// { active: true } is "not Pro": a missing token, a failed call and a malformed answer all fail closed.

type Res = { ok: boolean; json(): Promise<unknown> };
export type ProFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Res>;

export async function callerHasPro(
  authorization: string | null,
  env: { url: string; anonKey: string },
  fetchFn: ProFetch,
): Promise<boolean> {
  if (!authorization || !/^Bearer\s+\S+/i.test(authorization) || !env.url || !env.anonKey) return false;
  try {
    const res = await fetchFn(env.url.replace(/\/+$/, '') + '/rest/v1/rpc/get_my_pro', {
      method: 'POST',
      headers: {
        apikey: env.anonKey,
        authorization,
        'content-type': 'application/json',
        'content-profile': 'daybench',
      },
      body: '{}',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as Record<string, unknown> | null;
    return !!data && typeof data === 'object' && data.active === true;
  } catch {
    return false;
  }
}
