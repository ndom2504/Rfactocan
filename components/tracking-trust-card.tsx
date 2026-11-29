"use client";

import {
  trustCopy,
  type TrackingTrust,
  type TrustTone,
} from "@/lib/trip-tracking-trust";
import { cn } from "@/lib/utils";

const TONE: Record<TrustTone, string> = {
  ok: "border-[var(--border)]",
  wait: "border-[var(--border)]",
  warn: "border-amber-300 bg-amber-50/70",
  done: "border-[var(--border)] opacity-90",
};

export function TrackingTrustCard({
  trust,
  locale,
}: {
  trust: TrackingTrust;
  locale: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">
          {locale.toLowerCase().startsWith("en")
            ? "Clear answers, in real time"
            : "Réponses claires, en temps réel"}
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {locale.toLowerCase().startsWith("en")
            ? "Position, progress, schedule, arrival, and what to do if something goes wrong."
            : "Position, progression, horaires, arrivée, et quoi faire si un problème survient."}
        </p>
      </div>
      <ol className="space-y-2">
        {trust.answers.map((item) => {
          const copy = trustCopy(item, locale);
          return (
            <li
              key={item.id}
              className={cn(
                "rounded-xl border px-4 py-3",
                TONE[item.tone]
              )}
            >
              <p className="text-sm font-semibold">{copy.question}</p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--foreground)]">
                {copy.answer}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
