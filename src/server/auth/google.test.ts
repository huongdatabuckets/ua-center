import { createHash } from "node:crypto";

import { beforeAll, describe, expect, test, vi } from "vitest";

import { readAuthConfig, type AuthConfig } from "./config";
import { checkClaims, createGoogleCallbackHandler, createGoogleStartHandler, decodeIdToken, OAUTH_COOKIE, type FetchLike } from "./google";
import { createLoginHandler } from "./handlers";
import { hashPassword } from "./password";
import { verifySessionToken } from "./session";

const SECRET = "s".repeat(40);
const NOW = Date.UTC(2026, 11, 18);
const PUBLIC = "https://hub.abi.vn";
const CLIENT = "client-123.apps.googleusercontent.com";
let HASH = "";

beforeAll(async () => {
  HASH = await hashPassword("mật khẩu thử nghiệm", { N: 1024, r: 8, p: 1 });
});

const env = (extra: Record<string, string> = {}) => ({
  AUTH_SECRET: SECRET,
  AUTH_USERS: `an@abi.vn=google,binh@abi.vn=${HASH}`,
  GOOGLE_CLIENT_ID: CLIENT,
  GOOGLE_CLIENT_SECRET: "bi-mat-thu",
  AUTH_PUBLIC_URL: PUBLIC,
  ...extra,
});

const idToken = (claims: Record<string, unknown>) =>
  ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "chu-ky"].join(".");

const goodClaims = (nonce: string, extra: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com",
  aud: CLIENT,
  exp: NOW / 1000 + 3600,
  iat: NOW / 1000,
  nonce,
  email: "An@ABI.vn",
  email_verified: true,
  hd: "abi.vn",
  ...extra,
});

/** Bấm nút Google: trả về URL Google và cookie luồng. */
async function start(config: AuthConfig, next = "/apps/slicemaster/campaign-center") {
  const res = await createGoogleStartHandler({ config: () => config, now: () => NOW })(new Request(`${PUBLIC}/api/auth/google/start?next=${encodeURIComponent(next)}`));
  const google = new URL(res.headers.get("location") ?? "");
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  return { res, google, cookie };
}

function callback(config: AuthConfig, query: string, cookie: string, fetchImpl: FetchLike, at = NOW) {
  const log = vi.fn();
  const handler = createGoogleCallbackHandler({ config: () => config, now: () => at, fetch: fetchImpl, log });
  return { log, res: handler(new Request(`${PUBLIC}/api/auth/google/callback?${query}`, { headers: { cookie } })) };
}

const tokenEndpoint = (claims: (nonce: string) => Record<string, unknown>, nonce: () => string) =>
  vi.fn<FetchLike>(async () => Response.json({ id_token: idToken(claims(nonce())), access_token: "x" }));

describe("cấu hình Google", () => {
  test("đọc client, redirect URI theo AUTH_PUBLIC_URL, tên miền chữ thường", () => {
    const config = readAuthConfig(env({ AUTH_GOOGLE_DOMAIN: " ABI.vn " }));

    expect(config.mode === "enabled" && config.google).toEqual({
      clientId: CLIENT,
      clientSecret: "bi-mat-thu",
      publicUrl: PUBLIC,
      redirectUri: `${PUBLIC}/api/auth/google/callback`,
      domain: "abi.vn",
    });
  });

  test("không khai client thì tắt Google; tài khoản `google` lúc đó là cấu hình sai", () => {
    const plain = readAuthConfig({ AUTH_SECRET: SECRET, AUTH_USERS: `binh@abi.vn=${HASH}` });

    expect(plain.mode === "enabled" && plain.google).toBeNull();
    expect(readAuthConfig({ AUTH_SECRET: SECRET, AUTH_USERS: "an@abi.vn=google" }).mode).toBe("misconfigured");
  });

  test("thiếu nửa client, URL không phải https gốc, tên miền sai thì misconfigured", () => {
    const cases: Record<string, string>[] = [
      { GOOGLE_CLIENT_SECRET: "" },
      { GOOGLE_CLIENT_ID: "" },
      { AUTH_PUBLIC_URL: "" },
      { AUTH_PUBLIC_URL: "http://hub.abi.vn" },
      { AUTH_PUBLIC_URL: "https://hub.abi.vn/hub" },
      { AUTH_PUBLIC_URL: "https://hub.abi.vn/?x=1" },
      { AUTH_GOOGLE_DOMAIN: "abi" },
      { AUTH_GOOGLE_DOMAIN: "abi.vn/x" },
    ];
    for (const extra of cases) {
      expect(readAuthConfig(env(extra)).mode, JSON.stringify(extra)).toBe("misconfigured");
    }
    expect(readAuthConfig(env({ AUTH_PUBLIC_URL: "http://localhost:3000" })).mode).toBe("enabled");
  });
});

describe("GET /api/auth/google/start", () => {
  test("chuyển sang Google với state, nonce, PKCE S256, hd; cookie luồng HttpOnly chỉ cho đường dẫn Google", async () => {
    const config = readAuthConfig(env({ AUTH_GOOGLE_DOMAIN: "abi.vn" }));
    const { res, google } = await start(config);

    expect(res.status).toBe(303);
    expect(google.origin + google.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(google.searchParams)).toMatchObject({
      client_id: CLIENT,
      redirect_uri: `${PUBLIC}/api/auth/google/callback`,
      response_type: "code",
      scope: "openid email",
      code_challenge_method: "S256",
      hd: "abi.vn",
    });
    expect(google.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(res.headers.get("set-cookie")).toMatch(/^ua_oauth=[\w-]+\.[\w-]+; Path=\/api\/auth\/google; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  });

  test("chưa cấu hình Google thì về trang đăng nhập", async () => {
    const res = await createGoogleStartHandler({ config: () => readAuthConfig({ AUTH_SECRET: SECRET, AUTH_USERS: `b@abi.vn=${HASH}` }) })(
      new Request(`${PUBLIC}/api/auth/google/start`),
    );

    expect([res.status, res.headers.get("location")]).toEqual([303, "/login"]);
  });
});

describe("GET /api/auth/google/callback", () => {
  const config = () => readAuthConfig(env({ AUTH_GOOGLE_DOMAIN: "abi.vn" }));

  async function flow(claims: (nonce: string) => Record<string, unknown>, cfg = config()) {
    const s = await start(cfg);
    const state = s.google.searchParams.get("state")!;
    const nonce = s.google.searchParams.get("nonce")!;
    const fetchImpl = tokenEndpoint(claims, () => nonce);
    const { res, log } = callback(cfg, `code=abc&state=${state}`, s.cookie, fetchImpl);
    return { res: await res, log, fetchImpl, challenge: s.google.searchParams.get("code_challenge") };
  }

  test("đúng hết: đặt cookie phiên cho email trong AUTH_USERS, xoá cookie luồng, về trang cần tới", async () => {
    const { res, fetchImpl, challenge } = await flow((n) => goodClaims(n));

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${PUBLIC}/apps/slicemaster/campaign-center`);
    const cookies = res.headers.getSetCookie();
    expect(cookies[0]).toMatch(/^ua_oauth=; Path=\/api\/auth\/google;.*Max-Age=0/);
    const session = /^ua_session=([^;]+)/.exec(cookies[1] ?? "")?.[1];
    expect(verifySessionToken(session, SECRET, NOW + 1)).toMatchObject({ sub: "an@abi.vn" });

    // Gửi code kèm PKCE verifier khớp code_challenge đã gửi Google, và client secret chỉ đi tới token endpoint.
    const [url, init] = fetchImpl.mock.calls[0]!;
    const body = new URLSearchParams(String(init.body));
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(createHash("sha256").update(body.get("code_verifier")!).digest("base64url")).toBe(challenge);
    expect(Object.fromEntries(body)).toMatchObject({ grant_type: "authorization_code", code: "abc", client_secret: "bi-mat-thu" });
  });

  test("email không có trong AUTH_USERS, ngoài tên miền hoặc chưa xác minh: google_denied, không có phiên", async () => {
    for (const extra of [{ email: "la@abi.vn" }, { hd: "other.vn", email: "an@other.vn" }, { hd: undefined }, { email_verified: false }]) {
      const { res } = await flow((n) => goodClaims(n, extra));

      expect(res.headers.get("location"), JSON.stringify(extra)).toBe(`${PUBLIC}/login?error=google_denied`);
      expect(res.headers.getSetCookie().some((c) => c.startsWith("ua_session="))).toBe(false);
    }
  });

  test("claim sai (iss, aud, nonce, hết hạn) hoặc token endpoint lỗi: google_failed, có ghi log", async () => {
    for (const extra of [{ iss: "https://evil.example" }, { aud: "khac" }, { nonce: "khac" }, { exp: NOW / 1000 - 3600 }, { iat: NOW / 1000 + 3600 }]) {
      const { res, log } = await flow((n) => goodClaims(n, extra));

      expect(res.headers.get("location"), JSON.stringify(extra)).toBe(`${PUBLIC}/login?error=google_failed`);
      expect(log).toHaveBeenCalled();
    }
    const s = await start(config());
    const failing = vi.fn<FetchLike>(async () => new Response("{}", { status: 400 }));
    const { res, log } = callback(config(), `code=abc&state=${s.google.searchParams.get("state")}`, s.cookie, failing);
    expect((await res).headers.get("location")).toBe(`${PUBLIC}/login?error=google_failed`);
    expect(log).toHaveBeenCalledWith("token endpoint trả 400");
  });

  test("state sai, thiếu cookie luồng hoặc quá 10 phút: google_expired, không gọi Google", async () => {
    const s = await start(config());
    const state = s.google.searchParams.get("state")!;
    const fetchImpl = vi.fn<FetchLike>();
    const cases: [string, string, number][] = [
      [`code=abc&state=khac`, s.cookie, NOW],
      [`code=abc&state=${state}`, "", NOW],
      [`code=abc&state=${state}`, `${OAUTH_COOKIE}=gia.mao`, NOW],
      [`code=abc&state=${state}`, s.cookie, NOW + 11 * 60_000],
      [`state=${state}`, s.cookie, NOW],
    ];
    for (const [query, cookie, at] of cases) {
      expect((await callback(config(), query, cookie, fetchImpl, at).res).headers.get("location"), query).toBe(`${PUBLIC}/login?error=google_expired`);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("người dùng bấm huỷ ở Google: google_cancel", async () => {
    const { res } = callback(config(), "error=access_denied&state=x", "", vi.fn<FetchLike>());

    expect((await res).headers.get("location")).toBe(`${PUBLIC}/login?error=google_cancel`);
  });

  test("next ngoài app bị bỏ, về trang chủ", async () => {
    const cfg = config();
    const s = await start(cfg, "https://evil.example/x");
    const fetchImpl = tokenEndpoint((n) => goodClaims(n), () => s.google.searchParams.get("nonce")!);
    const { res } = callback(cfg, `code=abc&state=${s.google.searchParams.get("state")}`, s.cookie, fetchImpl);

    expect((await res).headers.get("location")).toBe(`${PUBLIC}/`);
  });
});

describe("id_token và tài khoản chỉ dùng Google", () => {
  test("decodeIdToken: JWT hỏng thì null", () => {
    for (const bad of [undefined, 1, "", "a.b", "a.!!!.c", "a.b.c.d"]) expect(decodeIdToken(bad)).toBeNull();
    expect(decodeIdToken(idToken({ email: "a@b.vn" }))).toEqual({ email: "a@b.vn" });
  });

  test("checkClaims không giới hạn tên miền thì nhận gmail đã xác minh", () => {
    const cfg = readAuthConfig(env());
    if (cfg.mode !== "enabled" || !cfg.google) throw new Error("cần Google");

    expect(checkClaims(goodClaims("n", { email: "x@gmail.com", hd: undefined }), cfg.google, "n", NOW)).toEqual({ email: "x@gmail.com" });
  });

  test("tài khoản `google` không đăng nhập bằng mật khẩu được (cùng lỗi như sai mật khẩu)", async () => {
    const cfg = readAuthConfig(env());
    const login = createLoginHandler({ config: () => cfg, now: () => NOW, dummyHash: async () => HASH });
    const req = (password: string) =>
      new Request(`${PUBLIC}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", host: "hub.abi.vn", origin: PUBLIC },
        body: JSON.stringify({ email: "an@abi.vn", password }),
      });

    for (const password of ["google", "bất kỳ"]) expect((await login(req(password))).status).toBe(401);
  });
});
