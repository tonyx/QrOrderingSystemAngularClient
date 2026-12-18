import {
  DEFAULT_MAX_NUM_DEPARTMENTS_AND_VAT_CODE,
  formatDepartmentLabel,
  getAvailableExtraDepartments,
  getExtraDepartmentEntries,
  getMaxNumDepartmentsAndVatCode,
  getOrdinaryPriceFromVatMap,
  parseDepartmentOrder,
  parsePricesPerVatDepartments,
} from './vat-department.utils';

describe('vat-department.utils', () => {
  it('returns configured maxNumDepartmentsAndVatCode', () => {
    expect(getMaxNumDepartmentsAndVatCode()).toBe(DEFAULT_MAX_NUM_DEPARTMENTS_AND_VAT_CODE);
  });

  it('parses PricesPerVatDepartments from plain object, tuple array, and key/value object array', () => {
    expect(parsePricesPerVatDepartments({ Rep1: 10, Rep2: '12.5' })).toEqual({
      Rep1: 10,
      Rep2: 12.5,
    });

    expect(
      parsePricesPerVatDepartments([
        [{ Value: 'Rep1' }, 8.5],
        ['Rep3', 9],
      ])
    ).toEqual({
      Rep1: 8.5,
      Rep3: 9,
    });

    expect(
      parsePricesPerVatDepartments([
        { Key: { fields: ['Rep2'] }, Value: 14 },
        { key: 'Rep4', value: 15.5 },
      ])
    ).toEqual({
      Rep2: 14,
      Rep4: 15.5,
    });
  });

  it('extracts ONLY Rep1 as ordinary price', () => {
    expect(getOrdinaryPriceFromVatMap({ Rep2: 12, Rep3: 15 })).toBeNull();
    expect(getOrdinaryPriceFromVatMap({ rep1: 9.5, Rep2: 12 })).toBe(9.5);
    expect(getOrdinaryPriceFromVatMap(null)).toBeNull();
  });

  it('parses department order and sorts extra department entries naturally', () => {
    expect(parseDepartmentOrder('Rep2')).toBe(2);
    expect(parseDepartmentOrder('rep10')).toBe(10);
    expect(parseDepartmentOrder('Custom')).toBe(Number.MAX_SAFE_INTEGER);

    expect(
      getExtraDepartmentEntries({
        Rep10: 20,
        Rep1: 10,
        Rep2: 12,
        Alpha: 99,
        Rep3: 14,
      })
    ).toEqual([
      { code: 'Rep2', price: 12 },
      { code: 'Rep3', price: 14 },
      { code: 'Rep10', price: 20 },
      { code: 'Alpha', price: 99 },
    ]);
  });

  it('computes available extra departments up to maxNum', () => {
    expect(getAvailableExtraDepartments(['Rep1', 'rep2', 'Rep4'], 5)).toEqual(['Rep3', 'Rep5']);
    expect(getAvailableExtraDepartments(['Rep1', 'Rep2', 'Rep3', 'Rep4', 'Rep5'], 5)).toEqual([]);
    expect(getAvailableExtraDepartments(['Rep1'], 1)).toEqual([]);
  });

  it('formats department label with configured rate when present', () => {
    const depts = [
      { code: 'Rep1', rate: 10 },
      { code: 'Rep2', rate: 4 },
    ];
    expect(formatDepartmentLabel('rep2', depts)).toBe('rep2 (4%)');
    expect(formatDepartmentLabel('Rep3', depts)).toBe('Rep3');
  });
});
