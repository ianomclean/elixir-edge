// Required on every page by ADR-0003 and the constitution. Do not edit or remove the wording.
export const FAN_CONTENT_NOTICE =
  "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy.";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border px-4 py-6 text-xs text-muted-foreground">
      <p className="mx-auto max-w-2xl" data-testid="fan-content-notice">
        {FAN_CONTENT_NOTICE}
      </p>
      <p className="mx-auto mt-2 max-w-2xl" data-testid="app-version">
        v0.1
      </p>
    </footer>
  );
}
