import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { LocPipe } from '../../../core/pipes/loc.pipe';
import { LocalizationService } from '../../../core/services/localization.service';
import { RestaurantService } from '../../../core/services/restaurant.service';
import { StripePaymentService } from '../../../core/services/stripe-payment.service';
import { AssistantService } from '../../../core/services/assistant.service';
import { MaintenanceService } from '../../../core/services/maintenance.service';
import { RestaurantItem, SelfOrderingMode } from '../../../core/models/restaurant.models';
import { MainLayoutComponent } from '../../../shared/components/main-layout/main-layout.component';

@Component({
  selector: 'app-restaurant-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MainLayoutComponent, LocPipe],
  templateUrl: './restaurant-dashboard.component.html',
  styleUrl: './restaurant-dashboard.component.css',
})
export class RestaurantDashboardComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly restaurantService = inject(RestaurantService);
  private readonly stripePaymentService = inject(StripePaymentService);
  private readonly maintenanceService = inject(MaintenanceService);
  private readonly assistantService = inject(AssistantService);
  private readonly loc = inject(LocalizationService);

  private routeSub?: Subscription;

  protected restaurantId = signal<string>('');
  protected restaurant = signal<RestaurantItem | null>(null);
  protected isLoading = signal<boolean>(true);
  protected errorMessage = signal<string | null>(null);
  protected successMessage = signal<string | null>(null);

  protected isUpdatingSelfOrdering = signal<boolean>(false);
  protected isDisconnectingStripe = signal<boolean>(false);
  protected isImportingMenu = signal<boolean>(false);
  protected isDisablingGeoLoc = signal<boolean>(false);
  protected isInitializingInventory = signal<boolean>(false);
  protected isDisablingInventory = signal<boolean>(false);
  protected switchingInventoryMode = signal<boolean | null>(null);

  // Deep Reset modal state
  protected showDeepResetModal = signal<boolean>(false);
  protected confirmRestaurantName = signal<string>('');
  protected isResetting = signal<boolean>(false);

  // Menu QR modal state
  protected showMenuQrModal = signal<boolean>(false);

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
        this.restaurant.set(null);
        if (err.status === 401 || err.status === 400) {
          this.errorMessage.set('Session expired or unable to load restaurant.');
        } else {
          this.errorMessage.set(err?.error?.message || err?.error || err?.message || 'Failed to fetch restaurant.');
        }
      },
    });
  }

  selectSelfOrderingForRestaurant(mode: SelfOrderingMode): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId) return;

    if (mode === 'no' && rest.hasActiveOrders) {
      this.errorMessage.set('Cannot switch to Menu Only while there are active orders.');
      return;
    }

    if ((mode === 'cache-and-stripe' || mode === 'only-stripe') && rest.paymentConfig?.isCashOnly) {
      this.errorMessage.set('Cannot enable Stripe self-ordering when Stripe is not connected.');
      return;
    }

    this.errorMessage.set(null);
    this.isUpdatingSelfOrdering.set(true);

    this.restaurantService.setSelfOrderingMode(rest.restaurantId, mode).subscribe({
      next: () => {
        this.isUpdatingSelfOrdering.set(false);
        this.loadRestaurant(rest.restaurantId);
      },
      error: (err) => {
        this.isUpdatingSelfOrdering.set(false);
        const errMsg = err?.error || err?.message || 'Failed to update self-ordering mode.';
        this.errorMessage.set(`Failed to update self-ordering configuration: ${errMsg}`);
      },
    });
  }

  disconnectStripe(): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId) return;

    const confirmed = window.confirm(
      `Are you sure you want to disconnect Stripe for ${rest.restaurantName}?`
    );
    if (!confirmed) return;

    this.errorMessage.set(null);
    this.isDisconnectingStripe.set(true);

    this.stripePaymentService.disableStripeAccountId(rest.restaurantId).subscribe({
      next: () => {
        this.isDisconnectingStripe.set(false);
        this.loadRestaurant(rest.restaurantId);
      },
      error: (err) => {
        this.isDisconnectingStripe.set(false);
        const errMsg = err?.error || err?.message || 'Failed to disconnect Stripe.';
        this.errorMessage.set(`Failed to disconnect Stripe: ${errMsg}`);
      },
    });
  }

  // --- Deep Reset ---
  startDeepReset(): void {
    this.confirmRestaurantName.set('');
    this.showDeepResetModal.set(true);
  }

  cancelDeepReset(): void {
    this.showDeepResetModal.set(false);
    this.confirmRestaurantName.set('');
  }

  confirmDeepReset(): void {
    const rest = this.restaurant();
    if (!rest || this.confirmRestaurantName() !== rest.restaurantName) {
      return;
    }

    const confirmed = window.confirm(
      'WARNING: You are about to initiate a DEEP RESET. This will overwrite and ghost the database entries for this restaurant. ARE YOU ABSOLUTELY SURE?'
    );
    if (!confirmed) {
      return;
    }

    this.isResetting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.maintenanceService.ghostEventsAndSnapshots(rest.restaurantId).subscribe({
      next: () => {
        this.isResetting.set(false);
        this.successMessage.set(this.loc.translate('RestsAdmin_SuccessDeepReset', rest.restaurantName));
        this.showDeepResetModal.set(false);
        this.confirmRestaurantName.set('');
        this.loadRestaurant(rest.restaurantId);
      },
      error: (err) => {
        this.isResetting.set(false);
        const errDetail = err?.error?.message || err?.error || err?.message || 'Unknown error';
        this.errorMessage.set(this.loc.translate('RestsAdmin_ErrFailedDeepReset', errDetail));
        this.showDeepResetModal.set(false);
        this.confirmRestaurantName.set('');
      },
    });
  }

  // --- Menu QR Modal ---
  openMenuQrModal(): void {
    this.showMenuQrModal.set(true);
  }

  closeMenuQrModal(): void {
    this.showMenuQrModal.set(false);
  }

  getMenuQrUrl(restaurantId: string): string {
    return `${window.location.origin}/m/${restaurantId}`;
  }

  getMenuQrImageUrl(restaurantId: string): string {
    const url = this.getMenuQrUrl(restaurantId);
    return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(url)}`;
  }

  printMenuQr(): void {
    window.print();
  }

  // --- Menu JSON Export / Import ---
  downloadMenuJson(): void {
    const rest = this.restaurant();
    if (!rest) return;

    this.errorMessage.set(null);
    this.successMessage.set(null);

    const raw = rest.raw as any;
    let menuObj: any = null;

    if (raw) {
      const rawMenus = raw.menus ?? raw.Menus;
      if (rawMenus) {
        const idx = rawMenus.curentMenuIndex ?? rawMenus.CurentMenuIndex ?? 0;
        const list = rawMenus.menus ?? rawMenus.Menus;
        if (Array.isArray(list) && list.length > 0) {
          menuObj = list[idx] || list[0];
        }
      }
      if (!menuObj) {
        menuObj = raw.currentMenu ?? raw.CurrentMenu;
      }
    }

    if (!menuObj) {
      this.errorMessage.set(this.loc.translate('RestsAdmin_MenuDownloadError'));
      return;
    }

    const menuName = menuObj.menuName ?? menuObj.MenuName ?? rest.currentMenuName ?? 'Menu';
    const json = JSON.stringify(menuObj, null, 2);
    const rawSafeName = `${rest.restaurantName}_${menuName}`.replace(/[\\/:*?"<>|]/g, '_');
    const fileName = `${rawSafeName}.json`;

    const blob = new Blob([json], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  }

  async handleMenuFileImport(event: Event): Promise<void> {
    const rest = this.restaurant();
    const input = event.target as HTMLInputElement;
    if (!rest || !input.files || input.files.length === 0) return;

    const file = input.files[0];
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.isImportingMenu.set(true);

    try {
      const jsonText = await file.text();
      this.restaurantService.importMenu(rest.restaurantId, jsonText).subscribe({
        next: () => {
          this.isImportingMenu.set(false);
          this.successMessage.set(this.loc.translate('RestsAdmin_MenuImportSuccess'));
          input.value = '';
          this.loadRestaurant(rest.restaurantId);
        },
        error: (err) => {
          this.isImportingMenu.set(false);
          input.value = '';
          const errMsg =
            typeof err?.error === 'string'
              ? err.error
              : err?.error?.message || err?.message || this.loc.translate('RestsAdmin_MenuImportError');
          this.errorMessage.set(errMsg);
        },
      });
    } catch (err: any) {
      this.isImportingMenu.set(false);
      input.value = '';
      this.errorMessage.set(err?.message || this.loc.translate('RestsAdmin_MenuImportError'));
    }
  }

  // --- GeoLoc & Inventory ---
  toggleGeoLoc(): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId) return;

    if (rest.geoLocSettings?.isEnabled) {
      const prompt = this.loc.translate('RestsAdmin_ConfirmDisableGeoLoc', rest.restaurantName);
      if (typeof window !== 'undefined' && !window.confirm(prompt)) {
        return;
      }

      this.isDisablingGeoLoc.set(true);
      this.restaurantService.disableGeoLocSettings(rest.restaurantId).subscribe({
        next: () => {
          this.isDisablingGeoLoc.set(false);
          this.loadRestaurant(rest.restaurantId);
        },
        error: (err) => {
          this.isDisablingGeoLoc.set(false);
          this.errorMessage.set(
            this.loc.translate('RestsAdmin_GeoLocDisableFailed', err?.error?.message || err?.message || 'Error')
          );
        },
      });
    } else {
      this.router.navigate(['/restaurantsAdmin', rest.restaurantId, 'geoloc']);
    }
  }

  initializeInventory(): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId || this.isInitializingInventory()) return;

    this.isInitializingInventory.set(true);
    this.restaurantService.initializeStockInventorySettings(rest.restaurantId).subscribe({
      next: () => {
        this.isInitializingInventory.set(false);
        this.successMessage.set(this.loc.translate('RestsAdmin_InventoryInitSuccess'));
        this.loadRestaurant(rest.restaurantId);
      },
      error: (err) => {
        this.isInitializingInventory.set(false);
        const errDetail = err?.error?.message || err?.message || 'Error';
        this.errorMessage.set(this.loc.translate('RestsAdmin_InventoryInitFailed', errDetail));
      },
    });
  }

  toggleInventory(): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId || this.isDisablingInventory() || this.switchingInventoryMode() !== null) return;

    const inv = rest.stockInventorySettings;
    const isEnabled =
      inv?.isEnabledOnlyLoad || inv?.isEnabledWithConsumptionTracking || inv?.isEnabledWithAutonomousReplenishment;

    if (isEnabled) {
      const prompt = this.loc.translate('RestsAdmin_ConfirmDisableInventory', rest.restaurantName);
      if (typeof window !== 'undefined' && !window.confirm(prompt)) {
        return;
      }

      this.isDisablingInventory.set(true);
      this.restaurantService.disableStockInventorySettings(rest.restaurantId).subscribe({
        next: () => {
          this.isDisablingInventory.set(false);
          this.successMessage.set(this.loc.translate('RestsAdmin_InventoryDisabledSuccess'));
          this.loadRestaurant(rest.restaurantId);
        },
        error: (err) => {
          this.isDisablingInventory.set(false);
          const errDetail = err?.error?.message || err?.message || 'Error';
          this.errorMessage.set(this.loc.translate('RestsAdmin_InventoryDisableFailed', errDetail));
        },
      });
    } else {
      this.isDisablingInventory.set(true);
      this.restaurantService.setStockInventoryOnlyLoad(rest.restaurantId).subscribe({
        next: () => {
          this.isDisablingInventory.set(false);
          this.successMessage.set(this.loc.translate('RestsAdmin_InventoryEnabledSuccess'));
          this.loadRestaurant(rest.restaurantId);
        },
        error: (err) => {
          this.isDisablingInventory.set(false);
          const errDetail = err?.error?.message || err?.message || 'Error';
          this.errorMessage.set(this.loc.translate('RestsAdmin_InventoryEnableFailed', errDetail));
        },
      });
    }
  }

  setInventoryMode(isConsumptionTracking: boolean): void {
    const rest = this.restaurant();
    if (!rest?.restaurantId || this.isDisablingInventory() || this.switchingInventoryMode() !== null) return;

    this.switchingInventoryMode.set(isConsumptionTracking);
    const action$ = isConsumptionTracking
      ? this.restaurantService.setStockInventoryConsumptionTracking(rest.restaurantId)
      : this.restaurantService.setStockInventoryOnlyLoad(rest.restaurantId);

    action$.subscribe({
      next: () => {
        this.switchingInventoryMode.set(null);
        const msg = isConsumptionTracking
          ? this.loc.translate('RestsAdmin_InventoryConsumptionTrackingSuccess')
          : this.loc.translate('RestsAdmin_InventoryOnlyLoadSuccess');
        this.successMessage.set(msg);
        this.loadRestaurant(rest.restaurantId);
      },
      error: (err) => {
        this.switchingInventoryMode.set(null);
        const errDetail = err?.error?.message || err?.message || 'Error';
        this.errorMessage.set(this.loc.translate('RestsAdmin_InventoryModeChangeFailed', errDetail));
      },
    });
  }

  askAssistant(topic: string, restaurantId: string): void {
    const lang = this.loc.currentLang();
    const prompt =
      lang === 'en'
        ? `How does ${topic} work in the restaurant system?`
        : `How does ${topic} work in the restaurant system? Please answer in Italian (Italiano).`;

    this.assistantService.openQuery(prompt, restaurantId);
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
