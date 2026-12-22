import { describe, expect, test } from "vitest";

import { hashPassword, isPasswordHash, verifyPassword } from "./password";

/** Tham số nhỏ cho test cho nhanh; tham số thật xem PASSWORD_PARAMS. */
const FAST = { N: 1024, r: 8, p: 1 };

describe("mật khẩu băm scrypt", () => {
  test("băm rồi kiểm đúng mật khẩu, sai mật khẩu thì không qua", async () => {
    const hash = await hashPassword("mật-khẩu dài 123", FAST);

    expect(isPasswordHash(hash)).toBe(true);
    expect(hash).toMatch(/^scrypt:1024:8:1:[\w-]+:[\w-]+$/);
    await expect(verifyPassword("mật-khẩu dài 123", hash)).resolves.toBe(true);
    await expect(verifyPassword("mật-khẩu dài 124", hash)).resolves.toBe(false);
  });

  test("cùng mật khẩu mỗi lần băm ra chuỗi khác (salt ngẫu nhiên)", async () => {
    expect(await hashPassword("abcdefghijkl", FAST)).not.toBe(await hashPassword("abcdefghijkl", FAST));
  });

  test("chuỗi băm sai định dạng hoặc tham số quá lớn thì coi là không khớp", async () => {
    for (const bad of ["", "plain", "scrypt:1024:8:1:abc", "bcrypt:1024:8:1:a:b", "scrypt:1000:8:1:a:b", "scrypt:4194304:8:1:YWJj:YWJj"]) {
      expect(isPasswordHash(bad)).toBe(false);
      await expect(verifyPassword("x", bad)).resolves.toBe(false);
    }
  });

  test("mật khẩu ngắn hơn 12 ký tự thì không băm", async () => {
    await expect(hashPassword("ngắn", FAST)).rejects.toThrow(/12 characters/);
  });
});
