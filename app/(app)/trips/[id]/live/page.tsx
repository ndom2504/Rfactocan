import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { LiveTripTracker } from "@/components/live-trip-tracker";

type Props = { params: Promise<{ id: string }> };

export default async function TripLivePage({ params }: Props) {
  const me = await getSessionUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!id) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold">
        Suivi en direct
      </h1>
      <p className="text-sm text-[var(--muted)]">
        Où est le conducteur, si le trajet est vraiment en cours, si l’horaire
        tient, quand vous arrivez, et quoi faire en cas de problème — réservé
        aux personnes liées à ce trajet.
      </p>
      <LiveTripTracker tripId={id} />
    </div>
  );
}
