import { beforeAll, describe, expect, test } from "vitest";

import { createRateLimiter } from "../http/rate-limit";
import { BusyError } from "../http/limiter";
import { readAuthConfig, type AuthConfig } from "./config";
import { createLoginHandler, createLogoutHandler, createMeHandler, requestViewer, sessionCookie } from "./handlers";
import { hashPassword } from "./password";
import { createSessionToken } from "./session";

const SECRET = "s".repeat(40);
const PASSWORD = "mật khẩu thử nghiệm";
const NOW = Date.UTC(2026, 11, 18);
const ORIGIN = "http://hub.test";
let config: AuthConfig;

beforeAll(async () => {
  config = readAuthConfig({ AUTH_SECRET: SECRET, AUTH_USERS: `an@abi.vn=${await hashPassword(PASSWORD, { N: 1024, r: 8, p: 1 })}` });
});


function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "hub.test", origin: ORIGIN, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Chuỗi băm giả rẻ (N=1024): email không có tài khoản không phải chờ scrypt thật, test không bị quá giờ khi máy bận. */
const cheapDummy = () => hashPassword("no-such-account", { N: 1024, r: 8, p: 1 });
const login = (limit = 10) =>
  createLoginHandler({ config: () => config, now: () => NOW, limiter: createRateLimiter({ limit, windowMs: 60_000 }), dummyHash: cheapDummy });
const cookieOf = (res: Response) => res.headers.get("set-cookie") ?? "";

describe("POST /api/auth/login", () => {
  test("đúng mật khẩu thì đặt cookie phiên HttpOnly, SameSite=Lax, Secure", async () => {
    const res = await login()(post("/api/auth/login", { email: " An@ABI.vn ", password: PASSWORD }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { email: "an@abi.vn" }, error: null });
    expect(cookieOf(res)).toMatch(/^ua_session=[\w-]+\.[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure$/);
  });

  test("sai mật khẩu và email không tồn tại trả cùng một lỗi, không đặt cookie", async () => {
    const handler = login();
    const wrong = await handler(post("/api/auth/login", { email: "an@abi.vn", password: "sai mật khẩu rồi" }));
    const unknown = await handler(post("/api/auth/login", { email: "ai@abi.vn", password: PASSWORD }));

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe("Wrong email or password.");
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  test("chặn request từ trang khác hoặc thiếu Origin", async () => {
    expect((await login()(post("/api/auth/login", { email: "an@abi.vn", password: PASSWORD }, { origin: "https://evil.example" }))).status).toBe(403);
    const noOrigin = new Request(`${ORIGIN}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", host: "hub.test" }, body: "{}" });
    expect((await login()(noOrigin)).status).toBe(403);
  });

  test("body sai, quá lớn hoặc không phải JSON thì 400 / 413 / 415", async () => {
    const handler = login();

    expect((await handler(post("/api/auth/login", { email: "an@abi.vn" }))).status).toBe(400);
    expect((await handler(post("/api/auth/login", { email: "an@abi.vn", password: "x", admin: true }))).status).toBe(400);
    expect((await handler(post("/api/auth/login", "x".repeat(5000)))).status).toBe(413);
    expect((await handler(post("/api/auth/login", "{}", { "content-type": "text/plain" }))).status).toBe(415);
  });

  test("thử quá số lần cho phép thì 429, kể cả khi mật khẩu đúng", async () => {
    const handler = login(2);
    await handler(post("/api/auth/login", { email: "an@abi.vn", password: "sai mật khẩu 1" }));
    await handler(post("/api/auth/login", { email: "an@abi.vn", password: "sai mật khẩu 2" }));

    const res = await handler(post("/api/auth/login", { email: "an@abi.vn", password: PASSWORD }));

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("900");
  });

  test("không biết IP thật thì chỉ giới hạn theo email, không khoá chung mọi người", async () => {
    const handler = login(2);
    await handler(post("/api/auth/login", { email: "x1@abi.vn", password: "sai mật khẩu 1" }));
    await handler(post("/api/auth/login", { email: "x2@abi.vn", password: "sai mật khẩu 2" }));
    await handler(post("/api/auth/login", { email: "x3@abi.vn", password: "sai mật khẩu 3" }));

    expect((await handler(post("/api/auth/login", { email: "an@abi.vn", password: PASSWORD }))).status).toBe(200);
  });

  test("quá nhiều request kiểm mật khẩu cùng lúc thì 503 thay vì dồn bộ nhớ", async () => {
    const busy = { run: () => Promise.reject(new BusyError()), active: 2, queued: 8 };
    const handler = createLoginHandler({ config: () => config, limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }), verifier: busy });

    const res = await handler(post("/api/auth/login", { email: "an@abi.vn", password: PASSWORD }));

    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
  });

  test("tắt đăng nhập thì 400, cấu hình sai thì 503 không lộ lý do", async () => {
    const off = createLoginHandler({ config: () => ({ mode: "disabled" }) });
    const broken = createLoginHandler({ config: () => ({ mode: "misconfigured", reason: "AUTH_SECRET bí mật" }) });

    expect((await off(post("/api/auth/login", {}))).status).toBe(400);
    const res = await broken(post("/api/auth/login", {}));
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("AUTH_SECRET");
  });
});

describe("logout, me và kiểm phiên trong API", () => {
  const withCookie = (token: string, path = "/api/auth/me") => new Request(`${ORIGIN}${path}`, { headers: { cookie: `theme=dark; ua_session=${token}` } });
  const token = () => createSessionToken("an@abi.vn", SECRET, NOW, 3_600_000);

  test("logout xoá cookie; cần cùng Origin", async () => {
    const handler = createLogoutHandler({ config: () => config });

    expect(cookieOf(await handler(post("/api/auth/logout", {})))).toBe("ua_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure");
    expect((await handler(post("/api/auth/logout", {}, { origin: "https://evil.example" }))).status).toBe(403);
  });

  test("me trả email khi có phiên, 401 khi không; tắt đăng nhập thì required=false", async () => {
    const me = createMeHandler({ config: () => config, now: () => NOW });

    expect((await (await me(withCookie(token()))).json()).data).toEqual({ email: "an@abi.vn", required: true, games: null });
    expect((await me(withCookie("rác"))).status).toBe(401);
    expect((await (await createMeHandler({ config: () => ({ mode: "disabled" }) })(withCookie(""))).json()).data).toEqual({ email: null, required: false, games: null });
  });

  test("requestViewer đọc cookie phiên trong header Cookie", () => {
    expect(sessionCookie(withCookie(token()))).toBe(token());
    expect(requestViewer(withCookie(token(), "/api/report"), config, NOW)).toEqual({ email: "an@abi.vn", games: null });
    expect(requestViewer(withCookie("rác", "/api/report"), config, NOW)).toBeNull();
    expect(requestViewer(new Request(`${ORIGIN}/api/report`), { mode: "disabled" }, NOW)).toEqual({ email: null, games: null });
  });
});
