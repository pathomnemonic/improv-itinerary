// Resolve a share link from the server when this device has no local record of it (the usual
// case for the person the link was sent to, and for any device with sync off). The server side is
// daybench.get_shared_trip behind the share edge function: an allowlist read that returns only the
// shared view (never costs, references, addresses or private items). Any failure resolves to null,
// and the page then says the link is not active, like every other share failure.

export const SHARE_FUNCTION_URL = 'https://replaqmcwynrxclunkck.supabase.co/functions/v1/share';

export interface ServerSharedItem {
  id: string;
  dayId: string;
  kind: string;
  title: string;
  startMin: number | null;
  endMin: number | null;
  booking: { fromCity?: string; toCity?: string } | null;
}

export interface ServerSharedTrip {
  days: { id: string; date: string; title?: string }[];
  items: ServerSharedItem[];
}

export type ShareFetch = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export async function resolveServerShare(
  token: string,
  fetchFn: ShareFetch = (u) => fetch(u),
): Promise<ServerSharedTrip | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  try {
    const res = await fetchFn(SHARE_FUNCTION_URL + '?token=' + token);
    if (!res.ok) return null;
    const body = (await res.json()) as { days?: unknown; items?: unknown } | null;
    if (!body || !Array.isArray(body.days) || !Array.isArray(body.items)) return null;
    const days = (body.days as Record<string, unknown>[])
      .filter((d) => typeof d.id === 'string' && typeof d.date === 'string')
      .map((d) => ({ id: d.id as string, date: d.date as string, title: typeof d.title === 'string' ? d.title : undefined }));
    const items = (body.items as Record<string, unknown>[])
      .filter((i) => typeof i.id === 'string' && typeof i.dayId === 'string' && typeof i.title === 'string')
      .map((i) => ({
        id: i.id as string,
        dayId: i.dayId as string,
        kind: typeof i.kind === 'string' ? i.kind : 'anchor',
        title: i.title as string,
        startMin: typeof i.startMin === 'number' ? i.startMin : null,
        endMin: typeof i.endMin === 'number' ? i.endMin : null,
        booking:
          i.booking && typeof i.booking === 'object'
            ? {
                fromCity: typeof (i.booking as Record<string, unknown>).fromCity === 'string' ? ((i.booking as Record<string, unknown>).fromCity as string) : undefined,
                toCity: typeof (i.booking as Record<string, unknown>).toCity === 'string' ? ((i.booking as Record<string, unknown>).toCity as string) : undefined,
              }
            : null,
      }));
    return { days, items };
  } catch {
    return null;
  }
}
