"use client";

import { Card, Empty, Typography } from "antd";

export function ComingSoon({ title }: { title: string }) {
  return (
    <Card>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{title}</Typography.Title>
      <Empty description="Coming soon" data-testid="coming-soon" />
    </Card>
  );
}
