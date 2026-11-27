import { offeredSeats } from "@/lib/booking-lane";

export function remainingSeats(offered: number, taken: number) {
  return Math.max(0, offered - Math.max(0, taken));
}

export function lastSeatConflict(want: number, remaining: number) {
  return want > remaining;
}

export function tripOfferedSeats(weightKg: number) {
  return offeredSeats(weightKg);
}
