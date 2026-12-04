import Link from "next/link";
import type { ReactNode } from "react";

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{children}</h1>
      {sub && <p className="mt-1 text-sm text-foreground/60">{sub}</p>}
    </div>
  );
}

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-foreground/10 p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-sm text-foreground/60 hover:text-foreground hover:underline">
      {children} →
    </Link>
  );
}

export function Tabs({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <nav className="mb-6 flex gap-1 border-b border-foreground/10 text-sm">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={`-mb-px border-b-2 px-3 py-2 ${t.href === active ? "border-foreground font-semibold" : "border-transparent text-foreground/60 hover:text-foreground"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-foreground/50">{children}</p>;
}

export function Skeleton({ lines = 8 }: { lines?: number }) {
  return (
    <div className="animate-pulse space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-5 rounded bg-foreground/10" />
      ))}
    </div>
  );
}

export const coverageNote = (level: "none" | "partial" | "full", what: string) =>
  level === "partial" ? `${what} are incomplete for this season, so some totals may be low.` : null;
