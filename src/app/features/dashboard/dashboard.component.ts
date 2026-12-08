import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { LocPipe } from '../../core/pipes/loc.pipe';
import { LocalizationService } from '../../core/services/localization.service';
import { RestaurantService } from '../../core/services/restaurant.service';
import { RestaurantItem } from '../../core/models/restaurant.models';
import { MainLayoutComponent } from '../../shared/components/main-layout/main-layout.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MainLayoutComponent, LocPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private readonly restaurantService = inject(RestaurantService);
  private readonly loc = inject(LocalizationService);

  protected restaurants = signal<RestaurantItem[]>([]);
  protected isLoading = signal(false);
  protected errorMessage = signal<string | null>(null);

  // Create restaurant state
  protected newRestaurantName = signal('');
  protected isCreatingRestaurant = signal(false);
  protected showTrialExpirationModal = signal(false);
  protected pendingRestaurantName = signal('');
  protected createErrorMessage = signal<string | null>(null);
  protected createSuccessMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadRestaurants();
  }

  loadRestaurants(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.restaurantService.getMyRestaurants().subscribe({
      next: (list) => {
        this.restaurants.set(list || []);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        if (err.status === 401 || err.status === 400) {
          this.errorMessage.set('Session expired or unable to load restaurants.');
        } else {
          this.errorMessage.set(err.message || 'Failed to fetch restaurants.');
        }
      },
    });
  }

  onCreateRestaurant(): void {
    const name = this.newRestaurantName().trim();
    if (!name || name.length < 2 || name.length > 100) {
      this.createErrorMessage.set(this.loc.translate('RestsAdmin_ErrInvalidRestaurantName'));
      return;
    }

    if (this.restaurants().length >= 5) {
      this.createErrorMessage.set(this.loc.translate('RestsAdmin_ErrMaxLimitReached', '5'));
      return;
    }

    this.createErrorMessage.set(null);
    this.createSuccessMessage.set(null);

    if (this.restaurants().length > 0) {
      this.pendingRestaurantName.set(name);
      this.showTrialExpirationModal.set(true);
      return;
    }

    this.executeCreateRestaurant(name);
  }

  cancelTrialExpirationModal(): void {
    this.showTrialExpirationModal.set(false);
    this.pendingRestaurantName.set('');
  }

  confirmTrialExpirationCreate(): void {
    const name = this.pendingRestaurantName();
    this.showTrialExpirationModal.set(false);
    this.pendingRestaurantName.set('');
    if (name) {
      this.executeCreateRestaurant(name);
    }
  }

  private executeCreateRestaurant(name: string): void {
    this.isCreatingRestaurant.set(true);
    this.createErrorMessage.set(null);
    this.createSuccessMessage.set(null);

    this.restaurantService.createRestaurant(name).subscribe({
      next: () => {
        this.isCreatingRestaurant.set(false);
        this.newRestaurantName.set('');
        this.createSuccessMessage.set(this.loc.translate('RestsAdmin_SuccessCreated'));
        this.loadRestaurants();
      },
      error: (err) => {
        this.isCreatingRestaurant.set(false);
        const errDetail =
          err?.error?.message || err?.error || err?.message || this.loc.translate('RestsAdmin_ErrCreationNotAllowed');
        this.createErrorMessage.set(
          typeof errDetail === 'string' ? errDetail : this.loc.translate('RestsAdmin_ErrCreationNotAllowed')
        );
      },
    });
  }

  getSubscriptionBadgeInfo(sub: any): {
    badgeClass: string;
    iconClass: string;
    labelKey: string;
    isExpired: boolean;
    expiresTitle?: string;
  } {
    if (!sub) {
      return {
        badgeClass: 'bg-secondary-subtle text-secondary border border-secondary',
        iconClass: 'bi-question-circle',
        labelKey: 'RestsAdmin_SubUnknown',
        isExpired: false,
      };
    }

    const subType = sub.subscriptionType ?? sub.SubscriptionType;
    let caseName = '';
    let endingStr: string | null = null;

    if (typeof subType === 'string') {
      caseName = subType;
    } else if (subType && typeof subType === 'object') {
      caseName = subType.case || subType.Case || subType.name || subType.Name || '';
      endingStr = subType.ending || subType.Ending || null;
      if (!endingStr && Array.isArray(subType.fields) && subType.fields.length > 0) {
        endingStr = subType.fields[0];
      }
      if (!endingStr && Array.isArray(subType.Fields) && subType.Fields.length > 0) {
        endingStr = subType.Fields[0];
      }
    }

    if (caseName === 'Endless') {
      return {
        badgeClass: 'bg-primary-subtle text-primary border border-primary',
        iconClass: 'bi-infinity',
        labelKey: 'RestsAdmin_SubEndless',
        isExpired: false,
      };
    }

    if (caseName === 'PendingPayment') {
      return {
        badgeClass: 'bg-warning-subtle text-warning border border-warning',
        iconClass: 'bi-credit-card-2-front',
        labelKey: 'RestsAdmin_SubPendingPayment',
        isExpired: true,
      };
    }

    let isExpired = false;
    let expiresTitle: string | undefined;

    if (endingStr) {
      const parsed = new Date(endingStr);
      if (!isNaN(parsed.getTime())) {
        isExpired = parsed.getTime() < Date.now();
        const pad = (n: number) => n.toString().padStart(2, '0');
        const formatted = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
        expiresTitle = `Expires: ${formatted}`;
      }
    }

    if (caseName === 'Trial') {
      return {
        badgeClass: isExpired
          ? 'bg-danger-subtle text-danger border border-danger'
          : 'bg-info-subtle text-info border border-info',
        iconClass: isExpired ? 'bi-exclamation-octagon' : 'bi-clock-history',
        labelKey: 'RestsAdmin_SubTrial',
        isExpired,
        expiresTitle,
      };
    }

    if (caseName === 'Ordinary') {
      return {
        badgeClass: isExpired
          ? 'bg-danger-subtle text-danger border border-danger'
          : 'bg-success-subtle text-success border border-success',
        iconClass: isExpired ? 'bi-exclamation-octagon' : 'bi-check-circle',
        labelKey: 'RestsAdmin_SubOrdinary',
        isExpired,
        expiresTitle,
      };
    }

    return {
      badgeClass: 'bg-secondary-subtle text-secondary border border-secondary',
      iconClass: 'bi-question-circle',
      labelKey: 'RestsAdmin_SubUnknown',
      isExpired: false,
    };
  }
}
