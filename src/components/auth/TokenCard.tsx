"use client";

import { Alert, Button, Card, Flex, Form, Input, Space, Typography } from "antd";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { LogoMark } from "@/components/layout/Logo";
import { safeNext } from "@/lib/auth/next-path";

const NETWORK_ERROR = "Could not reach the server. Try again later.";

/** null when the request succeeded; otherwise the message to show. */
async function send(method: "POST" | "DELETE", token?: string): Promise<string | null> {
  try {
    const response = await fetch("/api/mcp-token", {
      method,
      headers: { "Content-Type": "application/json" },
      body: token === undefined ? undefined : JSON.stringify({ token }),
      credentials: "same-origin",
    });
    if (response.ok) return null;
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : NETWORK_ERROR;
  } catch {
    return NETWORK_ERROR;
  }
}

/** Where a viewer enters their Databuckets MCP token once; it is stored encrypted in a cookie the page cannot read. */
export function TokenCard({ live }: { live: boolean }) {
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save({ token }: { token: string }) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const failure = await send("POST", token.trim());
    if (failure === null) {
      // A full load, so every later request carries the new token cookie.
      window.location.assign(next);
      return;
    }
    setError(failure);
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const failure = await send("DELETE");
    setError(failure);
    setNotice(failure === null ? "The token saved in this browser was removed." : null);
    setBusy(false);
  }

  return (
    <Flex align="center" justify="center" style={{ minHeight: "100vh", padding: 16 }}>
      <Card style={{ width: 460 }}>
        <Flex align="center" gap={12} style={{ marginBottom: 16 }}>
          <LogoMark size={40} />
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Databuckets MCP token
            </Typography.Title>
            <Typography.Text type="secondary">Entered once, used to load your reports</Typography.Text>
          </div>
        </Flex>
        {live ? (
          <>
            <Typography.Paragraph type="secondary">
              Reports are loaded from Databuckets with your own token, so you see what your account may see. Create one in
              Databuckets (MCP section) and paste it here. It is stored encrypted and is never shown again.
            </Typography.Paragraph>
            <Form<{ token: string }> layout="vertical" requiredMark={false} onFinish={save}>
              <Form.Item label="MCP token" name="token" rules={[{ required: true, whitespace: true, message: "Paste your token" }]}>
                <Input.Password size="large" placeholder="dbmcp_…" autoComplete="off" autoFocus />
              </Form.Item>
              {error && <Alert type="error" showIcon message={error} role="alert" style={{ marginBottom: 16 }} />}
              {notice && <Alert type="success" showIcon message={notice} style={{ marginBottom: 16 }} />}
              <Space>
                <Button type="primary" htmlType="submit" size="large" loading={busy}>
                  Save token
                </Button>
                <Button size="large" onClick={remove} disabled={busy}>
                  Remove saved token
                </Button>
              </Space>
            </Form>
          </>
        ) : (
          <Alert type="info" showIcon message="This server reads CSV snapshots, so no token is needed." />
        )}
      </Card>
    </Flex>
  );
}
