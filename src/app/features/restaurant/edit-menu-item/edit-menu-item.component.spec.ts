import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EditMenuItemComponent } from './edit-menu-item.component';
import { RestaurantService } from '../../../core/services/restaurant.service';
import { StockInventoryService } from '../../../core/services/stock-inventory.service';
import { LocalizationService } from '../../../core/services/localization.service';
import { RestaurantItem } from '../../../core/models/restaurant.models';
import { StockInventory } from '../../../core/models/stock-inventory.models';
import {
  buildEquivalenceClassComponentPayload,
  buildItemComponentPayload,
  buildQuantityPayload,
  buildUnresolvedComponentPayload,
  parseEquivalenceClasses,
  parseQuantity,
  parseStockInventoryItems,
  resolveMenuItemStockComponents,
  toStockComponentPayload,
  toUnresolvedPayload,
} from '../../../core/utils/stock-component.utils';

describe('stock-component.utils', () => {
  it('serializes IngredientQuantity payloads in FSharp.SystemTextJson Case/Fields format', () => {
    expect(buildQuantityPayload(true, null, false, null)).toEqual({ Case: 'Unspecified' });
    expect(buildQuantityPayload(false, 100, false, null)).toEqual({
      Case: 'Specified',
      Fields: [100],
    });
    expect(buildQuantityPayload(false, 100, true, 5)).toEqual({
      Case: 'SpecifiedWithTolerance',
      Fields: [100, 5],
    });
    expect(buildQuantityPayload(false, 50, true, 0)).toEqual({
      Case: 'Specified',
      Fields: [50],
    });
  });

  it('serializes MenuItemStockComponent payloads with unwrapped GUIDs', () => {
    const guid = '11111111-1111-1111-1111-111111111111';
    expect(buildUnresolvedComponentPayload('Tomato', { Case: 'Specified', Fields: [100] })).toEqual({
      Case: 'Unresolved',
      Fields: ['Tomato', { Case: 'Specified', Fields: [100] }],
    });
    expect(buildItemComponentPayload(guid, { Case: 'Specified', Fields: [50] })).toEqual({
      Case: 'Resolved',
      Fields: [{ Case: 'SpecificItem', Fields: [guid] }, { Case: 'Specified', Fields: [50] }],
    });
    expect(buildEquivalenceClassComponentPayload(guid, { Case: 'Unspecified' })).toEqual({
      Case: 'Resolved',
      Fields: [{ Case: 'EquivalenceClass', Fields: [guid] }, { Case: 'Unspecified' }],
    });
  });

  it('parses StockInventory items and equivalence classes and resolves menu item composition', () => {
    const itemId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const deletedItemId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const eqId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

    const inv: StockInventory = {
      stockInventoryItems: [
        [
          itemId,
          {
            stockInventoryItemId: itemId,
            name: { value: 'San Marzano Tomato' },
            brands: { value: 'Mutti' },
            trackingMode: { Case: 'FixedPackage', Fields: ['Can', { Case: 'Weight', Fields: [400, { Case: 'G' }] }] },
            deleted: false,
          },
        ],
        [
          deletedItemId,
          {
            stockInventoryItemId: deletedItemId,
            name: 'Old Basil',
            trackingMode: { Case: 'Discrete', Fields: ['bunches'] },
            deleted: true,
          },
        ],
      ],
      equivalenceClasses: [
        [
          eqId,
          {
            id: eqId,
            name: 'Crushed Tomatoes',
            dimension: { Case: 'Weight' },
            itemIds: [itemId, deletedItemId],
          },
        ],
      ],
    };

    const parsedItems = parseStockInventoryItems(inv);
    expect(parsedItems.length).toBe(2);
    expect(parsedItems[0]).toEqual({
      id: itemId,
      name: 'San Marzano Tomato',
      brand: 'Mutti',
      unitOfMeasureDisplay: 'G',
      deleted: false,
    });

    const parsedEq = parseEquivalenceClasses(inv, parsedItems);
    expect(parsedEq.length).toBe(1);
    expect(parsedEq[0]).toEqual({
      id: eqId,
      name: 'Crushed Tomatoes',
      dimension: 'Weight',
      itemIds: [itemId, deletedItemId],
      memberNames: ['San Marzano Tomato'],
    });

    const rawComposition = [
      { Case: 'Unresolved', Fields: ['Oregano', { Case: 'Unspecified' }] },
      { Case: 'Resolved', Fields: [{ Case: 'SpecificItem', Fields: [itemId] }, { Case: 'Specified', Fields: [120] }] },
      {
        Case: 'Resolved',
        Fields: [{ Case: 'SpecificItem', Fields: [deletedItemId] }, { Case: 'SpecifiedWithTolerance', Fields: [10, 2] }],
      },
      { Case: 'Resolved', Fields: [{ Case: 'EquivalenceClass', Fields: [eqId] }, { Case: 'Specified', Fields: [80] }] },
    ];

    const resolved = resolveMenuItemStockComponents(rawComposition, parsedItems, parsedEq, true);
    expect(resolved.length).toBe(4);
    expect(resolved[0].isUnresolved).toBe(true);
    expect(resolved[0].componentName).toBe('Oregano');
    expect(resolved[0].quantity.display).toBe('');

    expect(resolved[1].kind).toBe('item');
    expect(resolved[1].isDeleted).toBe(false);
    expect(resolved[1].componentName).toBe('San Marzano Tomato');
    expect(resolved[1].quantity.display).toBe('120');

    expect(resolved[2].kind).toBe('item');
    expect(resolved[2].isDeleted).toBe(true);
    expect(resolved[2].componentName).toBe('Old Basil');
    expect(resolved[2].quantity.display).toBe('10 ± 2');

    expect(resolved[3].kind).toBe('equivalenceClass');
    expect(resolved[3].componentName).toBe('Crushed Tomatoes');
    expect(toStockComponentPayload(resolved[3])).toEqual({
      Case: 'Resolved',
      Fields: [{ Case: 'EquivalenceClass', Fields: [eqId] }, { Case: 'Specified', Fields: [80] }],
    });
    expect(toUnresolvedPayload(resolved[3])).toEqual({
      Case: 'Unresolved',
      Fields: ['Crushed Tomatoes', { Case: 'Specified', Fields: [80] }],
    });
  });

  it('parses SpecifiedWithTolerance quantities cleanly', () => {
    const q = parseQuantity({ case: 'SpecifiedWithTolerance', fields: [250, 10] });
    expect(q).toEqual({
      isUnspecified: false,
      value: 250,
      hasTolerance: true,
      tolerance: 10,
      display: '250 ± 10',
    });
  });
});

describe('RestaurantService stock component endpoints', () => {
  let service: RestaurantService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), RestaurantService],
    });
    service = TestBed.inject(RestaurantService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('addStockComponentToMenuItem posts to /api/Catalogue/{id}/menu/stock-component/add', () => {
    const restId = '11111111-1111-1111-1111-111111111111';
    const comp = { Case: 'Unresolved', Fields: ['Basil', { Case: 'Unspecified' }] };

    service.addStockComponentToMenuItem(restId, 'Margherita', comp).subscribe();

    const req = httpMock.expectOne(`/api/Catalogue/${restId}/menu/stock-component/add`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ menuItemName: 'Margherita', stockComponent: comp });
    req.flush(null);
  });

  it('replaceStockComponentOfMenuItem posts to /api/Catalogue/{id}/menu/stock-component/replace', () => {
    const restId = '11111111-1111-1111-1111-111111111111';
    const fromComp = { Case: 'Unresolved', Fields: ['Basil', { Case: 'Unspecified' }] };
    const toComp = {
      Case: 'Resolved',
      Fields: [{ Case: 'SpecificItem', Fields: ['22222222-2222-2222-2222-222222222222'] }, { Case: 'Specified', Fields: [5] }],
    };

    service.replaceStockComponentOfMenuItem(restId, 'Margherita', fromComp, toComp).subscribe();

    const req = httpMock.expectOne(`/api/Catalogue/${restId}/menu/stock-component/replace`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      menuItemName: 'Margherita',
      stockComponentFrom: fromComp,
      stockComponentTo: toComp,
    });
    req.flush(null);
  });

  it('removeStockComponentFromMenuItem posts to /api/Catalogue/{id}/menu/stock-component/remove', () => {
    const restId = '11111111-1111-1111-1111-111111111111';
    const comp = { Case: 'Unresolved', Fields: ['Basil', { Case: 'Unspecified' }] };

    service.removeStockComponentFromMenuItem(restId, 'Margherita', comp).subscribe();

    const req = httpMock.expectOne(`/api/Catalogue/${restId}/menu/stock-component/remove`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ menuItemName: 'Margherita', stockComponent: comp });
    req.flush(null);
  });
});

describe('EditMenuItemComponent stock composition', () => {
  const restId = '11111111-1111-1111-1111-111111111111';
  const itemId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const eqId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

  let mockRestaurantService: {
    getRestaurant: ReturnType<typeof vi.fn>;
    updateMenuItemPrice: ReturnType<typeof vi.fn>;
    updateMenuItemPricePerVatDepartment: ReturnType<typeof vi.fn>;
    unsetMenuItemPricePerVatDepartment: ReturnType<typeof vi.fn>;
    updateMenuItemTranslation: ReturnType<typeof vi.fn>;
    addStockComponentToMenuItem: ReturnType<typeof vi.fn>;
    replaceStockComponentOfMenuItem: ReturnType<typeof vi.fn>;
    removeStockComponentFromMenuItem: ReturnType<typeof vi.fn>;
  };

  let mockStockInventoryService: {
    getStockInventoryByRestaurant: ReturnType<typeof vi.fn>;
  };

  const baseRestaurant: RestaurantItem = {
    restaurantId: restId,
    restaurantName: 'Trattoria Test',
    stockInventorySettings: {
      isUnavailable: false,
      isEnabledOnlyLoad: false,
      isEnabledWithAutonomousReplenishment: false,
      isEnabledWithConsumptionTracking: true,
      isDisabled: false,
      inventoryId: '99999999-9999-9999-9999-999999999999',
    },
    items: [
      {
        name: 'Margherita',
        category: 'Pizze',
        orderIndex: 0,
        description: 'Classic',
        price: 10,
        available: true,
        translations: { en: { name: 'Margherita', description: 'Classic' } },
        allergens: { en: 'Gluten' },
        composition: [
          { Case: 'Unresolved', Fields: ['Oregano', { Case: 'Unspecified' }] },
          {
            Case: 'Resolved',
            Fields: [{ Case: 'SpecificItem', Fields: [itemId] }, { Case: 'Specified', Fields: [100] }],
          },
        ],
      },
    ],
  };

  const baseInventory: StockInventory = {
    stockInventoryItems: [
      [
        itemId,
        {
          stockInventoryItemId: itemId,
          name: 'Mozzarella',
          trackingMode: { Case: 'FixedPackage', Fields: ['Pack', { Case: 'Weight', Fields: [125, { Case: 'G' }] }] },
          deleted: false,
        },
      ],
    ],
    equivalenceClasses: [
      [
        eqId,
        {
          id: eqId,
          name: 'Cheese',
          dimension: { Case: 'Weight' },
          itemIds: [itemId],
        },
      ],
    ],
  };

  beforeEach(async () => {
    mockRestaurantService = {
      getRestaurant: vi.fn().mockReturnValue(of(baseRestaurant)),
      updateMenuItemPrice: vi.fn().mockReturnValue(of(void 0)),
      updateMenuItemPricePerVatDepartment: vi.fn().mockReturnValue(of(void 0)),
      unsetMenuItemPricePerVatDepartment: vi.fn().mockReturnValue(of(void 0)),
      updateMenuItemTranslation: vi.fn().mockReturnValue(of(void 0)),
      addStockComponentToMenuItem: vi.fn().mockReturnValue(of(void 0)),
      replaceStockComponentOfMenuItem: vi.fn().mockReturnValue(of(void 0)),
      removeStockComponentFromMenuItem: vi.fn().mockReturnValue(of(void 0)),
    };

    mockStockInventoryService = {
      getStockInventoryByRestaurant: vi.fn().mockReturnValue(of(baseInventory)),
    };

    await TestBed.configureTestingModule({
      imports: [EditMenuItemComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                restaurantId: restId,
                categoryParam: 'Pizze',
                index: '0',
              }),
            },
          },
        },
        { provide: RestaurantService, useValue: mockRestaurantService },
        { provide: StockInventoryService, useValue: mockStockInventoryService },
        {
          provide: LocalizationService,
          useValue: {
            translate: (key: string, ...args: any[]) => (args.length ? `${key}:${args.join(',')}` : key),
            currentLang: () => 'en',
          },
        },
      ],
    })
      .overrideComponent(EditMenuItemComponent, {
        set: {
          // Avoid pulling in MainLayoutComponent dependencies (AuthService, HttpClient, etc.) in unit test
          template: `<div>
            <span class="comp-count">{{ componentDetails().length }}</span>
            @for (c of componentDetails(); track $index) {
              <div class="comp-row">{{ c.componentName }}|{{ c.quantity.display }}|{{ c.isUnresolved }}</div>
            }
          </div>`,
        },
      })
      .compileComponents();
  });

  it('loads stock components from menuItem.composition and resolves against inventory', () => {
    const fixture = TestBed.createComponent(EditMenuItemComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.componentDetails().length).toBe(2);
    expect(comp.componentDetails()[0].componentName).toBe('Oregano');
    expect(comp.componentDetails()[0].isUnresolved).toBe(true);
    expect(comp.componentDetails()[1].componentName).toBe('Mozzarella');
    expect(comp.componentDetails()[1].quantity.display).toBe('100');

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Oregano||true');
    expect(el.textContent).toContain('Mozzarella|100|false');
  });

  it('adds a new custom stock component via RestaurantService', () => {
    const fixture = TestBed.createComponent(EditMenuItemComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    comp.openAddModal();
    expect(comp.showAddModal()).toBe(true);
    expect(comp.addMode()).toBe('equivalenceClass');

    comp.setAddMode('custom');
    comp.addCustomName.set('Fresh Basil');
    comp.addIsUnspecifiedQuantity.set(false);
    comp.addQuantity.set(5);
    comp.addHasTolerance.set(true);
    comp.addTolerance.set(1);

    comp.confirmAddComponent();

    expect(mockRestaurantService.addStockComponentToMenuItem).toHaveBeenCalledWith(restId, 'Margherita', {
      Case: 'Unresolved',
      Fields: ['Fresh Basil', { Case: 'SpecifiedWithTolerance', Fields: [5, 1] }],
    });
    expect(comp.showAddModal()).toBe(false);
  });

  it('resolves an unresolved component to an EquivalenceClass via replaceStockComponentOfMenuItem', () => {
    const fixture = TestBed.createComponent(EditMenuItemComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    const unresolved = comp.componentDetails()[0];
    comp.startResolveComponent(unresolved);
    expect(comp.showEditModal()).toBe(true);
    expect(comp.isResolveAction()).toBe(true);

    const eqClass = comp.parsedEquivalenceClasses()[0];
    comp.editSelectedEquivalenceClass.set(eqClass);
    comp.editIsUnspecifiedQuantity.set(false);
    comp.editQuantity.set(80);
    comp.confirmEditComponent();

    expect(mockRestaurantService.replaceStockComponentOfMenuItem).toHaveBeenCalledWith(
      restId,
      'Margherita',
      { Case: 'Unresolved', Fields: ['Oregano', { Case: 'Unspecified' }] },
      { Case: 'Resolved', Fields: [{ Case: 'EquivalenceClass', Fields: [eqId] }, { Case: 'Specified', Fields: [80] }] }
    );
    expect(comp.showEditModal()).toBe(false);
  });

  it('unbinds and removes stock components via RestaurantService', () => {
    const fixture = TestBed.createComponent(EditMenuItemComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    const resolvedItem = comp.componentDetails()[1];
    comp.unbindStockComponent(resolvedItem);

    expect(mockRestaurantService.replaceStockComponentOfMenuItem).toHaveBeenCalledWith(
      restId,
      'Margherita',
      { Case: 'Resolved', Fields: [{ Case: 'SpecificItem', Fields: [itemId] }, { Case: 'Specified', Fields: [100] }] },
      { Case: 'Unresolved', Fields: ['Mozzarella', { Case: 'Specified', Fields: [100] }] }
    );

    comp.removeComponent(resolvedItem);
    expect(mockRestaurantService.removeStockComponentFromMenuItem).toHaveBeenCalledWith(restId, 'Margherita', {
      Case: 'Resolved',
      Fields: [{ Case: 'SpecificItem', Fields: [itemId] }, { Case: 'Specified', Fields: [100] }],
    });
  });

  it('adds, saves, and removes extra VAT department prices via RestaurantService', () => {
    const restWithExtraPrices: RestaurantItem = {
      ...baseRestaurant,
      vatDepartmentCodeAndRates: [
        { code: 'Rep1', rate: 10 },
        { code: 'Rep2', rate: 4 },
      ],
      items: [
        {
          ...baseRestaurant.items![0],
          pricesPerVatDepartments: { Rep1: 10, Rep2: 11.5 },
        },
      ],
    };
    mockRestaurantService.getRestaurant.mockReturnValue(of(restWithExtraPrices));

    const fixture = TestBed.createComponent(EditMenuItemComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    expect(comp.extraDepartmentEntries()).toEqual([{ code: 'Rep2', price: 11.5 }]);
    expect(comp.availableExtraDepartments()).toEqual(['Rep3', 'Rep4', 'Rep5']);
    expect(comp.selectedNewDepartment()).toBe('Rep3');
    expect(comp.formatDepartmentLabel('Rep2')).toBe('Rep2 (4%)');

    comp.newDepartmentPrice.set(12.25);
    comp.addDepartmentPrice();
    expect(mockRestaurantService.updateMenuItemPricePerVatDepartment).toHaveBeenCalledWith(
      restId,
      'Pizze',
      0,
      'Rep3',
      12.25
    );

    comp.updateExtraDepartmentPriceInput('Rep2', 13);
    comp.saveDepartmentPrice('Rep2');
    expect(mockRestaurantService.updateMenuItemPricePerVatDepartment).toHaveBeenCalledWith(
      restId,
      'Pizze',
      0,
      'Rep2',
      13
    );

    comp.removeDepartmentPrice('Rep1');
    expect(mockRestaurantService.unsetMenuItemPricePerVatDepartment).not.toHaveBeenCalled();

    comp.removeDepartmentPrice('Rep2');
    expect(mockRestaurantService.unsetMenuItemPricePerVatDepartment).toHaveBeenCalledWith(restId, 'Pizze', 0, 'Rep2');
  });
});
