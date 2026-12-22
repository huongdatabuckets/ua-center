import { describe, expect, test } from "vitest";

import { isMcpToken, mcpTokenSecret, openMcpToken, sealMcpToken, tokenKey } from "./mcp-token";

const SECRET = "k".repeat(40);
const TOKEN = `dbmcp_${"A1b2".repeat(8)}`;

describe("MCP token cookie", () => {
  test("a sealed token opens for the same secret and the same person, whatever the email's case", () => {
    const value = sealMcpToken(TOKEN, SECRET, "An@Studio.vn");

    expect(value).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(value).not.toContain(TOKEN);
    expect(openMcpToken(value, SECRET, "an@studio.vn")).toBe(TOKEN);
  });

  test("another person, another secret, no secret, or a changed value gives null", () => {
    const value = sealMcpToken(TOKEN, SECRET, "an@studio.vn");
    const flipped = `${value.slice(0, -2)}${value.endsWith("AA") ? "BB" : "AA"}`;

    expect(openMcpToken(value, SECRET, "binh@studio.vn")).toBeNull();
    expect(openMcpToken(value, SECRET, null)).toBeNull();
    expect(openMcpToken(value, "z".repeat(40), "an@studio.vn")).toBeNull();
    expect(openMcpToken(value, null, "an@studio.vn")).toBeNull();
    expect(openMcpToken(flipped, SECRET, "an@studio.vn")).toBeNull();
  });

  test("with sign-in off the cookie is bound to no one in particular", () => {
    expect(openMcpToken(sealMcpToken(TOKEN, SECRET, null), SECRET, null)).toBe(TOKEN);
  });

  test("two seals of one token differ (fresh IV each time)", () => {
    expect(sealMcpToken(TOKEN, SECRET, null)).not.toBe(sealMcpToken(TOKEN, SECRET, null));
  });

  test.each([[undefined], [""], ["v1."], ["v1.abc"], ["v2.abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz"], [`v1.${"a".repeat(2000)}`]])("a broken cookie %j gives null", (value) => {
    expect(openMcpToken(value, SECRET, null)).toBeNull();
  });

  test("only well-formed tokens are sealed or recognised", () => {
    expect(isMcpToken(TOKEN)).toBe(true);
    for (const bad of ["", "dbmcp_short", `${TOKEN} `, `xx_${"a".repeat(30)}`, 12, null]) expect(isMcpToken(bad)).toBe(false);
    expect(() => sealMcpToken("not-a-token", SECRET, null)).toThrow();
  });

  test("the secret must be at least 32 characters", () => {
    expect(mcpTokenSecret({ AUTH_SECRET: ` ${SECRET} ` })).toBe(SECRET);
    expect(mcpTokenSecret({ AUTH_SECRET: "short" })).toBeNull();
    expect(mcpTokenSecret({})).toBeNull();
  });

  test("tokenKey is stable and does not contain the token", () => {
    expect(tokenKey(TOKEN)).toBe(tokenKey(TOKEN));
    expect(tokenKey(TOKEN)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenKey(TOKEN)).not.toBe(tokenKey(`${TOKEN}x`));
  });
});
