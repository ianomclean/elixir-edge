/** Said in place of a screen's figures when they can't be loaded, for example offline. */
export function LoadFailed({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-border p-4 text-sm">
      <p>Can't load your figures. Check your connection.</p>
      <button
        type="button"
        onClick={retry}
        className="mt-3 min-h-11 rounded-md border border-current px-4 font-semibold"
      >
        Try again
      </button>
    </div>
  );
}
