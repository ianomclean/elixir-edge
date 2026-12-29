import type { ReactNode } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import type { ApiState } from "@/lib/use-api";

/** A screen's data once loaded, or why there is none. The footer and tab bar are outside this. */
export function Loading<T>({
  state,
  retry,
  children,
}: {
  state: ApiState<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "failed") return <LoadFailed retry={retry} />;
  if (state.status === "loading") return <p className="text-sm">Loading…</p>;
  return <>{children(state.data)}</>;
}
