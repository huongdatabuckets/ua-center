"use client";

import { GoogleOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Flex, Form, Input, Typography } from "antd";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { LogoMark } from "@/components/layout/Logo";
import { safeNext } from "@/lib/auth/next-path";

const NETWORK_ERROR = "Could not reach the server. Try again later.";

/** Errors Google sign-in sends back (`/login?error=`, src/server/auth/google.ts). An unknown code shows nothing. */
const GOOGLE_ERRORS: Readonly<Record<string, string>> = {
  google_cancel: "You cancelled the Google sign-in.",
  google_expired: "The Google sign-in expired. Press the Google button again.",
  google_denied: "This Google account has no access to UA Center. Contact the administrator.",
  google_failed: "Could not sign in with Google. Try again in a few minutes.",
};

interface Credentials {
  readonly email: string;
  readonly password: string;
}

/** null when signed in; otherwise the message to show. */
async function signIn(credentials: Credentials): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
      credentials: "same-origin",
    });
    if (response.ok) return null;
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : NETWORK_ERROR;
  } catch {
    return NETWORK_ERROR;
  }
}

export function LoginCard({ google }: { google: boolean }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(() => GOOGLE_ERRORS[params.get("error") ?? ""] ?? null);
  const [busy, setBusy] = useState(false);

  async function onFinish(credentials: Credentials) {
    setBusy(true);
    setError(null);
    const failure = await signIn(credentials);
    if (failure === null) {
      // A full load of the target page, so every later request carries the new session cookie.
      window.location.assign(next);
      return;
    }
    setError(failure);
    setBusy(false);
  }

  return (
    <Flex align="center" justify="center" style={{ minHeight: "100vh", padding: 16 }}>
      <Card style={{ width: 380 }}>
        <Flex align="center" gap={12} style={{ marginBottom: 24 }}>
          <LogoMark size={40} />
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              UA Center
            </Typography.Title>
            <Typography.Text type="secondary">Sign in to see the reports</Typography.Text>
          </div>
        </Flex>
        {google && (
          <>
            <Button block size="large" icon={<GoogleOutlined />} href={`/api/auth/google/start${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`}>
              Sign in with Google
            </Button>
            <Divider plain>or use a password</Divider>
          </>
        )}
        <Form<Credentials> layout="vertical" requiredMark={false} onFinish={onFinish}>
          <Form.Item label="Email" name="email" rules={[{ required: true, type: "email", message: "Enter your email" }]}>
            <Input size="large" autoComplete="username" autoFocus />
          </Form.Item>
          <Form.Item label="Password" name="password" rules={[{ required: true, message: "Enter your password" }]}>
            <Input.Password size="large" autoComplete="current-password" />
          </Form.Item>
          {error && <Alert type="error" showIcon message={error} role="alert" style={{ marginBottom: 16 }} />}
          <Button type="primary" htmlType="submit" size="large" block loading={busy}>
            Sign in
          </Button>
        </Form>
      </Card>
    </Flex>
  );
}
