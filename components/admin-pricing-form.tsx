"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_PRICING, type PricingConfig } from "@/lib/pricing-config";

export function AdminPricingForm() {
  const [config, setConfig] = useState<PricingConfig>(DEFAULT_PRICING);
  const [info, setInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetch("/api/admin/pricing")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { config?: PricingConfig } | null) => {
        if (data?.config) setConfig(data.config);
      })
      .catch(() => {});
  }, []);

  async function save() {
    setSaving(true);
    setInfo(null);
    try {
      const res = await fetch("/api/admin/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erreur");
      setConfig(json.config);
      setInfo("Grilles tarifaires enregistrées.");
    } catch (e) {
      setInfo(e instanceof Error ? e.message : "Erreur");
    } finally {
      setSaving(false);
    }
  }

  const band = config.course.bands;
  function setBand(index: number, perKm: number) {
    const next = [...config.course.bands];
    next[index] = { ...next[index]!, perKm };
    setConfig({ ...config, course: { ...config.course, bands: next } });
  }
  function setCat(
    id: "small" | "medium" | "large",
    patch: { baseCad?: number; perKmCad?: number; maxKg?: number }
  ) {
    setConfig({
      ...config,
      parcel: {
        ...config.parcel,
        categories: config.parcel.categories.map((c) =>
          c.id === id ? { ...c, ...patch } : c
        ),
      },
    });
  }

  return (
    <Card>
      <CardTitle>Tarifs Course et Colis</CardTitle>
      <CardDescription>
        Montants en CAD. Les devises du compte sont converties à l’affichage.
        Les réservations déjà confirmées ne sont pas recalculées.
      </CardDescription>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-semibold">Rfacto Course ($ / km / siège)</p>
          <Label>0–100 km</Label>
          <Input
            type="number"
            step="0.01"
            value={band[0]?.perKm ?? 0.13}
            onChange={(e) => setBand(0, Number(e.target.value))}
          />
          <Label>101–250 km</Label>
          <Input
            type="number"
            step="0.01"
            value={band[1]?.perKm ?? 0.11}
            onChange={(e) => setBand(1, Number(e.target.value))}
          />
          <Label>Au-delà de 250 km</Label>
          <Input
            type="number"
            step="0.01"
            value={band[2]?.perKm ?? 0.09}
            onChange={(e) => setBand(2, Number(e.target.value))}
          />
          <Label>Commission Rfacto (0–1)</Label>
          <Input
            type="number"
            step="0.01"
            value={config.course.rfactoShare}
            onChange={(e) =>
              setConfig({
                ...config,
                course: {
                  ...config.course,
                  rfactoShare: Number(e.target.value),
                  partnerShare: 1 - Number(e.target.value),
                },
              })
            }
          />
          <Label>Frais de réservation / siège (0 = aucun)</Label>
          <Input
            type="number"
            step="0.01"
            value={config.course.bookingFeeCad}
            onChange={(e) =>
              setConfig({
                ...config,
                course: {
                  ...config.course,
                  bookingFeeCad: Number(e.target.value),
                },
              })
            }
          />
          <Label>Plafond net chauffeur / place (CAD, optionnel)</Label>
          <Input
            type="number"
            step="0.01"
            placeholder="Vide = désactivé — à valider juridiquement"
            value={config.course.maxDriverEarnsCadPerSeat ?? ""}
            onChange={(e) =>
              setConfig({
                ...config,
                course: {
                  ...config.course,
                  maxDriverEarnsCadPerSeat:
                    e.target.value.trim() === ""
                      ? null
                      : Number(e.target.value),
                },
              })
            }
          />
          <p className="text-xs text-[var(--muted)]">
            Contrôle covoiturage Québec : laisser vide tant qu’un plafond n’a pas
            été validé. Ne pas inventer un montant légal.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Rfacto Colis (base + $ / km)</p>
          {config.parcel.categories.map((c) => (
            <div key={c.id} className="grid grid-cols-3 gap-2">
              <div>
                <Label>{c.label} max kg</Label>
                <Input
                  type="number"
                  value={c.maxKg}
                  onChange={(e) =>
                    setCat(c.id, { maxKg: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <Label>Base $</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={c.baseCad}
                  onChange={(e) =>
                    setCat(c.id, { baseCad: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <Label>$ / km</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={c.perKmCad}
                  onChange={(e) =>
                    setCat(c.id, { perKmCad: Number(e.target.value) })
                  }
                />
              </div>
            </div>
          ))}
          <Label>Commission Rfacto colis (0–1)</Label>
          <Input
            type="number"
            step="0.01"
            value={config.parcel.rfactoShare}
            onChange={(e) =>
              setConfig({
                ...config,
                parcel: {
                  ...config.parcel,
                  rfactoShare: Number(e.target.value),
                  partnerShare: 1 - Number(e.target.value),
                },
              })
            }
          />
        </div>
      </div>
      <Button className="mt-4" type="button" disabled={saving} onClick={() => void save()}>
        {saving ? "Enregistrement…" : "Enregistrer les tarifs"}
      </Button>
      {info ? <p className="mt-2 text-xs text-[var(--foreground)]">{info}</p> : null}
    </Card>
  );
}
