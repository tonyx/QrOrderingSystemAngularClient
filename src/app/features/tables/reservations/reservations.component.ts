import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { LocPipe } from '../../../core/pipes/loc.pipe';
import { LocalizationService } from '../../../core/services/localization.service';
import { RestaurantService } from '../../../core/services/restaurant.service';
import { ReservationModel, RestaurantItem, TableModel } from '../../../core/models/restaurant.models';
import { formatDisplayDateTime, isPastReservation } from '../../../core/utils/reservation.utils';
import { MainLayoutComponent } from '../../../shared/components/main-layout/main-layout.component';

export interface TableReservationGroup {
  tableNumber: number;
  tableId: string;
  reservations: ReservationModel[];
}

export interface ReservationTarget {
  tableNumber: number;
  reservation: ReservationModel;
}

@Component({
  selector: 'app-reservations',
  standalone: true,
  imports: [CommonModule, RouterModule, MainLayoutComponent, LocPipe],
  templateUrl: './reservations.component.html',
  styleUrl: './reservations.component.css',
})
export class ReservationsComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly restaurantService = inject(RestaurantService);
  private readonly loc = inject(LocalizationService);

  private routeSub?: Subscription;

  protected restaurantId = signal<string>('');
  protected restaurant = signal<RestaurantItem | null>(null);
  protected isLoading = signal<boolean>(true);
  protected errorMessage = signal<string | null>(null);
  protected successMessage = signal<string | null>(null);
  protected pendingRemoval = signal<ReservationTarget | null>(null);
  protected removingReservation = signal<ReservationTarget | null>(null);

  protected readonly tableGroups = computed<TableReservationGroup[]>(() => {
    const tables = this.restaurant()?.parsedTables ?? [];
    return tables
      .filter((t) => t.reservations && t.reservations.length > 0)
      .slice()
      .sort((a, b) => a.tableNumber - b.tableNumber)
      .map((t) => ({
        tableNumber: t.tableNumber,
        tableId: t.tableId,
        reservations: t.reservations
          .slice()
          .sort((a, b) => Date.parse(a.dateFrom) - Date.parse(b.dateFrom)),
      }));
  });

  protected readonly totalCount = computed<number>(() =>
    this.tableGroups().reduce((sum, g) => sum + g.reservations.length, 0)
  );

  protected readonly pastCount = computed<number>(() =>
    this.tableGroups().reduce(
      (sum, g) => sum + g.reservations.filter((r) => isPastReservation(r)).length,
      0
    )
  );

  protected readonly upcomingCount = computed<number>(() => this.totalCount() - this.pastCount());

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe((params) => {
      const id = params.get('restaurantId') ?? '';
      if (!id) {
        this.errorMessage.set(this.loc.translate('RestDash_InvalidRestaurantId'));
        this.restaurant.set(null);
        this.isLoading.set(false);
        return;
      }
      this.restaurantId.set(id);
      this.pendingRemoval.set(null);
      this.loadRestaurant(id);
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  loadRestaurant(id = this.restaurantId()): void {
    if (!id) return;
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.restaurantService.getRestaurant(id).subscribe({
      next: (rest) => {
        this.restaurant.set(rest);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err?.error?.message || err?.error || err?.message || 'Failed to load restaurant reservations.'
        );
      },
    });
  }

  refresh(): void {
    this.pendingRemoval.set(null);
    this.loadRestaurant();
  }

  isPast(reservation: ReservationModel): boolean {
    return isPastReservation(reservation);
  }

  formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }

  isSameTarget(
    target: ReservationTarget | null,
    tableNumber: number,
    reservation: ReservationModel
  ): boolean {
    if (!target) return false;
    return (
      target.tableNumber === tableNumber &&
      target.reservation.name === reservation.name &&
      target.reservation.dateFrom === reservation.dateFrom &&
      (target.reservation.dateTo ?? null) === (reservation.dateTo ?? null)
    );
  }

  requestRemove(tableNumber: number, reservation: ReservationModel): void {
    this.pendingRemoval.set({ tableNumber, reservation });
  }

  cancelRemove(): void {
    this.pendingRemoval.set(null);
  }

  confirmRemove(tableNumber: number, reservation: ReservationModel): void {
    const rest = this.restaurant();
    if (!rest) return;

    const table: TableModel | undefined = rest.parsedTables?.find(
      (t) => t.tableNumber === tableNumber
    );
    if (!table) {
      this.errorMessage.set(this.loc.translate('Reservations_TableNotFound'));
      this.pendingRemoval.set(null);
      return;
    }

    this.pendingRemoval.set(null);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.removingReservation.set({ tableNumber, reservation });

    this.restaurantService
      .removeReservation(rest.restaurantId, tableNumber, table.tableId, reservation)
      .subscribe({
        next: () => {
          this.removingReservation.set(null);
          this.successMessage.set(this.loc.translate('Reservations_RemovedSuccess'));
          this.loadRestaurant(rest.restaurantId);
        },
        error: (err) => {
          this.removingReservation.set(null);
          const msg =
            typeof err?.error === 'string'
              ? err.error
              : err?.error?.message || err?.message || 'Failed to remove reservation.';
          this.errorMessage.set(msg);
        },
      });
  }
}
