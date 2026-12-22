import "server-only";

/** Phong bì chung cho mọi API: success, data (null khi lỗi), error (null khi thành công). */
export type Envelope<T> = { success: true; data: T; error: null } | { success: false; data: null; error: string };

const NO_STORE = { "Cache-Control": "no-store" };

export const ok = <T>(data: T) => Response.json({ success: true, data, error: null } satisfies Envelope<T>, { headers: NO_STORE });
export const fail = (status: number, error: string, headers: Record<string, string> = {}) =>
  Response.json({ success: false, data: null, error } satisfies Envelope<never>, { status, headers: { ...NO_STORE, ...headers } });

const TOO_LARGE = "The request is too large.";

/** Đọc body tối đa `limit` byte; vượt thì dừng đọc ngay (kể cả body chunked không khai Content-Length) và trả null. */
export async function readCapped(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** Đọc body JSON tối đa `limit` byte; lỗi thì trả sẵn Response 413 / 415 / 400. */
export async function readJson(request: Request, limit: number): Promise<{ value: unknown } | Response> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return fail(415, "The body must be JSON (Content-Type: application/json).");
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > limit) return fail(413, TOO_LARGE);
  const text = await readCapped(request, limit);
  if (text === null) return fail(413, TOO_LARGE);
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return fail(400, "The body is not valid JSON.");
  }
}

