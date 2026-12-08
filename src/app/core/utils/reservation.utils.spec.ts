import {
  countFutureReservations,
  evaluateReservationPairOverlap,
  evaluateTableOverlap,
  isPastReservation,
} from './reservation.utils';
import { ReservationModel, TableModel } from '../models/restaurant.models';

describe('reservation.utils', () => {
  describe('evaluateReservationPairOverlap', () => {
    it('returns no when both are bounded and non-overlapping (including exact boundary)', () => {
      const a: ReservationModel = {
        name: 'Alice',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: '2026-12-10T20:00:00Z',
      };
      const bAfter: ReservationModel = {
        name: 'Bob',
        dateFrom: '2026-12-10T20:00:00Z',
        dateTo: '2026-12-10T22:00:00Z',
      };
      const bBefore: ReservationModel = {
        name: 'Carol',
        dateFrom: '2026-12-10T16:00:00Z',
        dateTo: '2026-12-10T18:00:00Z',
      };

      expect(evaluateReservationPairOverlap(a, bAfter)).toBe('no');
      expect(evaluateReservationPairOverlap(a, bBefore)).toBe('no');
    });

    it('returns yes when both are bounded and overlap', () => {
      const a: ReservationModel = {
        name: 'Alice',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: '2026-12-10T20:00:00Z',
      };
      const b: ReservationModel = {
        name: 'Bob',
        dateFrom: '2026-12-10T19:00:00Z',
        dateTo: '2026-12-10T21:00:00Z',
      };

      expect(evaluateReservationPairOverlap(a, b)).toBe('yes');
    });

    it('returns yes when one or both are unbounded and dateFrom is equal', () => {
      const unboundedA: ReservationModel = {
        name: 'Alice',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: null,
      };
      const unboundedB: ReservationModel = {
        name: 'Bob',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: null,
      };
      const boundedB: ReservationModel = {
        name: 'Carol',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: '2026-12-10T20:00:00Z',
      };

      expect(evaluateReservationPairOverlap(unboundedA, unboundedB)).toBe('yes');
      expect(evaluateReservationPairOverlap(unboundedA, boundedB)).toBe('yes');
      expect(evaluateReservationPairOverlap(boundedB, unboundedA)).toBe('yes');
    });

    it('returns undetermined when one or both are unbounded and dateFrom differs', () => {
      const unboundedA: ReservationModel = {
        name: 'Alice',
        dateFrom: '2026-12-10T18:00:00Z',
        dateTo: null,
      };
      const unboundedB: ReservationModel = {
        name: 'Bob',
        dateFrom: '2026-12-10T19:00:00Z',
        dateTo: null,
      };
      const boundedB: ReservationModel = {
        name: 'Carol',
        dateFrom: '2026-12-10T20:00:00Z',
        dateTo: '2026-12-10T22:00:00Z',
      };

      expect(evaluateReservationPairOverlap(unboundedA, unboundedB)).toBe('undetermined');
      expect(evaluateReservationPairOverlap(unboundedA, boundedB)).toBe('undetermined');
      expect(evaluateReservationPairOverlap(boundedB, unboundedA)).toBe('undetermined');
    });
  });

  describe('evaluateTableOverlap', () => {
    it('gives yes precedence over undetermined', () => {
      const existing: ReservationModel[] = [
        { name: 'Unbounded', dateFrom: '2026-12-10T17:00:00Z', dateTo: null },
        { name: 'Bounded', dateFrom: '2026-12-10T19:00:00Z', dateTo: '2026-12-10T21:00:00Z' },
      ];
      const candidate: ReservationModel = {
        name: 'Candidate',
        dateFrom: '2026-12-10T20:00:00Z',
        dateTo: '2026-12-10T22:00:00Z',
      };

      expect(evaluateTableOverlap(existing, candidate)).toBe('yes');
    });

    it('returns undetermined when any is undetermined and none is yes', () => {
      const existing: ReservationModel[] = [
        { name: 'Unbounded', dateFrom: '2026-12-10T17:00:00Z', dateTo: null },
      ];
      const candidate: ReservationModel = {
        name: 'Candidate',
        dateFrom: '2026-12-10T20:00:00Z',
        dateTo: '2026-12-10T22:00:00Z',
      };

      expect(evaluateTableOverlap(existing, candidate)).toBe('undetermined');
    });
  });

  describe('isPastReservation and countFutureReservations', () => {
    const nowMs = Date.parse('2026-12-10T18:00:00Z');

    it('identifies past vs upcoming reservations', () => {
      expect(
        isPastReservation({ name: 'Past', dateFrom: '2026-12-10T17:59:59Z', dateTo: null }, nowMs)
      ).toBe(true);
      expect(
        isPastReservation({ name: 'Now', dateFrom: '2026-12-10T18:00:00Z', dateTo: null }, nowMs)
      ).toBe(false);
    });

    it('counts only future/current reservations on a table', () => {
      const table: TableModel = {
        tableNumber: 1,
        tableId: 't-1',
        maxSessions: 4,
        skipSeatFee: false,
        hasActiveOrders: false,
        sessions: [],
        reservations: [
          { name: 'Past', dateFrom: '2026-12-10T12:00:00Z', dateTo: null },
          { name: 'Future 1', dateFrom: '2026-12-10T19:00:00Z', dateTo: null },
          { name: 'Future 2', dateFrom: '2026-12-11T20:00:00Z', dateTo: null },
        ],
      };

      expect(countFutureReservations(table, nowMs)).toBe(2);
    });
  });
});
