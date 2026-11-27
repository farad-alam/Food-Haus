"use client";

// Shared building blocks for the Food Haus admin panel.

export const field =
  "min-h-[46px] rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-base text-text placeholder:text-muted/60 focus:border-brand focus:outline-none";

export const card = "rounded-2xl border border-line bg-surface p-4 sm:p-5";

export type Out = { ok: boolean; status: number; data: { ok?: boolean; message?: string; [k: string]: unknown } };

export async function api(method: string, url: string, body?: unknown): Promise<Out> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { message: "No connection. That change was not saved." } };
  }
}

export const failMessage = (o: Out) =>
  o.status === 401 ? "You have been signed out. Sign in again." : (o.data.message as string) || "That did not work. Please try again.";

export function Msg({ text, good }: { text: string; good?: boolean }) {
  if (!text) return null;
  return (
    <p
      role={good ? "status" : "alert"}
      className={`mt-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
        good ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-red-500/40 bg-red-500/10 text-red-300"
      }`}
    >
      {text}
    </p>
  );
}

export function Section({ id, title, hint, action, children }: { id: string; title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-2xl tracking-wide text-text sm:text-3xl">
            {title}
          </h2>
          {hint && <p className="mt-1 text-sm leading-relaxed text-muted">{hint}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl leading-none tracking-wide text-text sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** Notify the admin shell when live counts or shop status change from any child screen. */
export function emitAdminEvent(type: "fh:orders-badge" | "fh:allergens-updated" | "fh:shop-status", detail: Record<string, unknown>) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
