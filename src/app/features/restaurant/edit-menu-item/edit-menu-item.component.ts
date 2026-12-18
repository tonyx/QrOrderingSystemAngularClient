import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LocPipe } from '../../../core/pipes/loc.pipe';
import { LocalizationService } from '../../../core/services/localization.service';
import { RestaurantService } from '../../../core/services/restaurant.service';
import { StockInventoryService } from '../../../core/services/stock-inventory.service';
import { RestaurantItem } from '../../../core/models/restaurant.models';
import { MenuItemModel } from '../../../core/models/menu.models';
import { StockInventory } from '../../../core/models/stock-inventory.models';
import { MainLayoutComponent } from '../../../shared/components/main-layout/main-layout.component';
import {
  formatDepartmentLabel,
  getAvailableExtraDepartments,
  getExtraDepartmentEntries,
  getMaxNumDepartmentsAndVatCode,
} from '../../../core/utils/vat-department.utils';
import {
  MenuItemStockComponentViewModel,
  ParsedEquivalenceClass,
  ParsedStockItem,
  buildEquivalenceClassComponentPayload,
  buildItemComponentPayload,
  buildQuantityPayload,
  buildUnresolvedComponentPayload,
  parseEquivalenceClasses,
  parseStockInventoryItems,
  resolveMenuItemStockComponents,
  toStockComponentPayload,
  toUnresolvedPayload,
} from '../../../core/utils/stock-component.utils';

interface TranslationRowModel {
  langCode: string;
  name: string;
  description: string;
  allergens: string;
}

export type StockComponentModalMode = 'equivalenceClass' | 'inventory' | 'custom';

@Component({
  selector: 'app-edit-menu-item',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, MainLayoutComponent, LocPipe],
  templateUrl: './edit-menu-item.component.html',
  styleUrls: ['./edit-menu-item.component.css'],
})
export class EditMenuItemComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly restaurantService = inject(RestaurantService);
  private readonly stockInventoryService = inject(StockInventoryService);
  private readonly loc = inject(LocalizationService);

  restaurantId = signal<string>('');
  categoryParam = signal<string>('');
  index = signal<number>(0);

  restaurant = signal<RestaurantItem | null>(null);
  menuItem = signal<MenuItemModel | null>(null);
  categoryName = signal<string | null>(null);

  loading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  // Stock inventory status
  readonly isStockInventoryEnabled = computed<boolean>(() => {
    const s = this.restaurant()?.stockInventorySettings;
    return Boolean(
      s?.isEnabledOnlyLoad || s?.isEnabledWithAutonomousReplenishment || s?.isEnabledWithConsumptionTracking
    );
  });

  readonly isStockInventoryDisabled = computed<boolean>(() => {
    return Boolean(this.restaurant()?.stockInventorySettings?.isDisabled);
  });

  // Price editing
  editedPrice = signal<number>(0);
  isSavingPrice = signal<boolean>(false);

  // Additional VAT department prices
  readonly maxNumDepartmentsAndVatCode = getMaxNumDepartmentsAndVatCode();
  extraDepartmentPrices = signal<Record<string, number>>({});
  savingDepartments = signal<Set<string>>(new Set<string>());
  removingDepartments = signal<Set<string>>(new Set<string>());
  selectedNewDepartment = signal<string>('');
  newDepartmentPrice = signal<number | null>(null);
  isAddingDepartmentPrice = signal<boolean>(false);

  readonly extraDepartmentEntries = computed(() =>
    getExtraDepartmentEntries(this.menuItem()?.pricesPerVatDepartments)
  );
  readonly availableExtraDepartments = computed(() =>
    getAvailableExtraDepartments(
      Object.keys(this.menuItem()?.pricesPerVatDepartments || {}),
      this.maxNumDepartmentsAndVatCode
    )
  );

  // Multilingual translations
  translationRows = signal<TranslationRowModel[]>([]);
  savingLanguages = signal<Set<string>>(new Set<string>());

  // Stock composition state
  stockInventory = signal<StockInventory | null>(null);
  hasCheckedStockInventory = signal<boolean>(false);
  parsedStockItems = signal<ParsedStockItem[]>([]);
  parsedEquivalenceClasses = signal<ParsedEquivalenceClass[]>([]);
  componentDetails = signal<MenuItemStockComponentViewModel[]>([]);
  isUnbindingComponent = signal<boolean>(false);
  isRemovingComponent = signal<boolean>(false);

  // Edit / Resolve Modal state
  showEditModal = signal<boolean>(false);
  isEditingComponent = signal<boolean>(false);
  editingComponent = signal<MenuItemStockComponentViewModel | null>(null);
  editMode = signal<StockComponentModalMode>('equivalenceClass');
  editEquivalenceSearchQuery = signal<string>('');
  editEquivalenceSearchResults = signal<ParsedEquivalenceClass[]>([]);
  editSelectedEquivalenceClass = signal<ParsedEquivalenceClass | null>(null);
  editSearchQuery = signal<string>('');
  editSearchResults = signal<ParsedStockItem[]>([]);
  editSelectedItem = signal<ParsedStockItem | null>(null);
  editCustomName = signal<string>('');
  editIsUnspecifiedQuantity = signal<boolean>(false);
  editQuantity = signal<number | null>(100.0);
  editHasTolerance = signal<boolean>(false);
  editTolerance = signal<number | null>(null);
  isResolveAction = signal<boolean>(false);

  // Add Component Modal state
  showAddModal = signal<boolean>(false);
  addMode = signal<StockComponentModalMode>('equivalenceClass');
  addEquivalenceSearchQuery = signal<string>('');
  addEquivalenceSearchResults = signal<ParsedEquivalenceClass[]>([]);
  addSelectedEquivalenceClass = signal<ParsedEquivalenceClass | null>(null);
  addSearchQuery = signal<string>('');
  addSearchResults = signal<ParsedStockItem[]>([]);
  addSelectedItem = signal<ParsedStockItem | null>(null);
  addCustomName = signal<string>('');
  addQuantity = signal<number | null>(100.0);
  addIsUnspecifiedQuantity = signal<boolean>(false);
  addHasTolerance = signal<boolean>(false);
  addTolerance = signal<number | null>(null);
  isAddingComponent = signal<boolean>(false);

  ngOnInit(): void {
    const rId = this.route.snapshot.paramMap.get('restaurantId') || '';
    const cat = this.route.snapshot.paramMap.get('categoryParam') || '';
    const idx = parseInt(this.route.snapshot.paramMap.get('index') || '0', 10);

    this.restaurantId.set(rId);
    this.categoryParam.set(cat);
    this.index.set(isNaN(idx) ? 0 : idx);

    if (!rId) {
      this.errorMessage.set(this.loc.translate('EditMenuItem_InvalidRestaurantId'));
      this.loading.set(false);
      return;
    }

    const decodedCategory = !cat || cat.toLowerCase() === 'uncategorized' ? null : decodeURIComponent(cat);
    this.categoryName.set(decodedCategory);

    this.loadItem();
  }

  loadItem(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.restaurantService.getRestaurant(this.restaurantId()).subscribe({
      next: (rest) => {
        this.restaurant.set(rest);

        const targetIndex = this.index();
        const targetCategory = this.categoryName()?.trim().toLowerCase();
        const uncategorizedLabel = this.loc.translate('RestAdmin_Uncategorized').toLowerCase();

        const match = (rest.items || []).find((it) => {
          const itemCat = (it.category || '').trim().toLowerCase();
          const matchesCategory = targetCategory
            ? itemCat === targetCategory
            : !itemCat || itemCat === 'uncategorized' || itemCat === uncategorizedLabel;
          return matchesCategory && it.orderIndex === targetIndex;
        });

        if (match) {
          this.menuItem.set(match);
          this.editedPrice.set(match.price != null ? match.price : 0);

          const deptPrices: Record<string, number> = {};
          for (const entry of getExtraDepartmentEntries(match.pricesPerVatDepartments)) {
            deptPrices[entry.code] = entry.price;
          }
          this.extraDepartmentPrices.set(deptPrices);
          const available = this.availableExtraDepartments();
          const currentSelected = this.selectedNewDepartment();
          if (
            !currentSelected ||
            !available.some((d) => d.toLowerCase() === currentSelected.toLowerCase())
          ) {
            this.selectedNewDepartment.set(available[0] ?? '');
          }

          const allLangs = new Set<string>(['en', 'it']);
          if (match.translations) {
            Object.keys(match.translations).forEach((k) => allLangs.add(k.toLowerCase()));
          }
          if (match.allergens) {
            Object.keys(match.allergens).forEach((k) => allLangs.add(k.toLowerCase()));
          }

          const rows: TranslationRowModel[] = [];
          allLangs.forEach((lang) => {
            const trans = match.translations?.[lang];
            const allergens = match.allergens?.[lang] || '';
            rows.push({
              langCode: lang,
              name: trans?.name || (lang === 'en' ? match.name : ''),
              description: trans?.description || (lang === 'en' ? match.description : ''),
              allergens,
            });
          });

          this.translationRows.set(rows);

          if (!this.hasCheckedStockInventory()) {
            this.fetchStockInventoryThenUpdateComponents(match);
          } else {
            this.updateComponentDetails(match);
            this.loading.set(false);
          }
        } else {
          this.menuItem.set(null);
          this.componentDetails.set([]);
          this.loading.set(false);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(
          typeof err?.error === 'string' ? err.error : err?.message || 'Failed to load restaurant details.'
        );
      },
    });
  }

  private fetchStockInventoryThenUpdateComponents(item: MenuItemModel, onDone?: () => void): void {
    this.stockInventoryService.getStockInventoryByRestaurant(this.restaurantId()).subscribe({
      next: (inv) => {
        this.stockInventory.set(inv || null);
        const items = parseStockInventoryItems(inv || null);
        const eqClasses = parseEquivalenceClasses(inv || null, items);
        this.parsedStockItems.set(items);
        this.parsedEquivalenceClasses.set(eqClasses);
        this.hasCheckedStockInventory.set(true);
        this.updateComponentDetails(item);
        this.loading.set(false);
        onDone?.();
      },
      error: () => {
        this.stockInventory.set(null);
        this.parsedStockItems.set([]);
        this.parsedEquivalenceClasses.set([]);
        this.hasCheckedStockInventory.set(true);
        this.updateComponentDetails(item);
        this.loading.set(false);
        onDone?.();
      },
    });
  }

  private updateComponentDetails(item: MenuItemModel | null = this.menuItem()): void {
    if (!item) {
      this.componentDetails.set([]);
      return;
    }
    const resolved = resolveMenuItemStockComponents(
      item.composition,
      this.parsedStockItems(),
      this.parsedEquivalenceClasses(),
      this.stockInventory() !== null
    );
    this.componentDetails.set(resolved);
  }

  savePrice(): void {
    const item = this.menuItem();
    if (!item) return;

    const price = this.editedPrice();
    if (price < 0) {
      this.errorMessage.set(this.loc.translate('EditMenuItem_PriceMustBeGreaterThanZero'));
      return;
    }

    this.isSavingPrice.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .updateMenuItemPrice(this.restaurantId(), this.categoryName(), this.index(), price)
      .subscribe({
        next: () => {
          this.isSavingPrice.set(false);
          this.successMessage.set(this.loc.translate('EditMenuItem_PriceUpdatedSuccessfully'));
          this.loadItem();
        },
        error: (err) => {
          this.isSavingPrice.set(false);
          const errDetail = typeof err?.error === 'string' ? err.error : err?.message || 'Error';
          this.errorMessage.set(this.loc.translate('EditMenuItem_FailedToUpdatePrice', errDetail));
        },
      });
  }

  formatDepartmentLabel(depCode: string): string {
    return formatDepartmentLabel(depCode, this.restaurant()?.vatDepartmentCodeAndRates);
  }

  updateExtraDepartmentPriceInput(depCode: string, value: unknown): void {
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed)) return;
    this.extraDepartmentPrices.update((curr) => ({ ...curr, [depCode]: parsed }));
  }

  addDepartmentPrice(): void {
    const item = this.menuItem();
    const depCode = this.selectedNewDepartment().trim();
    const price = this.newDepartmentPrice();
    if (!item || !depCode || price == null) return;

    if (price < 0) {
      this.errorMessage.set(this.loc.translate('EditMenuItem_PriceMustBeGreaterThanZero'));
      return;
    }

    this.isAddingDepartmentPrice.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .updateMenuItemPricePerVatDepartment(this.restaurantId(), this.categoryName(), this.index(), depCode, price)
      .subscribe({
        next: () => {
          this.isAddingDepartmentPrice.set(false);
          this.newDepartmentPrice.set(null);
          this.successMessage.set(this.loc.translate('EditMenuItem_DepartmentPriceSavedSuccessfully', depCode));
          this.loadItem();
        },
        error: (err) => {
          this.isAddingDepartmentPrice.set(false);
          const errDetail = typeof err?.error === 'string' ? err.error : err?.message || 'Error';
          this.errorMessage.set(errDetail);
        },
      });
  }

  saveDepartmentPrice(depCode: string): void {
    const item = this.menuItem();
    if (!item) return;

    const price = this.extraDepartmentPrices()[depCode];
    if (price == null || !Number.isFinite(price) || price < 0) {
      this.errorMessage.set(this.loc.translate('EditMenuItem_PriceMustBeGreaterThanZero'));
      return;
    }

    this.savingDepartments.update((s) => new Set(s).add(depCode));
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .updateMenuItemPricePerVatDepartment(this.restaurantId(), this.categoryName(), this.index(), depCode, price)
      .subscribe({
        next: () => {
          this.savingDepartments.update((s) => {
            const next = new Set(s);
            next.delete(depCode);
            return next;
          });
          this.successMessage.set(this.loc.translate('EditMenuItem_DepartmentPriceSavedSuccessfully', depCode));
          this.loadItem();
        },
        error: (err) => {
          this.savingDepartments.update((s) => {
            const next = new Set(s);
            next.delete(depCode);
            return next;
          });
          const errDetail = typeof err?.error === 'string' ? err.error : err?.message || 'Error';
          this.errorMessage.set(errDetail);
        },
      });
  }

  removeDepartmentPrice(depCode: string): void {
    const item = this.menuItem();
    if (!item || depCode.trim().toLowerCase() === 'rep1') return;

    this.removingDepartments.update((s) => new Set(s).add(depCode));
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .unsetMenuItemPricePerVatDepartment(this.restaurantId(), this.categoryName(), this.index(), depCode)
      .subscribe({
        next: () => {
          this.removingDepartments.update((s) => {
            const next = new Set(s);
            next.delete(depCode);
            return next;
          });
          this.successMessage.set(this.loc.translate('EditMenuItem_DepartmentPriceRemovedSuccessfully', depCode));
          this.loadItem();
        },
        error: (err) => {
          this.removingDepartments.update((s) => {
            const next = new Set(s);
            next.delete(depCode);
            return next;
          });
          const errDetail = typeof err?.error === 'string' ? err.error : err?.message || 'Error';
          this.errorMessage.set(errDetail);
        },
      });
  }

  saveTranslation(row: TranslationRowModel): void {
    const item = this.menuItem();
    if (!item) return;

    const lang = row.langCode;
    const newSet = new Set(this.savingLanguages());
    newSet.add(lang);
    this.savingLanguages.set(newSet);

    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .updateMenuItemTranslation(
        this.restaurantId(),
        this.categoryName(),
        this.index(),
        lang,
        row.name,
        row.description,
        row.allergens
      )
      .subscribe({
        next: () => {
          const s = new Set(this.savingLanguages());
          s.delete(lang);
          this.savingLanguages.set(s);
          this.successMessage.set(this.loc.translate('EditMenuItem_TranslationUpdatedSuccessfully', lang));
          this.loadItem();
        },
        error: (err) => {
          const s = new Set(this.savingLanguages());
          s.delete(lang);
          this.savingLanguages.set(s);
          const errDetail = typeof err?.error === 'string' ? err.error : err?.message || 'Error';
          this.errorMessage.set(this.loc.translate('EditMenuItem_FailedToUpdateTranslation', errDetail));
        },
      });
  }

  // --- Edit / Resolve Stock Component Modal ---

  startEditComponent(comp: MenuItemStockComponentViewModel): void {
    this.editingComponent.set(comp);
    this.isResolveAction.set(false);

    this.editCustomName.set(comp.componentName);
    this.editSearchQuery.set(comp.componentName);
    this.editEquivalenceSearchQuery.set(comp.componentName);
    this.editSelectedItem.set(null);
    this.editSelectedEquivalenceClass.set(null);

    if (!comp.isUnresolved) {
      if (comp.kind === 'equivalenceClass' && comp.resolvedEquivalenceClassId) {
        this.editMode.set(this.isStockInventoryEnabled() ? 'equivalenceClass' : 'custom');
        const foundEq = this.parsedEquivalenceClasses().find(
          (c) => c.id.toLowerCase() === comp.resolvedEquivalenceClassId!.toLowerCase()
        );
        if (foundEq) {
          this.editSelectedEquivalenceClass.set(foundEq);
        }
      } else if (comp.kind === 'item' && comp.resolvedItemId) {
        this.editMode.set(this.isStockInventoryEnabled() ? 'inventory' : 'custom');
        const foundItem = this.parsedStockItems().find(
          (i) => !i.deleted && i.id.toLowerCase() === comp.resolvedItemId!.toLowerCase()
        );
        if (foundItem) {
          this.editSelectedItem.set(foundItem);
        }
      } else {
        this.editMode.set(this.isStockInventoryEnabled() ? 'equivalenceClass' : 'custom');
      }
    } else {
      this.editMode.set('custom');
    }

    this.applyQuantityToEditModal(comp);
    this.executeEditEquivalenceSearch();
    this.executeEditStockSearch();
    this.showEditModal.set(true);
  }

  startResolveComponent(comp: MenuItemStockComponentViewModel): void {
    if (!this.isStockInventoryEnabled()) {
      const msgKey = this.isStockInventoryDisabled()
        ? 'EditMenuItem_CatalogueDisabledResolveTooltip'
        : 'EditMenuItem_CatalogueUnavailableResolveTooltip';
      this.errorMessage.set(this.loc.translate(msgKey));
      return;
    }

    if (this.stockInventory() === null) {
      this.errorMessage.set(this.loc.translate('ExtraCat_MsgNoStockInventoryWarning'));
      return;
    }

    this.editingComponent.set(comp);
    this.isResolveAction.set(true);
    this.editCustomName.set(comp.componentName);
    this.editSearchQuery.set(comp.componentName);
    this.editEquivalenceSearchQuery.set(comp.componentName);
    this.editSelectedItem.set(null);
    this.editSelectedEquivalenceClass.set(null);

    if (comp.kind === 'equivalenceClass' && comp.resolvedEquivalenceClassId) {
      this.editMode.set('equivalenceClass');
      const foundEq = this.parsedEquivalenceClasses().find(
        (c) => c.id.toLowerCase() === comp.resolvedEquivalenceClassId!.toLowerCase()
      );
      if (foundEq) {
        this.editSelectedEquivalenceClass.set(foundEq);
      }
    } else if (comp.kind === 'item' && comp.resolvedItemId) {
      this.editMode.set('inventory');
      const foundItem = this.parsedStockItems().find(
        (i) => !i.deleted && i.id.toLowerCase() === comp.resolvedItemId!.toLowerCase()
      );
      if (foundItem) {
        this.editSelectedItem.set(foundItem);
      }
    } else {
      const nameLower = comp.componentName.trim().toLowerCase();
      const eqMatch = this.parsedEquivalenceClasses().find((c) => c.name.toLowerCase() === nameLower);
      if (eqMatch) {
        this.editMode.set('equivalenceClass');
        this.editSelectedEquivalenceClass.set(eqMatch);
      } else {
        const itemMatch = this.parsedStockItems().find(
          (i) => !i.deleted && i.name.toLowerCase() === nameLower
        );
        if (itemMatch) {
          this.editMode.set('inventory');
          this.editSelectedItem.set(itemMatch);
        } else {
          this.editMode.set('equivalenceClass');
        }
      }
    }

    this.applyQuantityToEditModal(comp);
    this.executeEditEquivalenceSearch();
    this.executeEditStockSearch();
    this.showEditModal.set(true);
  }

  private applyQuantityToEditModal(comp: MenuItemStockComponentViewModel): void {
    if (comp.quantity.isUnspecified) {
      this.editIsUnspecifiedQuantity.set(true);
      this.editQuantity.set(null);
      this.editHasTolerance.set(false);
      this.editTolerance.set(null);
    } else {
      this.editIsUnspecifiedQuantity.set(false);
      this.editQuantity.set(comp.quantity.value);
      this.editHasTolerance.set(comp.quantity.hasTolerance);
      this.editTolerance.set(comp.quantity.hasTolerance ? comp.quantity.tolerance : null);
    }
  }

  setEditMode(mode: StockComponentModalMode): void {
    this.editMode.set(mode);
    if (mode === 'custom' && !this.editCustomName().trim()) {
      const selEq = this.editSelectedEquivalenceClass();
      const selItem = this.editSelectedItem();
      const comp = this.editingComponent();
      if (selEq) {
        this.editCustomName.set(selEq.name);
      } else if (selItem) {
        this.editCustomName.set(selItem.name);
      } else if (comp) {
        this.editCustomName.set(comp.componentName);
      }
    } else if (mode === 'inventory') {
      if (!this.editSearchQuery().trim()) {
        this.editSearchQuery.set(this.editCustomName());
      }
      this.executeEditStockSearch();
    } else if (mode === 'equivalenceClass') {
      if (!this.editEquivalenceSearchQuery().trim()) {
        this.editEquivalenceSearchQuery.set(this.editCustomName());
      }
      this.executeEditEquivalenceSearch();
    }
  }

  onEditEquivalenceSearchInput(query: string): void {
    this.editEquivalenceSearchQuery.set(query ?? '');
    this.executeEditEquivalenceSearch();
  }

  clearEditEquivalenceSearch(): void {
    this.editEquivalenceSearchQuery.set('');
    this.executeEditEquivalenceSearch();
  }

  private executeEditEquivalenceSearch(): void {
    const query = this.editEquivalenceSearchQuery().trim().toLowerCase();
    const all = this.parsedEquivalenceClasses();
    const filtered = query ? all.filter((c) => c.name.toLowerCase().includes(query)) : [...all];
    const sel = this.editSelectedEquivalenceClass();
    if (sel && !filtered.some((c) => c.id === sel.id)) {
      filtered.unshift(sel);
    }
    this.editEquivalenceSearchResults.set(filtered);
  }

  onEditSearchInput(query: string): void {
    this.editSearchQuery.set(query ?? '');
    this.executeEditStockSearch();
  }

  clearEditSearch(): void {
    this.editSearchQuery.set('');
    this.executeEditStockSearch();
  }

  private executeEditStockSearch(): void {
    const query = this.editSearchQuery().trim().toLowerCase();
    const active = this.parsedStockItems().filter((i) => !i.deleted);
    const filtered = query
      ? active.filter(
          (i) => i.name.toLowerCase().includes(query) || (i.brand && i.brand.toLowerCase().includes(query))
        )
      : [...active];
    const sel = this.editSelectedItem();
    if (sel && !filtered.some((i) => i.id === sel.id)) {
      filtered.unshift(sel);
    }
    this.editSearchResults.set(filtered);
  }

  closeEditModal(): void {
    if (this.isEditingComponent()) return;
    this.showEditModal.set(false);
    this.editingComponent.set(null);
    this.editSelectedItem.set(null);
    this.editSelectedEquivalenceClass.set(null);
    this.editSearchQuery.set('');
    this.editEquivalenceSearchQuery.set('');
    this.editCustomName.set('');
    this.editIsUnspecifiedQuantity.set(false);
    this.editQuantity.set(100.0);
    this.editHasTolerance.set(false);
    this.editTolerance.set(null);
    this.isResolveAction.set(false);
    this.editSearchResults.set([]);
    this.editEquivalenceSearchResults.set([]);
  }

  isEditConfirmDisabled(): boolean {
    if (!this.editingComponent()) return true;
    const mode = this.editMode();
    if (mode === 'equivalenceClass') {
      if (!this.isStockInventoryEnabled() || !this.editSelectedEquivalenceClass()) return true;
    } else if (mode === 'inventory') {
      if (!this.isStockInventoryEnabled() || !this.editSelectedItem()) return true;
    } else {
      if (!this.editCustomName().trim()) return true;
    }
    if (!this.editIsUnspecifiedQuantity()) {
      const qty = this.editQuantity();
      if (qty == null || qty <= 0) return true;
      const tol = this.editTolerance();
      if (this.editHasTolerance() && (tol == null || tol < 0)) return true;
    }
    return false;
  }

  confirmEditComponent(): void {
    const editing = this.editingComponent();
    const item = this.menuItem();
    if (this.isEditingComponent() || !editing || !item) return;

    const mode = this.editMode();
    if ((mode === 'equivalenceClass' || mode === 'inventory') && !this.isStockInventoryEnabled()) {
      const key = this.isStockInventoryDisabled()
        ? 'EditMenuItem_CatalogueDisabledNotice'
        : 'EditMenuItem_CatalogueUnavailableNotice';
      this.errorMessage.set(this.loc.translate(key));
      return;
    }

    const qtyPayload = buildQuantityPayload(
      this.editIsUnspecifiedQuantity(),
      this.editQuantity(),
      this.editHasTolerance(),
      this.editTolerance()
    );

    let stockComponentTo: any;
    let componentLabel: string;

    if (mode === 'equivalenceClass') {
      const eq = this.editSelectedEquivalenceClass();
      if (!eq) return;
      stockComponentTo = buildEquivalenceClassComponentPayload(eq.id, qtyPayload);
      componentLabel = eq.name;
    } else if (mode === 'inventory') {
      const stockItem = this.editSelectedItem();
      if (!stockItem) return;
      stockComponentTo = buildItemComponentPayload(stockItem.id, qtyPayload);
      componentLabel = stockItem.name;
    } else {
      const name = this.editCustomName().trim();
      if (!name) return;
      stockComponentTo = buildUnresolvedComponentPayload(name, qtyPayload);
      componentLabel = name;
    }

    const stockComponentFrom = toStockComponentPayload(editing);
    const wasResolve = this.isResolveAction();
    const originalName = editing.componentName;

    this.isEditingComponent.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService
      .replaceStockComponentOfMenuItem(this.restaurantId(), item.name, stockComponentFrom, stockComponentTo)
      .subscribe({
        next: () => {
          this.isEditingComponent.set(false);
          const msg = wasResolve
            ? this.loc.translate('EditMenuItem_MsgComponentLinked', originalName, componentLabel)
            : this.loc.translate('EditMenuItem_MsgComponentUpdated', componentLabel);
          this.successMessage.set(msg);
          this.closeEditModal();
          this.loadItem();
        },
        error: (err) => {
          this.isEditingComponent.set(false);
          this.errorMessage.set(typeof err?.error === 'string' ? err.error : err?.message || 'Error');
        },
      });
  }

  // --- Add Stock Component Modal ---

  openAddModal(): void {
    this.addMode.set(this.isStockInventoryEnabled() ? 'equivalenceClass' : 'custom');
    this.addSearchQuery.set('');
    this.addEquivalenceSearchQuery.set('');
    this.addSelectedItem.set(null);
    this.addSelectedEquivalenceClass.set(null);
    this.addCustomName.set('');
    this.addQuantity.set(100.0);
    this.addIsUnspecifiedQuantity.set(false);
    this.addHasTolerance.set(false);
    this.addTolerance.set(null);
    this.executeAddEquivalenceSearch();
    this.executeAddSearch();
    this.showAddModal.set(true);
  }

  setAddMode(mode: StockComponentModalMode): void {
    this.addMode.set(mode);
    if (mode === 'custom' && !this.addCustomName().trim()) {
      const selEq = this.addSelectedEquivalenceClass();
      const selItem = this.addSelectedItem();
      if (selEq) {
        this.addCustomName.set(selEq.name);
      } else if (selItem) {
        this.addCustomName.set(selItem.name);
      }
    } else if (mode === 'inventory') {
      if (!this.addSearchQuery().trim()) {
        this.addSearchQuery.set(this.addCustomName());
      }
      this.executeAddSearch();
    } else if (mode === 'equivalenceClass') {
      if (!this.addEquivalenceSearchQuery().trim()) {
        this.addEquivalenceSearchQuery.set(this.addCustomName());
      }
      this.executeAddEquivalenceSearch();
    }
  }

  onAddEquivalenceSearchInput(query: string): void {
    this.addEquivalenceSearchQuery.set(query ?? '');
    this.executeAddEquivalenceSearch();
  }

  clearAddEquivalenceSearch(): void {
    this.addEquivalenceSearchQuery.set('');
    this.executeAddEquivalenceSearch();
  }

  private executeAddEquivalenceSearch(): void {
    const query = this.addEquivalenceSearchQuery().trim().toLowerCase();
    const all = this.parsedEquivalenceClasses();
    const filtered = query ? all.filter((c) => c.name.toLowerCase().includes(query)) : [...all];
    const sel = this.addSelectedEquivalenceClass();
    if (sel && !filtered.some((c) => c.id === sel.id)) {
      filtered.unshift(sel);
    }
    this.addEquivalenceSearchResults.set(filtered);
  }

  onAddSearchInput(query: string): void {
    this.addSearchQuery.set(query ?? '');
    this.executeAddSearch();
  }

  clearAddSearch(): void {
    this.addSearchQuery.set('');
    this.executeAddSearch();
  }

  private executeAddSearch(): void {
    const query = this.addSearchQuery().trim().toLowerCase();
    const active = this.parsedStockItems().filter((i) => !i.deleted);
    const filtered = query
      ? active.filter(
          (i) => i.name.toLowerCase().includes(query) || (i.brand && i.brand.toLowerCase().includes(query))
        )
      : [...active];
    const sel = this.addSelectedItem();
    if (sel && !filtered.some((i) => i.id === sel.id)) {
      this.addSelectedItem.set(null);
    }
    this.addSearchResults.set(filtered);
  }

  closeAddModal(): void {
    if (this.isAddingComponent()) return;
    this.showAddModal.set(false);
    this.addSelectedItem.set(null);
    this.addSelectedEquivalenceClass.set(null);
    this.addSearchQuery.set('');
    this.addEquivalenceSearchQuery.set('');
    this.addCustomName.set('');
    this.addQuantity.set(100.0);
    this.addIsUnspecifiedQuantity.set(false);
    this.addHasTolerance.set(false);
    this.addTolerance.set(null);
    this.addSearchResults.set([]);
    this.addEquivalenceSearchResults.set([]);
  }

  isAddConfirmDisabled(): boolean {
    const mode = this.addMode();
    if (mode === 'equivalenceClass') {
      if (!this.isStockInventoryEnabled() || !this.addSelectedEquivalenceClass()) return true;
    } else if (mode === 'inventory') {
      if (!this.isStockInventoryEnabled() || !this.addSelectedItem()) return true;
    } else {
      if (!this.addCustomName().trim()) return true;
    }
    if (!this.addIsUnspecifiedQuantity()) {
      const qty = this.addQuantity();
      if (qty == null || qty <= 0) return true;
      const tol = this.addTolerance();
      if (this.addHasTolerance() && (tol == null || tol < 0)) return true;
    }
    return false;
  }

  confirmAddComponent(): void {
    const item = this.menuItem();
    if (this.isAddingComponent() || !item) return;

    const mode = this.addMode();
    if ((mode === 'equivalenceClass' || mode === 'inventory') && !this.isStockInventoryEnabled()) {
      const key = this.isStockInventoryDisabled()
        ? 'EditMenuItem_CatalogueDisabledNotice'
        : 'EditMenuItem_CatalogueUnavailableNotice';
      this.errorMessage.set(this.loc.translate(key));
      return;
    }

    const qtyPayload = buildQuantityPayload(
      this.addIsUnspecifiedQuantity(),
      this.addQuantity(),
      this.addHasTolerance(),
      this.addTolerance()
    );

    let newComponent: any;
    let componentLabel: string;

    if (mode === 'equivalenceClass') {
      const eq = this.addSelectedEquivalenceClass();
      if (!eq) return;
      newComponent = buildEquivalenceClassComponentPayload(eq.id, qtyPayload);
      componentLabel = eq.name;
    } else if (mode === 'inventory') {
      const stockItem = this.addSelectedItem();
      if (!stockItem) return;
      newComponent = buildItemComponentPayload(stockItem.id, qtyPayload);
      componentLabel = stockItem.name;
    } else {
      const name = this.addCustomName().trim();
      if (!name) return;
      newComponent = buildUnresolvedComponentPayload(name, qtyPayload);
      componentLabel = name;
    }

    this.isAddingComponent.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.restaurantService.addStockComponentToMenuItem(this.restaurantId(), item.name, newComponent).subscribe({
      next: () => {
        this.isAddingComponent.set(false);
        this.successMessage.set(this.loc.translate('EditMenuItem_MsgComponentAdded', componentLabel));
        this.closeAddModal();
        this.loadItem();
      },
      error: (err) => {
        this.isAddingComponent.set(false);
        this.errorMessage.set(typeof err?.error === 'string' ? err.error : err?.message || 'Error');
      },
    });
  }

  // --- Unbind & Remove ---

  unbindStockComponent(comp: MenuItemStockComponentViewModel): void {
    const item = this.menuItem();
    if (this.isUnbindingComponent() || !item) return;

    this.isUnbindingComponent.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const fromPayload = toStockComponentPayload(comp);
    const toPayload = toUnresolvedPayload(comp);

    this.restaurantService
      .replaceStockComponentOfMenuItem(this.restaurantId(), item.name, fromPayload, toPayload)
      .subscribe({
        next: () => {
          this.isUnbindingComponent.set(false);
          this.successMessage.set(this.loc.translate('EditMenuItem_MsgComponentUnbound', comp.componentName));
          this.loadItem();
        },
        error: (err) => {
          this.isUnbindingComponent.set(false);
          this.errorMessage.set(typeof err?.error === 'string' ? err.error : err?.message || 'Error');
        },
      });
  }

  removeComponent(comp: MenuItemStockComponentViewModel): void {
    const item = this.menuItem();
    if (this.isRemovingComponent() || !item) return;

    this.isRemovingComponent.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const payload = toStockComponentPayload(comp);

    this.restaurantService.removeStockComponentFromMenuItem(this.restaurantId(), item.name, payload).subscribe({
      next: () => {
        this.isRemovingComponent.set(false);
        this.successMessage.set(this.loc.translate('EditMenuItem_MsgComponentRemoved', comp.componentName));
        this.loadItem();
      },
      error: (err) => {
        this.isRemovingComponent.set(false);
        this.errorMessage.set(typeof err?.error === 'string' ? err.error : err?.message || 'Error');
      },
    });
  }

  navigateBack(): void {
    this.router.navigate(['/restaurantsAdmin', this.restaurantId(), 'menu']);
  }
}
