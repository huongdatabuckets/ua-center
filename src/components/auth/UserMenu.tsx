"use client";

import { LogoutOutlined, UserOutlined } from "@ant-design/icons";
import { Avatar, Dropdown, Space, Typography } from "antd";
import { useEffect, useState } from "react";

import { LOGIN_PATH } from "@/lib/auth/next-path";

/** Shown while sign-in is off (tests, or a sign-in layer in front of the app). */
const TEAM_LABEL = "UA Team";

/** The signed-in email with a sign-out menu; a neutral team label when the app runs without sign-in. */
export function UserMenu() {
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal, credentials: "same-origin" })
      .then((response) => (response.ok ? (response.json() as Promise<{ data?: { email?: unknown } }>) : null))
      .then((body) => setEmail(typeof body?.data?.email === "string" ? body.data.email : null))
      .catch(() => setEmail(null));
    return () => controller.abort();
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => null);
    window.location.assign(LOGIN_PATH);
  }

  const label = (
    <Space size={8}>
      <Avatar size={28} icon={<UserOutlined />} style={{ background: "#69b1ff" }} />
      <Typography.Text>{email ?? TEAM_LABEL}</Typography.Text>
    </Space>
  );
  if (!email) return label;
  return (
    <Dropdown menu={{ items: [{ key: "sign-out", icon: <LogoutOutlined />, label: "Sign out", onClick: signOut }] }} trigger={["click"]}>
      <a onClick={(event) => event.preventDefault()} style={{ cursor: "pointer" }}>
        {label}
      </a>
    </Dropdown>
  );
}
