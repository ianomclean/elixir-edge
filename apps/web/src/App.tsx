import { useEffect, useState } from "react";
import { Layout } from "./components/Layout";
import { Card, CardContent, CardTitle } from "./components/ui/card";

interface Health {
  version: string;
  db: "ok" | "error";
}

function isHealth(value: unknown): value is Health {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.version === "string" && (v.db === "ok" || v.db === "error");
}

export function App() {
  const [health, setHealth] = useState<Health | "loading" | "unavailable">("loading");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((body: unknown) => {
        setHealth(isHealth(body) ? body : "unavailable");
      })
      .catch(() => {
        setHealth("unavailable");
      });
  }, []);

  return (
    <Layout>
      <Card>
        <CardTitle>System status</CardTitle>
        <CardContent data-testid="health">
          {health === "loading" && "Checking…"}
          {health === "unavailable" && "API unavailable"}
          {typeof health === "object" && `API v${health.version} · database ${health.db}`}
        </CardContent>
      </Card>
    </Layout>
  );
}
