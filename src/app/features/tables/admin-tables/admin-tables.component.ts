import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LocPipe } from '../../../core/pipes/loc.pipe';
import { LocalizationService } from '../../../core/services/localization.service';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RestaurantService } from '../../../core/services/restaurant.service';
import {
  ReservationModel,
  ReservationOverlap,
  RestaurantItem,
  TableModel,
} from '../../../core/models/restaurant.models';
import {
  countFutureReservations,
  evaluateReservationPairOverlap,
  evaluateTableOverlap,
  formatDisplayDateTime,
  isPastReservation,
  localDateTimeInputToUtcIso,
} from '../../../core/utils/reservation.utils';
import { MainLayoutComponent } from '../../../shared/components/main-layout/main-layout.component';

@Component({
  selector: 'app-admin-tables',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, MainLayoutComponent, LocPipe],
  templateUrl: './admin-tables.component.html',
  styleUrls: ['./admin-tables.component.css'],
})
export class AdminTablesComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly restaurantService = inject(RestaurantService);
  private readonly loc = inject(LocalizationService);

  restaurantId = signal<string>('');
  restaurant = signal<RestaurantItem | null>(null);
  loading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);

  // Form signals
  newTableInfo = '';
  newTableMaxSessions = 4;
  createErrorMessage = signal<string | null>(null);
  createSuccessMessage = signal<string | null>(null);
  deleteErrorMessage = signal<string | null>(null);
  isSubmitting = signal<boolean>(false);

  // Table update status tracking
  updatingTableSelfOrdering = signal<Set<number>>(new Set());

  // Modal QR signals
  showModal = signal<boolean>(false);
  modalTitle = signal<string>('');
  modalQrUrl = signal<string>('');
  targetFilename = signal<string>('');

  // Regeneration Confirmation
  tableNumberToRegenerate = signal<number | null>(null);

  // Reservation Modal State
  reservationModalTableNumber = signal<number | null>(null);
  newReservationName = signal<string>('');
  newReservationDateFrom = signal<string>('');
  newReservationDateTo = signal<string>('');
  reservationErrorMessage = signal<string | null>(null);
  reservationSuccessMessage = signal<string | null>(null);
  isSubmittingReservation = signal<boolean>(false);

  modalTable = computed<TableModel | null>(() => {
    const num = this.reservationModalTableNumber();
    const rest = this.restaurant();
    if (num === null || !rest?.parsedTables) return null;
    return rest.parsedTables.find((t) => t.tableNumber === num) ?? null;
  });

  existingModalReservations = computed<ReservationModel[]>(() => {
    const table = this.modalTable();
    if (!table?.reservations) return [];
    return table.reservations
      .slice()
      .sort((a, b) => Date.parse(a.dateFrom) - Date.parse(b.dateFrom));
  });

  isReservationNameEmpty = computed<boolean>(() => !this.newReservationName().trim());

  hasReservationDateFrom = computed<boolean>(() => Boolean(this.newReservationDateFrom()));

  isReservationDateRangeInvalid = computed<boolean>(() => {
    const from = this.newReservationDateFrom();
    const to = this.newReservationDateTo();
    if (!from || !to) return false;
    return Date.parse(to) <= Date.parse(from);
  });

  candidateReservation = computed<ReservationModel | null>(() => {
    const from = this.newReservationDateFrom();
    if (!from) return null;
    const to = this.newReservationDateTo();
    return {
      name: this.newReservationName().trim(),
      dateFrom: localDateTimeInputToUtcIso(from),
      dateTo: to ? localDateTimeInputToUtcIso(to) : null,
    };
  });

  modalOverlapState = computed<ReservationOverlap>(() => {
    const table = this.modalTable();
    const candidate = this.candidateReservation();
    if (!table || !candidate || this.isReservationDateRangeInvalid()) {
      return 'no';
    }
    return evaluateTableOverlap(table.reservations ?? [], candidate);
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('restaurantId');
    if (id) {
      this.restaurantId.set(id);
      this.loadRestaurant(id);
    } else {
      this.errorMessage.set('No restaurant ID provided in route.');
      this.loading.set(false);
    }
  }

  loadRestaurant(id: string, isSilent = false): void {
    if (!isSilent) {
      this.loading.set(true);
    }
    this.errorMessage.set(null);

    this.restaurantService.getRestaurant(id).subscribe({
      next: (data) => {
        this.restaurant.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message || err?.message || 'Failed to load restaurant details.');
        this.loading.set(false);
      },
    });
  }

  addTable(): void {
    const rest = this.restaurant();
    if (!rest || this.isSubmitting()) return;

    this.createErrorMessage.set(null);
    this.createSuccessMessage.set(null);

    if (this.newTableMaxSessions <= 0) {
      this.createErrorMessage.set('Seats / Max Sessions must be greater than 0.');
      return;
    }

    this.isSubmitting.set(true);
    this.restaurantService
      .addTable(rest.restaurantId, {
        additionalInfo: this.newTableInfo.trim() || null,
        maxSessions: this.newTableMaxSessions,
      })
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.createSuccessMessage.set('Table added successfully!');
          this.newTableInfo = '';
          this.newTableMaxSessions = 4;
          this.loadRestaurant(rest.restaurantId, true);
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.createErrorMessage.set(err?.error?.message || err?.message || 'Failed to add table.');
        },
      });
  }

  removeTopTable(): void {
    const rest = this.restaurant();
    if (!rest || this.isSubmitting()) return;

    this.deleteErrorMessage.set(null);
    this.isSubmitting.set(true);

    this.restaurantService.removeTopTable(rest.restaurantId).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.loadRestaurant(rest.restaurantId, true);
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.deleteErrorMessage.set(err?.error?.message || err?.message || 'Failed to remove table.');
      },
    });
  }

  updateMaxSessions(tableNumber: number, value: any): void {
    const rest = this.restaurant();
    if (!rest) return;

    const maxSessions = Number(value);
    if (!maxSessions || maxSessions <= 0) {
      this.errorMessage.set('Max Sessions must be a positive integer.');
      return;
    }

    this.restaurantService.changeMaxSessions(rest.restaurantId, tableNumber, maxSessions).subscribe({
      next: () => this.loadRestaurant(rest.restaurantId, true),
      error: (err) => this.errorMessage.set(err?.error?.message || err?.message || 'Failed to update max sessions.'),
    });
  }

  updateSkipSeatFee(tableNumber: number, event: Event): void {
    const rest = this.restaurant();
    if (!rest) return;

    const target = event.target as HTMLInputElement;
    const skip = target.checked;

    this.restaurantService.setSkipSeatFee(rest.restaurantId, tableNumber, skip).subscribe({
      next: () => this.loadRestaurant(rest.restaurantId, true),
      error: (err) => this.errorMessage.set(err?.error?.message || err?.message || 'Failed to update cover fee setting.'),
    });
  }

  updateTableSelfOrdering(tableNumber: number, option: 'reset' | 'no' | 'cash-only' | 'cache-and-stripe' | 'only-stripe'): void {
    const rest = this.restaurant();
    if (!rest) return;

    const s = new Set(this.updatingTableSelfOrdering());
    s.add(tableNumber);
    this.updatingTableSelfOrdering.set(s);

    this.restaurantService.setTableSelfOrdering(rest.restaurantId, tableNumber, option).subscribe({
      next: () => {
        const nextSet = new Set(this.updatingTableSelfOrdering());
        nextSet.delete(tableNumber);
        this.updatingTableSelfOrdering.set(nextSet);
        this.loadRestaurant(rest.restaurantId, true);
      },
      error: (err) => {
        const nextSet = new Set(this.updatingTableSelfOrdering());
        nextSet.delete(tableNumber);
        this.updatingTableSelfOrdering.set(nextSet);
        this.errorMessage.set(err?.error?.message || err?.message || 'Failed to update table self-ordering.');
      },
    });
  }

  showQrCode(tableNumber: number, tableId: string): void {
    const origin = window.location.origin;
    const targetUrl = `${origin}/order?restaurantId=${this.restaurantId()}&tableNumber=${tableNumber}&tableId=${tableId}`;
    this.modalQrUrl.set(`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(targetUrl)}`);
    this.modalTitle.set(`Table #${tableNumber} QR Code`);
    this.targetFilename.set(`table-${tableNumber}-qr.png`);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  async downloadQr(): Promise<void> {
    const url = this.modalQrUrl();
    const filename = this.targetFilename();
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(url, '_blank');
    }
  }

  requestRegenerateId(tableNumber: number): void {
    this.tableNumberToRegenerate.set(tableNumber);
  }

  cancelRegenerateId(): void {
    this.tableNumberToRegenerate.set(null);
  }

  confirmRegenerateId(): void {
    const rest = this.restaurant();
    const tableNum = this.tableNumberToRegenerate();
    if (!rest || tableNum === null) return;

    this.tableNumberToRegenerate.set(null);
    this.errorMessage.set(null);

    this.restaurantService.regenerateTableId(rest.restaurantId, tableNum).subscribe({
      next: () => this.loadRestaurant(rest.restaurantId, true),
      error: (err) => this.errorMessage.set(err?.error?.message || err?.message || 'Failed to regenerate table ID.'),
    });
  }

  getTableTestOrderUrl(tableNumber: number, tableId: string): string {
    return `/order?restaurantId=${this.restaurantId()}&tableNumber=${tableNumber}&tableId=${tableId}`;
  }

  getTableWaiterOrderUrl(tableNumber: number, tableId: string): string {
    return `/waiter-order?RestaurantId=${this.restaurantId()}&TableNumber=${tableNumber}&TableId=${tableId}`;
  }

  getFutureReservationsCount(table: TableModel): number {
    return countFutureReservations(table);
  }

  openReservationModal(tableNumber: number): void {
    this.reservationModalTableNumber.set(tableNumber);
    this.newReservationName.set('');
    this.newReservationDateFrom.set('');
    this.newReservationDateTo.set('');
    this.reservationErrorMessage.set(null);
    this.reservationSuccessMessage.set(null);
  }

  closeReservationModal(): void {
    this.reservationModalTableNumber.set(null);
    this.reservationErrorMessage.set(null);
    this.reservationSuccessMessage.set(null);
  }

  clearReservationDateTo(): void {
    this.newReservationDateTo.set('');
  }

  getExistingReservationOverlap(existing: ReservationModel): ReservationOverlap {
    const candidate = this.candidateReservation();
    if (!candidate || this.isReservationDateRangeInvalid()) {
      return 'no';
    }
    return evaluateReservationPairOverlap(existing, candidate);
  }

  isPastRes(reservation: ReservationModel): boolean {
    return isPastReservation(reservation);
  }

  formatResDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }

  submitReservation(useUnsafe: boolean): void {
    this.reservationErrorMessage.set(null);
    this.reservationSuccessMessage.set(null);

    const rest = this.restaurant();
    const tableNum = this.reservationModalTableNumber();
    const table = this.modalTable();
    if (!rest || tableNum === null || !table) return;

    if (this.isReservationNameEmpty()) {
      this.reservationErrorMessage.set(this.loc.translate('AdminTables_ResNameRequired'));
      return;
    }

    if (!this.hasReservationDateFrom()) return;

    if (this.isReservationDateRangeInvalid()) {
      this.reservationErrorMessage.set(this.loc.translate('AdminTables_ResEndBeforeStart'));
      return;
    }

    const candidate = this.candidateReservation();
    if (!candidate) return;

    const overlap = evaluateTableOverlap(table.reservations ?? [], candidate);
    if (overlap === 'yes') {
      this.reservationErrorMessage.set(this.loc.translate('AdminTables_ResOverlapBlocked'));
      return;
    }
    if (overlap === 'undetermined' && !useUnsafe) {
      this.reservationErrorMessage.set(this.loc.translate('AdminTables_ResOverlapUndetermined'));
      return;
    }

    this.isSubmittingReservation.set(true);
    const call$ = useUnsafe
      ? this.restaurantService.unsafeAddReservation(rest.restaurantId, tableNum, table.tableId, candidate)
      : this.restaurantService.addReservation(rest.restaurantId, tableNum, table.tableId, candidate);

    call$.subscribe({
      next: () => {
        this.isSubmittingReservation.set(false);
        this.reservationSuccessMessage.set(this.loc.translate('AdminTables_ResAddedSuccess'));
        this.newReservationName.set('');
        this.newReservationDateFrom.set('');
        this.newReservationDateTo.set('');
        this.loadRestaurant(rest.restaurantId, true);
      },
      error: (err) => {
        this.isSubmittingReservation.set(false);
        const msg =
          typeof err?.error === 'string'
            ? err.error
            : err?.error?.message || err?.message || 'Failed to add reservation.';
        this.reservationErrorMessage.set(msg);
      },
    });
  }
}

