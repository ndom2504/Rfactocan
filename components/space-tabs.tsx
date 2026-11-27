import Link from "next/link";
import { t, type DictKey, type Locale } from "@/lib/i18n";
import { SPACE_TABS, type SpaceTab } from "@/lib/booking-space";
import { Badge } from "@/components/ui/badge";

const TAB_KEYS: Record<SpaceTab, DictKey> = {
  active: "space_tab_active",
  pending: "space_tab_pending",
  confirmed: "space_tab_confirmed",
  cancelled: "space_tab_cancelled",
  revenue: "space_tab_revenue",
};

export function SpaceTabs({
  locale,
  hrefFor,
  current,
  counts,
}: {
  locale: Locale;
  hrefFor: (tab: SpaceTab) => string;
  current: SpaceTab;
  counts?: Partial<Record<SpaceTab, number>>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {SPACE_TABS.map((tab) => {
        const active = current === tab;
        const n = counts?.[tab];
        return (
          <Link key={tab} href={hrefFor(tab)}>
            <Badge
              className={
                active
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--surface-2)] text-[var(--foreground)]"
              }
            >
              {t(locale, TAB_KEYS[tab])}
              {typeof n === "number" && n > 0 ? ` · ${n}` : ""}
            </Badge>
          </Link>
        );
      })}
    </div>
  );
}
