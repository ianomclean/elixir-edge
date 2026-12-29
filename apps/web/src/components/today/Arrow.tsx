import { cn } from "@/lib/utils";

/** Up in green or down in orange, with the word as its text alternative (FR-026, FR-037). */
export function Arrow({ direction }: { direction: "up" | "down" }) {
  return (
    <span
      role="img"
      aria-label={direction}
      className={cn("font-bold", direction === "up" ? "text-good" : "text-loss-text")}
    >
      {direction === "up" ? "▲" : "▼"}
    </span>
  );
}
