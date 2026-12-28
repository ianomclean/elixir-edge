import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Props {
  /** What the button opens, for screen readers. */
  label: string;
  /** What the button shows, if it isn't the round question mark. */
  trigger?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Something longer, behind a tap (specs/006-deck-doctor-v2 FR-003): a real button, so it works by
 * keyboard and screen reader too. What it opens comes right after it, across the whole row of a
 * wrapping flex box.
 */
export function Reveal({ label, trigger, className, children }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
        }}
        className={cn("flex min-h-11 min-w-11 items-center justify-center", className)}
      >
        {trigger ?? (
          <span
            aria-hidden="true"
            className="flex size-6 items-center justify-center rounded-full border border-muted-foreground text-xs font-bold text-muted-foreground"
          >
            ?
          </span>
        )}
        <span className="sr-only">{label}</span>
      </button>
      <div id={id} hidden={!open} className="basis-full text-sm text-muted-foreground">
        {open && children}
      </div>
    </>
  );
}
