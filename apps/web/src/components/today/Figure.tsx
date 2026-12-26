import type { ReactNode } from "react";

/** A panel's main figure, large enough to read at a glance (SC-002). */
export function Figure({ children }: { children: ReactNode }) {
  return <p className="text-xl font-bold">{children}</p>;
}
