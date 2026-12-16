import { StockInventory } from '../models/stock-inventory.models';

export interface ParsedQuantity {
  isUnspecified: boolean;
  value: number | null;
  hasTolerance: boolean;
  tolerance: number | null;
  display: string;
}

export interface ParsedStockItem {
  id: string;
  name: string;
  brand: string | null;
  unitOfMeasureDisplay: string;
  deleted: boolean;
}

export interface ParsedEquivalenceClass {
  id: string;
  name: string;
  dimension: string;
  itemIds: string[];
  memberNames: string[];
}

export interface MenuItemStockComponentViewModel {
  kind: 'unresolved' | 'item' | 'equivalenceClass';
  isUnresolved: boolean;
  isDeleted: boolean;
  componentName: string;
  resolvedItemId?: string;
  resolvedEquivalenceClassId?: string;
  quantity: ParsedQuantity;
}

function unwrapString(val: any, fallback = ''): string {
  if (val == null) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    const inner = val.fields?.[0] ?? val.Fields?.[0] ?? val.value ?? val.Value;
    if (typeof inner === 'string') return inner;
  }
  return fallback;
}

function unwrapOptionalString(val: any): string | null {
  if (val == null) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    const caseName = val.case || val.Case;
    if (caseName === 'None') return null;
    const inner = val.fields?.[0] ?? val.Fields?.[0] ?? val.value ?? val.Value;
    if (typeof inner === 'string') return inner;
  }
  return null;
}

function unwrapCaseName(val: any): string {
  if (val == null) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object') return String(val.case || val.Case || '');
  return '';
}

function extractMeasureUnitDisplay(measure: any): string {
  if (!measure || typeof measure !== 'object') return 'Units';
  const mCase = measure.case || measure.Case;
  const fields = measure.fields || measure.Fields || [];

  if (mCase === 'Volume') {
    const unit = unwrapCaseName(fields[1]);
    switch (unit) {
      case 'Lt':
        return 'Lt';
      case 'Ml':
        return 'Ml';
      case 'Cl':
        return 'cl';
      case 'Dl':
        return 'dl';
      case 'FlOz':
        return 'fl oz';
      default:
        return unit || 'Lt';
    }
  }

  if (mCase === 'Weight') {
    const unit = unwrapCaseName(fields[1]);
    switch (unit) {
      case 'Kg':
        return 'Kg';
      case 'G':
        return 'G';
      case 'Oz':
        return 'Oz';
      case 'Lbs':
        return 'Lbs';
      default:
        return unit || 'Kg';
    }
  }

  if (mCase === 'Count') {
    return 'Units';
  }

  return 'Units';
}

function extractUnitOfMeasureDisplay(trackingMode: any): string {
  if (!trackingMode) return 'Units';
  const modeCase = trackingMode.case || trackingMode.Case || (typeof trackingMode === 'string' ? trackingMode : '');
  const fields = trackingMode.fields || trackingMode.Fields || [];

  if (modeCase === 'FixedPackage' || modeCase === 'VariableWeight') {
    return extractMeasureUnitDisplay(fields[1]);
  }

  if (modeCase === 'Discrete') {
    const unitName = typeof fields[0] === 'string' ? fields[0].trim() : '';
    return unitName || 'Units';
  }

  return 'Units';
}

/**
 * Parses `StockInventory.stockInventoryItems` (either F# Map array-of-pairs or dictionary object)
 * into flat `ParsedStockItem` rows.
 */
export function parseStockInventoryItems(inv: StockInventory | null): ParsedStockItem[] {
  if (!inv) return [];
  const itemsMap = inv.stockInventoryItems ?? inv.StockInventoryItems;
  if (!itemsMap) return [];

  const entries: Array<[string | null, any]> = Array.isArray(itemsMap)
    ? itemsMap.map((pair: any) => [
        Array.isArray(pair) ? unwrapString(pair[0], '') : null,
        Array.isArray(pair) ? pair[1] : pair,
      ])
    : Object.entries(itemsMap);

  const items: ParsedStockItem[] = [];
  for (const [keyId, rawItem] of entries) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const rawId = rawItem.stockInventoryItemId ?? rawItem.StockInventoryItemId;
    const id = unwrapString(rawId, '') || keyId || '';
    if (!id) continue;

    const name = unwrapString(rawItem.name ?? rawItem.Name, 'Unnamed');
    const brand = unwrapOptionalString(rawItem.brands ?? rawItem.Brands);
    const trackingMode = rawItem.trackingMode ?? rawItem.TrackingMode;
    const unitOfMeasureDisplay = extractUnitOfMeasureDisplay(trackingMode);
    const deleted = Boolean(rawItem.deleted ?? rawItem.Deleted ?? false);

    items.push({
      id,
      name,
      brand,
      unitOfMeasureDisplay,
      deleted,
    });
  }

  return items;
}

/**
 * Parses `StockInventory.equivalenceClasses` into flat `ParsedEquivalenceClass` records,
 * resolving member item names from non-deleted stock items.
 */
export function parseEquivalenceClasses(
  inv: StockInventory | null,
  items: ParsedStockItem[]
): ParsedEquivalenceClass[] {
  if (!inv) return [];
  const eqMap = inv.equivalenceClasses ?? inv.EquivalenceClasses;
  if (!eqMap) return [];

  const itemById = new Map<string, ParsedStockItem>();
  for (const item of items) {
    itemById.set(item.id.toLowerCase(), item);
  }

  const entries: Array<[string | null, any]> = Array.isArray(eqMap)
    ? eqMap.map((pair: any) => [
        Array.isArray(pair) ? unwrapString(pair[0], '') : null,
        Array.isArray(pair) ? pair[1] : pair,
      ])
    : Object.entries(eqMap);

  const classes: ParsedEquivalenceClass[] = [];
  for (const [keyId, rawEq] of entries) {
    if (!rawEq || typeof rawEq !== 'object') continue;
    const id = unwrapString(rawEq.id ?? rawEq.Id, '') || keyId || '';
    if (!id) continue;

    const name = unwrapString(rawEq.name ?? rawEq.Name, 'Class');
    const rawDim = rawEq.dimension ?? rawEq.Dimension;
    const dimension = unwrapCaseName(rawDim) || 'Unknown';
    const rawItemIds = rawEq.itemIds ?? rawEq.ItemIds ?? [];
    const itemIds: string[] = Array.isArray(rawItemIds)
      ? rawItemIds.map((x: any) => unwrapString(x, '')).filter((x: string) => x.length > 0)
      : [];

    const memberNames: string[] = [];
    for (const itemId of itemIds) {
      const found = itemById.get(itemId.toLowerCase());
      if (found && !found.deleted) {
        memberNames.push(found.name);
      }
    }

    classes.push({
      id,
      name,
      dimension,
      itemIds,
      memberNames,
    });
  }

  return classes.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Parses an F# `IngredientQuantity` DU (`Unspecified`, `Specified`, `SpecifiedWithTolerance`).
 */
export function parseQuantity(rawQty: any): ParsedQuantity {
  if (!rawQty || typeof rawQty !== 'object') {
    return { isUnspecified: true, value: null, hasTolerance: false, tolerance: null, display: '' };
  }

  const caseName = rawQty.case || rawQty.Case || '';
  const fields = rawQty.fields || rawQty.Fields || [];

  if (caseName === 'Specified' && Array.isArray(fields) && fields.length >= 1) {
    const val = Number(fields[0]);
    if (!Number.isNaN(val)) {
      return {
        isUnspecified: false,
        value: val,
        hasTolerance: false,
        tolerance: null,
        display: `${val}`,
      };
    }
  }

  if (caseName === 'SpecifiedWithTolerance' && Array.isArray(fields) && fields.length >= 2) {
    const val = Number(fields[0]);
    const tol = Number(fields[1]);
    if (!Number.isNaN(val) && !Number.isNaN(tol)) {
      return {
        isUnspecified: false,
        value: val,
        hasTolerance: true,
        tolerance: tol,
        display: `${val} ± ${tol}`,
      };
    }
  }

  return { isUnspecified: true, value: null, hasTolerance: false, tolerance: null, display: '' };
}

/**
 * Serializes quantity inputs into the exact `FSharp.SystemTextJson` `IngredientQuantity` DU wire format.
 */
export function buildQuantityPayload(
  isUnspecified: boolean,
  value: number | null,
  hasTolerance: boolean,
  tolerance: number | null
): any {
  if (isUnspecified) {
    return { Case: 'Unspecified' };
  }
  const qty = value != null && !Number.isNaN(Number(value)) ? Number(value) : 1.0;
  if (hasTolerance && tolerance != null && !Number.isNaN(Number(tolerance)) && Number(tolerance) > 0) {
    return { Case: 'SpecifiedWithTolerance', Fields: [qty, Number(tolerance)] };
  }
  return { Case: 'Specified', Fields: [qty] };
}

export function buildUnresolvedComponentPayload(name: string, quantityPayload: any): any {
  return {
    Case: 'Unresolved',
    Fields: [name, quantityPayload],
  };
}

export function buildItemComponentPayload(itemId: string, quantityPayload: any): any {
  return {
    Case: 'Resolved',
    Fields: [{ Case: 'SpecificItem', Fields: [itemId] }, quantityPayload],
  };
}

export function buildEquivalenceClassComponentPayload(classId: string, quantityPayload: any): any {
  return {
    Case: 'Resolved',
    Fields: [{ Case: 'EquivalenceClass', Fields: [classId] }, quantityPayload],
  };
}

export function toStockComponentPayload(vm: MenuItemStockComponentViewModel): any {
  const qtyPayload = buildQuantityPayload(
    vm.quantity.isUnspecified,
    vm.quantity.value,
    vm.quantity.hasTolerance,
    vm.quantity.tolerance
  );

  if (vm.kind === 'equivalenceClass' && vm.resolvedEquivalenceClassId) {
    return buildEquivalenceClassComponentPayload(vm.resolvedEquivalenceClassId, qtyPayload);
  }
  if (vm.kind === 'item' && vm.resolvedItemId) {
    return buildItemComponentPayload(vm.resolvedItemId, qtyPayload);
  }
  return buildUnresolvedComponentPayload(vm.componentName, qtyPayload);
}

export function toUnresolvedPayload(vm: MenuItemStockComponentViewModel): any {
  const qtyPayload = buildQuantityPayload(
    vm.quantity.isUnspecified,
    vm.quantity.value,
    vm.quantity.hasTolerance,
    vm.quantity.tolerance
  );
  return buildUnresolvedComponentPayload(vm.componentName, qtyPayload);
}

/**
 * Resolves a menu item's raw `composition` array against the restaurant's parsed stock items
 * and equivalence classes for display in the Stock Components table.
 */
export function resolveMenuItemStockComponents(
  rawComposition: any[] | undefined,
  items: ParsedStockItem[],
  eqClasses: ParsedEquivalenceClass[],
  hasInventory: boolean
): MenuItemStockComponentViewModel[] {
  if (!Array.isArray(rawComposition)) return [];

  const itemById = new Map<string, ParsedStockItem>();
  for (const item of items) {
    itemById.set(item.id.toLowerCase(), item);
  }

  const eqById = new Map<string, ParsedEquivalenceClass>();
  for (const eq of eqClasses) {
    eqById.set(eq.id.toLowerCase(), eq);
  }

  const result: MenuItemStockComponentViewModel[] = [];

  for (const comp of rawComposition) {
    if (!comp || typeof comp !== 'object') continue;
    const caseName = comp.case || comp.Case;
    const fields = comp.fields || comp.Fields || [];

    if (caseName === 'Unresolved') {
      const name = unwrapString(fields[0], '');
      const quantity = parseQuantity(fields[1]);
      result.push({
        kind: 'unresolved',
        isUnresolved: true,
        isDeleted: false,
        componentName: name,
        quantity,
      });
    } else if (caseName === 'Resolved') {
      const target = fields[0];
      const quantity = parseQuantity(fields[1]);
      const targetCase = target?.case || target?.Case || '';
      const targetFields = target?.fields || target?.Fields || [];
      const targetId = unwrapString(targetFields[0], '');

      if (targetCase === 'EquivalenceClass') {
        const eq = eqById.get(targetId.toLowerCase());
        const fallbackName = targetId ? `Class ${targetId.slice(0, 8)}` : 'Class';
        result.push({
          kind: 'equivalenceClass',
          isUnresolved: false,
          isDeleted: false,
          componentName: eq?.name || fallbackName,
          resolvedEquivalenceClassId: targetId,
          quantity,
        });
      } else if (targetCase === 'SpecificItem') {
        const item = hasInventory ? itemById.get(targetId.toLowerCase()) : undefined;
        if (item && !item.deleted) {
          result.push({
            kind: 'item',
            isUnresolved: false,
            isDeleted: false,
            componentName: item.name,
            resolvedItemId: targetId,
            quantity,
          });
        } else {
          result.push({
            kind: 'item',
            isUnresolved: false,
            isDeleted: true,
            componentName: item?.name || 'Unknown',
            resolvedItemId: targetId,
            quantity,
          });
        }
      }
    }
  }

  return result;
}
