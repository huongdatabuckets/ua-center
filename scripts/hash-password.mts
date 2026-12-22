/**
 * Tạo một mục cho AUTH_USERS: `npm run auth:hash -- email@example.com`.
 * Mật khẩu nhập ẩn (không hiện trên màn hình, không lưu vào lịch sử shell), in ra `email=chuỗi-băm`.
 * Chạy không có terminal (vd. qua pipe) thì đọc mật khẩu từ dòng đầu của stdin.
 */
import { createInterface } from "node:readline";

import { MIN_PASSWORD_LENGTH, hashPassword } from "../src/server/auth/password.ts";

const EMAIL = /^[^\s@,=]+@[^\s@,=]+\.[^\s@,=]+$/;

function ask(prompt: string): Promise<string> {
  const { stdin, stderr } = process;
  if (!stdin.isTTY) {
    const rl = createInterface({ input: stdin });
    return new Promise((resolve) => rl.once("line", (line) => (rl.close(), resolve(line))));
  }
  stderr.write(prompt);
  return new Promise((resolve) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stderr.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") process.exit(130);
        value = ch === "\u007f" ? value.slice(0, -1) : value + ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) {
    console.error("Usage: npm run auth:hash -- email@example.com");
    process.exit(1);
  }
  const password = await ask(`Password for ${email} (at least ${MIN_PASSWORD_LENGTH} characters): `);
  if (process.stdin.isTTY && (await ask("Again: ")) !== password) {
    console.error("The two entries do not match.");
    process.exit(1);
  }
  console.log(`${email}=${await hashPassword(password)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
