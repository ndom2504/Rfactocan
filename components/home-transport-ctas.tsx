"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/locale-provider";

export function HomeTransportCtas() {
  const { t } = useI18n();
  const [open, setOpen] = useState<null | "colis" | "course">(null);

  return (
    <div
      className="mx-auto flex w-full max-w-md flex-col items-stretch gap-3"
      data-tour="publish-ctas"
    >
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full border-[var(--accent)] bg-transparent text-base text-[var(--foreground)] shadow-none hover:bg-[var(--accent-soft)] hover:text-[var(--foreground)]"
        onClick={() => setOpen(open === "colis" ? null : "colis")}
      >
        {t("home_cta_colis")}
      </Button>
      {open === "colis" ? (
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-sm text-[var(--muted)]">{t("home_colis_hint")}</p>
          <Link href="/trips/new?lyft=colis" className="w-full">
            <Button className="h-11 w-full">{t("home_colis_carry")}</Button>
          </Link>
          <Link href="/requests/new?need=PARCEL&intent=envoyer" className="w-full">
            <Button variant="outline" className="h-11 w-full">
              {t("home_colis_send")}
            </Button>
          </Link>
          <Link href="/requests/new?need=PARCEL&intent=recevoir" className="w-full">
            <Button variant="outline" className="h-11 w-full">
              {t("home_colis_receive")}
            </Button>
          </Link>
        </div>
      ) : null}

      <Button
        type="button"
        variant="outline"
        className="h-12 w-full border-[var(--accent)] bg-transparent text-base text-[var(--foreground)] shadow-none hover:bg-[var(--accent-soft)] hover:text-[var(--foreground)]"
        onClick={() => setOpen(open === "course" ? null : "course")}
      >
        {t("home_cta_course")}
      </Button>
      {open === "course" ? (
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-sm text-[var(--muted)]">{t("home_course_hint")}</p>
          <Link href="/trips/new?lyft=course" className="w-full">
            <Button className="h-11 w-full">{t("home_course_driver")}</Button>
          </Link>
          <Link href="/requests/new?need=PARCEL&intent=course" className="w-full">
            <Button variant="outline" className="h-11 w-full">
              {t("home_course_passenger")}
            </Button>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
