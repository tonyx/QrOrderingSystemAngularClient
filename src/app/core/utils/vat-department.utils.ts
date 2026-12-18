import { environment } from '../../../environments/environment';
import { VatDepartmentCodeAndRate } from '../models/restaurant.models';

export const DEFAULT_MAX_NUM_DEPARTMENTS_AND_VAT_CODE = 5;

/**
 * Reads the configured maximum number of VAT departments from environment,
 * falling back to DEFAULT_MAX_NUM_DEPARTMENTS_AND_VAT_CODE when unset or invalid.
 */
export function getMaxNumDepartmentsAndVatCode(): number {
  const raw = (environment as { maxNumDepartmentsAndVatCode?: unknown }).maxNumDepartmentsAndVatCode;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_MAX_NUM_DEPARTMENTS_AND_VAT_CODE;
}

function unwrapVatDepartmentKey(rawKey: unknown): string {
  if (typeof rawKey === 'string') return rawKey.trim();
  if (rawKey && typeof rawKey === 'object') {
    const obj = rawKey as { value?: unknown; Value?: unknown; fields?: unknown[] };
    const candidate = obj.value ?? obj.Value ?? obj.fields?.[0];
    if (typeof candidate === 'string') return candidate.trim();
  }
  return '';
}

/**
 * Normalizes an F# Map<VatDepartmentCode, double> from plain objects,
 * [key, value] tuple arrays, or { key/Key, value/Value } entry arrays.
 */
export function parsePricesPerVatDepartments(raw: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (!raw) return result;

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (Array.isArray(entry) && entry.length >= 2) {
        const key = unwrapVatDepartmentKey(entry[0]);
        const num = Number(entry[1]);
        if (key && Number.isFinite(num)) {
          result[key] = num;
        }
      } else if (entry && typeof entry === 'object') {
        const obj = entry as { key?: unknown; Key?: unknown; value?: unknown; Value?: unknown };
        const key = unwrapVatDepartmentKey(obj.key ?? obj.Key);
        const num = Number(obj.value ?? obj.Value);
        if (key && Number.isFinite(num)) {
          result[key] = num;
        }
      }
    }
    return result;
  }

  if (typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const key = k.trim();
      const num = Number(v);
      if (key && Number.isFinite(num)) {
        result[key] = num;
      }
    }
  }

  return result;
}

/**
 * Returns ONLY the Rep1 (case-insensitive) price from a VAT department price map, or null.
 */
export function getOrdinaryPriceFromVatMap(prices: Record<string, number> | null | undefined): number | null {
  if (!prices) return null;
  for (const [key, val] of Object.entries(prices)) {
    if (key.trim().toLowerCase() === 'rep1' && typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

/**
 * Parses the numeric suffix of a `Rep<N>` department code for natural sorting.
 */
export function parseDepartmentOrder(depCode: string): number {
  const trimmed = (depCode || '').trim();
  if (trimmed.toLowerCase().startsWith('rep')) {
    const num = Number.parseInt(trimmed.slice(3), 10);
    if (Number.isFinite(num)) return num;
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Returns non-Rep1 department prices sorted by Rep number then alphabetically.
 */
export function getExtraDepartmentEntries(
  prices: Record<string, number> | null | undefined
): Array<{ code: string; price: number }> {
  if (!prices) return [];

  return Object.entries(prices)
    .filter(([code, price]) => {
      const trimmed = code.trim();
      return trimmed.length > 0 && trimmed.toLowerCase() !== 'rep1' && typeof price === 'number' && Number.isFinite(price);
    })
    .map(([code, price]) => ({ code: code.trim(), price }))
    .sort((a, b) => {
      const orderDiff = parseDepartmentOrder(a.code) - parseDepartmentOrder(b.code);
      if (orderDiff !== 0) return orderDiff;
      return a.code.localeCompare(b.code, undefined, { sensitivity: 'base' });
    });
}

/**
 * Returns available extra VAT departments (Rep2..Rep{maxNum}) not yet present in existingCodes.
 */
export function getAvailableExtraDepartments(
  existingCodes: Iterable<string>,
  maxNum = getMaxNumDepartmentsAndVatCode()
): string[] {
  if (maxNum < 2) return [];

  const assigned = new Set<string>();
  for (const code of existingCodes) {
    if (code && code.trim()) {
      assigned.add(code.trim().toLowerCase());
    }
  }

  const available: string[] = [];
  for (let i = 2; i <= maxNum; i++) {
    const depCode = `Rep${i}`;
    if (!assigned.has(depCode.toLowerCase())) {
      available.push(depCode);
    }
  }
  return available;
}

/**
 * Formats a VAT department code with its configured rate (e.g. `Rep2 (4%)`) when available.
 */
export function formatDepartmentLabel(
  depCode: string,
  vatDepartments?: VatDepartmentCodeAndRate[] | null
): string {
  const configured = (vatDepartments || []).find(
    (v) => v.code.trim().toLowerCase() === depCode.trim().toLowerCase()
  );
  return configured ? `${depCode} (${configured.rate}%)` : depCode;
}
