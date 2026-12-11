import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCurrency,
  formatShortCurrency,
  sanitizeAmountInput,
  toDateKey,
} from './format.ts';

test('formatCurrency formats INR amounts cleanly', () => {
  assert.equal(formatCurrency(0), '₹0');
  assert.equal(formatCurrency(18450), '₹18,450');
  assert.equal(formatCurrency(150.6), '₹151');
});

test('formatShortCurrency compacts thousands and lakhs', () => {
  assert.equal(formatShortCurrency(0), '₹0');
  assert.equal(formatShortCurrency(840), '₹840');
  assert.equal(formatShortCurrency(1500), '₹1.5k');
  assert.equal(formatShortCurrency(120000), '₹1.2L');
});

test('sanitizeAmountInput strips invalid characters and extra decimals', () => {
  assert.equal(sanitizeAmountInput('150'), '150');
  assert.equal(sanitizeAmountInput('-150abc'), '150');
  assert.equal(sanitizeAmountInput('12.345'), '12.34');
  assert.equal(sanitizeAmountInput('12..3.4'), '12.34');
});

test('toDateKey formats YYYY-MM-DD', () => {
  assert.equal(toDateKey(new Date(2026, 11, 11)), '2026-12-11');
  assert.equal(toDateKey(new Date(2026, 0, 5)), '2026-01-05');
});
