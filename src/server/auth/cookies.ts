/** Đọc và đặt cookie HttpOnly của phần đăng nhập (cookie phiên, cookie tạm của luồng Google). */

export interface CookieOptions {
  readonly maxAgeSeconds: number;
  readonly secure: boolean;
  /** Mặc định "/". */
  readonly path?: string;
}

/** Header Set-Cookie: luôn HttpOnly và SameSite=Lax (cookie vẫn đi kèm khi Google chuyển hướng về bằng GET). */
export function setCookieHeader(name: string, value: string, { maxAgeSeconds, secure, path = "/" }: CookieOptions): string {
  return [`${name}=${value}`, `Path=${path}`, "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSeconds}`, ...(secure ? ["Secure"] : [])].join("; ");
}

/** Giá trị cookie `name` trong header Cookie của request, nếu có. */
export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}
