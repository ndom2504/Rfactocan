/** Keep in sync with DELAY_THRESHOLD_MIN in trip-tracking-geo (no import: mobile copy). */
const DELAY_THRESHOLD_MIN = 12;

export type TrustTone = "ok" | "wait" | "warn" | "done";

export type TrustAnswer = {
  id: "driverWhere" | "enRoute" | "schedule" | "delivery" | "problem";
  tone: TrustTone;
  questionFr: string;
  questionEn: string;
  answerFr: string;
  answerEn: string;
};

export type TrackingTrust = {
  answers: [
    TrustAnswer,
    TrustAnswer,
    TrustAnswer,
    TrustAnswer,
    TrustAnswer,
  ];
};

export type TrackingTrustInput = {
  kind: "course" | "colis";
  status: string;
  bookingStatus?: string | null;
  driverName: string;
  lastLat: number | null;
  lastLng: number | null;
  lastFixAt: string | null;
  lastFixStale: boolean;
  remainingKm: number | null;
  remainingMin: number | null;
  etaAt: string | null;
  delayMin: number;
  plannedDepartAt: string;
  plannedArriveAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  atPickup?: boolean;
  boarded?: boolean;
  now?: Date;
};

function clock(iso: string | null | undefined, locale: "fr" | "en") {
  if (!iso) return locale === "en" ? "not set" : "non indiqué";
  return new Intl.DateTimeFormat(locale === "en" ? "en-CA" : "fr-CA", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function pair(
  id: TrustAnswer["id"],
  tone: TrustTone,
  questionFr: string,
  questionEn: string,
  answerFr: string,
  answerEn: string
): TrustAnswer {
  return { id, tone, questionFr, questionEn, answerFr, answerEn };
}

export function pickTrustLocale(locale: string | undefined): "fr" | "en" {
  return locale?.toLowerCase().startsWith("en") ? "en" : "fr";
}

export function trustCopy(answer: TrustAnswer, locale: string | undefined) {
  const lang = pickTrustLocale(locale);
  return {
    question: lang === "en" ? answer.questionEn : answer.questionFr,
    answer: lang === "en" ? answer.answerEn : answer.answerFr,
  };
}

function driverWhere(input: TrackingTrustInput): TrustAnswer {
  const qFr = "Où se trouve mon conducteur ?";
  const qEn = "Where is my driver?";
  const name = input.driverName || (input.kind === "colis" ? "Le transporteur" : "Le conducteur");
  if (input.endedAt || input.status === "COMPLETED" || input.status === "ARRIVED") {
    return pair(
      "driverWhere",
      "done",
      qFr,
      qEn,
      `${name} a terminé le suivi GPS. La dernière position n’est plus en direct.`,
      `${name} has ended live GPS. The last point is no longer a live position.`
    );
  }
  if (input.lastLat != null && input.lastLng != null && !input.lastFixStale) {
    return pair(
      "driverWhere",
      "ok",
      qFr,
      qEn,
      `Position GPS à jour (${clock(input.lastFixAt, "fr")}). Le point sur la carte est ${name}.`,
      `Live GPS as of ${clock(input.lastFixAt, "en")}. The map pin is ${name}.`
    );
  }
  if (input.lastLat != null && input.lastLng != null && input.lastFixStale) {
    return pair(
      "driverWhere",
      "warn",
      qFr,
      qEn,
      `Dernière position connue à ${clock(input.lastFixAt, "fr")} — le signal n’est plus à jour. Ce n’est pas une position actuelle.`,
      `Last known position at ${clock(input.lastFixAt, "en")} — the signal is stale. This is not a live location.`
    );
  }
  if (input.startedAt) {
    return pair(
      "driverWhere",
      "wait",
      qFr,
      qEn,
      `Le trajet est démarré. La position de ${name} n’est pas encore reçue.`,
      `The trip has started. ${name}’s GPS point has not arrived yet.`
    );
  }
  return pair(
    "driverWhere",
    "wait",
    qFr,
    qEn,
    `Pas encore de GPS en direct. Départ annoncé ${clock(input.plannedDepartAt, "fr")}. Le suivi s’affiche dès que ${name} démarre le trajet.`,
    `No live GPS yet. Planned departure ${clock(input.plannedDepartAt, "en")}. Tracking appears when ${name} starts the trip.`
  );
}

function enRoute(input: TrackingTrustInput): TrustAnswer {
  const colis = input.kind === "colis";
  const qFr = colis
    ? "Mon colis est-il réellement en route ?"
    : "Mon trajet est-il réellement en cours ?";
  const qEn = colis
    ? "Is my parcel actually on the way?"
    : "Is my ride actually underway?";
  const booking = input.bookingStatus ?? "";

  if (booking === "DELIVERED" || input.status === "COMPLETED") {
    return pair(
      "enRoute",
      "done",
      qFr,
      qEn,
      colis
        ? "Livraison confirmée. Le colis n’est plus en transit."
        : "Trajet terminé. Vous n’êtes plus en cours de route.",
      colis
        ? "Delivery confirmed. The parcel is no longer in transit."
        : "Trip completed. You are no longer en route."
    );
  }
  if (booking === "PROPOSED" || booking === "AWAITING_PAYMENT") {
    return pair(
      "enRoute",
      "wait",
      qFr,
      qEn,
      "Pas encore. Le suivi GPS s’active seulement après une réservation confirmée (et payée le cas échéant).",
      "Not yet. Live tracking starts only after a confirmed (and paid, if required) booking."
    );
  }
  if (colis) {
    if (booking === "ACCEPTED") {
      return pair(
        "enRoute",
        "wait",
        qFr,
        qEn,
        "Réservation confirmée, mais le colis n’a pas encore été remis (QR / code). Il n’est pas encore en route.",
        "Booking confirmed, but the parcel has not been handed over (QR / code) yet. It is not on the way."
      );
    }
    if (booking === "HANDED_OVER") {
      return pair(
        "enRoute",
        input.startedAt && !input.lastFixStale ? "ok" : "wait",
        qFr,
        qEn,
        input.startedAt
          ? "Oui — le colis a été remis et le transporteur a démarré le suivi GPS."
          : "Le colis a été remis. En attente du démarrage GPS du transporteur.",
        input.startedAt
          ? "Yes — the parcel was handed over and the carrier started GPS tracking."
          : "The parcel was handed over. Waiting for the carrier to start GPS tracking."
      );
    }
    if (booking === "IN_TRANSIT") {
      return pair(
        "enRoute",
        input.lastFixStale ? "warn" : "ok",
        qFr,
        qEn,
        "Oui — le colis est en transit. Le suivi GPS est la preuve en cours de route.",
        "Yes — the parcel is in transit. Live GPS is the proof it is on the way."
      );
    }
  } else {
    if (input.boarded) {
      return pair(
        "enRoute",
        "ok",
        qFr,
        qEn,
        "Oui — le conducteur a confirmé que le passager est à bord.",
        "Yes — the driver confirmed the passenger is on board."
      );
    }
    if (input.atPickup) {
      return pair(
        "enRoute",
        "wait",
        qFr,
        qEn,
        "Le conducteur est au point de prise en charge. L’embarquement n’est pas encore confirmé.",
        "The driver is at pickup. Boarding is not confirmed yet."
      );
    }
  }

  if (
    input.status === "EN_ROUTE" ||
    input.status === "DELAYED" ||
    input.status === "ARRIVING" ||
    input.status === "STALE"
  ) {
    return pair(
      "enRoute",
      input.status === "STALE" ? "warn" : "ok",
      qFr,
      qEn,
      input.status === "STALE"
        ? "Le trajet a démarré, mais le signal GPS n’est plus à jour. On ne peut pas affirmer la position actuelle."
        : "Oui — le suivi GPS est actif sur ce trajet.",
      input.status === "STALE"
        ? "The trip started, but GPS is stale. Current position cannot be confirmed."
        : "Yes — live GPS is active on this trip."
    );
  }

  return pair(
    "enRoute",
    "wait",
    qFr,
    qEn,
    "Pas encore en route. Le départ GPS n’a pas été lancé.",
    "Not underway yet. GPS departure has not started."
  );
}

function schedule(input: TrackingTrustInput): TrustAnswer {
  const qFr = "Est-ce que le trajet respecte les horaires annoncés ?";
  const qEn = "Is the trip keeping to the announced schedule?";
  const now = input.now ?? new Date();
  const lateDepart = Math.max(
    0,
    Math.round((now.getTime() - new Date(input.plannedDepartAt).getTime()) / 60_000)
  );

  if (input.endedAt || input.status === "COMPLETED" || input.status === "ARRIVED") {
    return pair(
      "schedule",
      "done",
      qFr,
      qEn,
      "Trajet terminé. L’horaire en direct ne s’applique plus.",
      "Trip finished. The live schedule no longer applies."
    );
  }
  if (input.status === "STALE") {
    return pair(
      "schedule",
      "warn",
      qFr,
      qEn,
      "Horaire incertain : le GPS n’est plus à jour. L’ETA sera recalculé au prochain signal.",
      "Schedule uncertain: GPS is stale. ETA will refresh on the next signal."
    );
  }
  if (input.delayMin >= DELAY_THRESHOLD_MIN) {
    return pair(
      "schedule",
      "warn",
      qFr,
      qEn,
      `Retard d’environ ${input.delayMin} min par rapport à l’arrivée annoncée.`,
      `About ${input.delayMin} min behind the announced arrival.`
    );
  }
  if (!input.startedAt && lateDepart >= DELAY_THRESHOLD_MIN) {
    return pair(
      "schedule",
      "warn",
      qFr,
      qEn,
      `Départ en retard d’environ ${lateDepart} min (prévu ${clock(input.plannedDepartAt, "fr")}). L’arrivée sera actualisée au démarrage GPS.`,
      `Departure is about ${lateDepart} min late (planned ${clock(input.plannedDepartAt, "en")}). Arrival updates when GPS starts.`
    );
  }
  if (
    input.status === "EN_ROUTE" ||
    input.status === "ARRIVING" ||
    (input.startedAt && input.delayMin < DELAY_THRESHOLD_MIN)
  ) {
    return pair(
      "schedule",
      "ok",
      qFr,
      qEn,
      "Dans les temps par rapport à l’horaire / ETA actuel.",
      "On time relative to the current schedule / ETA."
    );
  }
  return pair(
    "schedule",
    "wait",
    qFr,
    qEn,
    `Départ annoncé ${clock(input.plannedDepartAt, "fr")}${
      input.plannedArriveAt
        ? ` · arrivée annoncée ${clock(input.plannedArriveAt, "fr")}`
        : ""
    }. Pas de retard détecté pour l’instant.`,
    `Planned departure ${clock(input.plannedDepartAt, "en")}${
      input.plannedArriveAt
        ? ` · planned arrival ${clock(input.plannedArriveAt, "en")}`
        : ""
    }. No delay detected yet.`
  );
}

function delivery(input: TrackingTrustInput): TrustAnswer {
  const colis = input.kind === "colis";
  const qFr = colis ? "Quand vais-je être livré ?" : "Quand vais-je arriver ?";
  const qEn = colis ? "When will I be delivered?" : "When will I arrive?";

  if (input.bookingStatus === "DELIVERED" || input.status === "COMPLETED") {
    return pair(
      "delivery",
      "done",
      qFr,
      qEn,
      colis ? "Livraison effectuée." : "Vous êtes arrivé à destination.",
      colis ? "Delivery completed." : "You have arrived."
    );
  }
  if (input.status === "ARRIVED") {
    return pair(
      "delivery",
      "ok",
      qFr,
      qEn,
      "Arrivée au point de destination. Finalisez la remise si besoin.",
      "Arrived at the destination. Complete handover if needed."
    );
  }
  if (input.etaAt) {
    const bitsFr = [`Arrivée estimée ${clock(input.etaAt, "fr")}`];
    const bitsEn = [`Estimated arrival ${clock(input.etaAt, "en")}`];
    if (input.remainingMin != null) {
      bitsFr.push(`environ ${input.remainingMin} min`);
      bitsEn.push(`about ${input.remainingMin} min`);
    }
    if (input.remainingKm != null) {
      bitsFr.push(`${input.remainingKm} km restants`);
      bitsEn.push(`${input.remainingKm} km left`);
    }
    return pair(
      "delivery",
      input.lastFixStale ? "warn" : "ok",
      qFr,
      qEn,
      `${bitsFr.join(" · ")}.`,
      `${bitsEn.join(" · ")}.`
    );
  }
  if (input.plannedArriveAt) {
    return pair(
      "delivery",
      "wait",
      qFr,
      qEn,
      `Arrivée annoncée ${clock(input.plannedArriveAt, "fr")}. L’heure GPS s’affichera dès que le conducteur partage sa position.`,
      `Announced arrival ${clock(input.plannedArriveAt, "en")}. The GPS time appears once the driver shares location.`
    );
  }
  return pair(
    "delivery",
    "wait",
    qFr,
    qEn,
    "L’heure d’arrivée s’affichera dès que le suivi GPS sera actif.",
    "Arrival time will show once GPS tracking is active."
  );
}

function problem(input: TrackingTrustInput): TrustAnswer {
  const qFr = "Que se passe-t-il si un problème survient ?";
  const qEn = "What happens if something goes wrong?";
  const early =
    input.bookingStatus === "PROPOSED" ||
    input.bookingStatus === "AWAITING_PAYMENT";
  if (early) {
    return pair(
      "problem",
      "wait",
      qFr,
      qEn,
      "Après confirmation, le chat de la réservation et l’alerte Rfacto (SOS) restent disponibles. Rfacto n’appelle pas le 911 à votre place.",
      "After confirmation, booking chat and Rfacto SOS stay available. Rfacto does not call 911 for you."
    );
  }
  return pair(
    "problem",
    "ok",
    qFr,
    qEn,
    "Utilisez le chat de la réservation, ou l’alerte Rfacto (SOS) : l’équipe est notifiée avec le contexte du trajet. En urgence réelle, composez le 911 vous-même — Rfacto n’appelle pas les secours automatiquement.",
    "Use booking chat, or Rfacto SOS: the team is notified with trip context. In a real emergency, dial 911 yourself — Rfacto never places that call automatically."
  );
}

export function buildTrackingTrust(input: TrackingTrustInput): TrackingTrust {
  return {
    answers: [
      driverWhere(input),
      enRoute(input),
      schedule(input),
      delivery(input),
      problem(input),
    ],
  };
}
