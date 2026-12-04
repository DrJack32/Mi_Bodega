import { createStock, normalizeWineRecord, type Wine } from './wineData';
import { hasInventoryLot, sameInventoryWine, type InventoryCandidate } from './wineInventory';

export function addExcelLots(wines: readonly Wine[], rows: readonly InventoryCandidate[]) {
  const existing = [...wines];
  const added: Wine[] = [];
  const locations: string[] = [];
  for (const row of rows) {
    const current = [...added, ...existing];
    if (hasInventoryLot(row, current)) continue;
    const matches = current.filter(wine => sameInventoryWine(row, wine));
    const { inventory, ...fields } = row;
    const stock = createStock({ location: inventory.storage, quantity: inventory.quantity, price: inventory.pricePerBottle?.toFixed(2) ?? '' });
    if (matches.length === 1) {
      const wine = matches[0];
      const target = added.includes(wine) ? added : existing;
      target[target.indexOf(wine)] = { ...wine, stock: [...wine.stock, stock], excelLots: [...(wine.excelLots ?? []), inventory] };
    } else {
      added.push(normalizeWineRecord({ ...fields, tastings: [], stock: [stock], excelLots: [inventory] }));
    }
    locations.push(stock.location);
  }
  return { wines: [...added, ...existing], locations, count: locations.length };
}
