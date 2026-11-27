"use client";

import { Suspense } from "react";
import { NewTripForm } from "@/components/new-trip-form";

export default function NewTripPage() {
  return (
    <Suspense fallback={null}>
      <NewTripForm />
    </Suspense>
  );
}
