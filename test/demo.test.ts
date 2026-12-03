import { describe, expect, test } from 'bun:test';
import {
  demoCatalog,
  demoHistory,
  demoPaymentStatus,
  demoPulsa,
  demoQrisOrder,
  demoQuote,
} from '../functions/lib/demo.ts';

describe('demo mode', () => {
  test('offers both QRIS and pulsa for an affordable package', () => {
    const quote = demoQuote('UNL40K28D5G_CLM');
    expect(quote.total).toBe(40000);
    expect(quote.methods.map((method) => method.id)).toEqual(['pulsa', 'qris']);
    expect(quote.methods.every((method) => method.enabled)).toBe(true);
  });

  test('keeps pulsa selectable when the demo balance is too low', () => {
    const quote = demoQuote('UNL75K28D5G_CL_QB');
    expect(quote.methods.find((method) => method.id === 'pulsa')?.enabled).toBe(true);
    expect(quote.methods.find((method) => method.id === 'qris')?.enabled).toBe(true);
  });

  test('keeps the demo catalogue and history honest', () => {
    const catalog = demoCatalog();
    expect(catalog.packages.length).toBeGreaterThan(5);
    expect(catalog.packages.some((item) => item.code === 'UNL40K28D5G_CLM')).toBe(true);
    expect(demoHistory().demo).toBe(true);
  });

  test('simulates a successful and a failed pulsa debit', () => {
    expect(demoPulsa(40000).status).toBe('success');
    expect(demoPulsa(40000).remainingBalance).toBe(10000);
    expect(demoPulsa(75000).status).toBe('failed');
  });

  test('moves a demo QRIS order from pending to paid with age', () => {
    const fresh = demoQrisOrder(40000);
    expect(demoPaymentStatus(fresh.reference)).toBe('pending');
    const old = `DEMO-${(Date.now() - 20_000).toString(36)}-TEST`;
    expect(demoPaymentStatus(old)).toBe('paid');
    const expired = `DEMO-${(Date.now() - 16 * 60 * 1000).toString(36)}-TEST`;
    expect(demoPaymentStatus(expired)).toBe('expired');
  });
});
