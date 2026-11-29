// Branded, motion-safe loading spinners & skeleton screens for public and admin routes.

export function LoadingSpinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3.5 px-4 py-12 text-center" role="status" aria-live="polite">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span className="absolute inset-0 rounded-full border-[3px] border-brand/20" aria-hidden="true" />
        <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-brand motion-reduce:animate-none" aria-hidden="true" />
        <span className="h-3 w-3 rounded-full bg-brand/80" aria-hidden="true" />
      </div>
      <p className="text-sm font-bold tracking-wide text-muted">{label}</p>
    </div>
  );
}

export function AdminSkeleton({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-6" role="status" aria-live="polite" aria-label={label}>
      {/* Header shimmer */}
      <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <div className="space-y-2">
          <div className="h-8 w-48 animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none" />
          <div className="h-4 w-72 max-w-[70vw] animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />
        </div>
        <div className="h-11 w-32 animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none" />
      </div>

      {/* Stat cards shimmer */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="rounded-2xl border border-line bg-surface p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
            <div className="mt-3 h-8 w-16 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      {/* Content cards shimmer */}
      <div className="space-y-3">
        {[0, 1, 2].map((n) => (
          <div key={n} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="h-5 w-44 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
                <div className="h-3.5 w-64 max-w-[65vw] animate-pulse rounded bg-surface-2/70 motion-reduce:animate-none" />
              </div>
              <div className="h-9 w-20 animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function PageSkeleton({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8" role="status" aria-live="polite" aria-label={label}>
      <div className="space-y-2">
        <div className="h-9 w-56 animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none" />
        <div className="h-4 w-80 max-w-[80vw] animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="rounded-2xl border border-line bg-surface p-4">
            <div className="h-5 w-36 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
            <div className="mt-3 h-4 w-full animate-pulse rounded bg-surface-2/70 motion-reduce:animate-none" />
            <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-surface-2/50 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
