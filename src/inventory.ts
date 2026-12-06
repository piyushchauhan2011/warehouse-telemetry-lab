export type InventoryAction = 'receive' | 'pick';

type StockResult =
  | { ok: true; stock: number; quantity: number }
  | { ok: false; reason: 'invalid-quantity' | 'insufficient-stock' | 'overflow' };

export function stockAfter(action: InventoryAction, stock: number, input: string): StockResult {
  const digits = input.trim();
  const quantity = Number(digits);
  if (!/^\d+$/.test(digits) || !Number.isSafeInteger(quantity) || quantity < 1) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  if (action === 'pick' && quantity > stock) {
    return { ok: false, reason: 'insufficient-stock' };
  }
  const next = action === 'receive' ? stock + quantity : stock - quantity;
  if (!Number.isSafeInteger(next)) return { ok: false, reason: 'overflow' };
  return { ok: true, stock: next, quantity };
}
