import { ReservationModel, ReservationOverlap, TableModel } from '../models/restaurant.models';

/**
 * Evaluates overlap between an existing reservation and a candidate reservation,
 * matching QrOrderingSystem.Shared.Domain.Reservation.Overlap in Table.fs.
 */
export function evaluateReservationPairOverlap(
  existing: ReservationModel,
  candidate: ReservationModel
): ReservationOverlap {
  const existingFrom = Date.parse(existing.dateFrom);
  const candidateFrom = Date.parse(candidate.dateFrom);
  const existingTo = existing.dateTo ? Date.parse(existing.dateTo) : null;
  const candidateTo = candidate.dateTo ? Date.parse(candidate.dateTo) : null;

  if (existingTo === null || candidateTo === null) {
    return existingFrom === candidateFrom ? 'yes' : 'undetermined';
  }

  if (existingTo <= candidateFrom || candidateTo <= existingFrom) {
    return 'no';
  }

  return 'yes';
}

/**
 * Evaluates overlap of a candidate reservation against all existing reservations on a table.
 * 'yes' takes precedence over 'undetermined'.
 */
export function evaluateTableOverlap(
  existingReservations: ReservationModel[],
  candidate: ReservationModel
): ReservationOverlap {
  let hasUndetermined = false;
  for (const existing of existingReservations) {
    const overlap = evaluateReservationPairOverlap(existing, candidate);
    if (overlap === 'yes') {
      return 'yes';
    }
    if (overlap === 'undetermined') {
      hasUndetermined = true;
    }
  }
  return hasUndetermined ? 'undetermined' : 'no';
}

/**
 * Returns true if the reservation start time is strictly in the past.
 */
export function isPastReservation(reservation: ReservationModel, nowMs = Date.now()): boolean {
  return Date.parse(reservation.dateFrom) < nowMs;
}

/**
 * Counts reservations on a table whose start time is at or after nowMs.
 */
export function countFutureReservations(table: TableModel, nowMs = Date.now()): number {
  if (!table.reservations || table.reservations.length === 0) {
    return 0;
  }
  return table.reservations.filter((r) => Date.parse(r.dateFrom) >= nowMs).length;
}

/**
 * Formats an ISO timestamp into local 'YYYY-MM-DD HH:mm' for display.
 */
export function formatDisplayDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = dt.getFullYear();
  const month = pad(dt.getMonth() + 1);
  const day = pad(dt.getDate());
  const hours = pad(dt.getHours());
  const minutes = pad(dt.getMinutes());
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

/**
 * Converts an HTML datetime-local input value ('YYYY-MM-DDTHH:mm') into a UTC ISO string.
 */
export function localDateTimeInputToUtcIso(localValue: string): string {
  return new Date(localValue).toISOString();
}
