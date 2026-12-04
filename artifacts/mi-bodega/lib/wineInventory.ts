import type { Wine, WineFormData } from './wineData';

export const STORAGE_LOCATIONS = [
  'Nevera de vinos',
  ...Array.from({ length: 7 }, (_, index) => `Botellero - Estante ${index + 1}`),
  'Botellero Premium',
];

export const EXCEL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const INVENTORY_WINE_TYPES = ['tinto', 'blanco', 'rosado', 'espumoso', 'generoso', 'dulce', 'orange', 'otro'] as const;

export type WineInventory = {
  quantity: number;
  storage: string;
  importKey?: string;
  reference?: string;
  purchaseDate?: string;
  pricePerBottle?: number;
  aging?: string;
  profile?: string;
  pairing?: string;
  service?: string;
  drinkingWindow?: string;
  photoFiles?: string;
  referencePhotoUrl?: string;
  remarks?: string;
};

export function normalizeInventoryText(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
}

export type WineIdentity = {
  name: string;
  winery: string;
  vintage: string;
  volume: string;
  inventory?: WineInventory;
};

export type InventoryCandidate = Pick<WineFormData, 'name' | 'winery' | 'vintage' | 'type' | 'country' | 'region' | 'denomination' | 'grapes' | 'alcohol' | 'volume'> & {
  inventory: WineInventory;
};

export function sameInventoryWine(wine: WineIdentity, other: WineIdentity) {
  const normalize = normalizeInventoryText;
  const compatible = (a: string, b: string) => !a || !b || a === b;
  const volume = (raw: string) => {
    const normalized = normalize(raw).replace(/\s/g, '').replace(',', '.');
    const match = /^(\d+(?:\.\d+)?)(ml|cl|l)?$/.exec(normalized);
    return match ? String(Number(match[1]) * (match[2] === 'l' ? 1000 : match[2] === 'cl' ? 10 : 1)) : normalized;
  };
  return normalize(wine.name) === normalize(other.name) &&
    compatible(normalize(wine.winery), normalize(other.winery)) &&
    compatible(normalize(wine.vintage), normalize(other.vintage)) &&
    compatible(volume(wine.volume), volume(other.volume));
}

export function findInventoryDuplicate<T extends InventoryCandidate>(wine: InventoryCandidate, others: readonly T[]) {
  return others.find(other => sameInventoryWine(wine, other) &&
    normalizeInventoryText(wine.inventory.storage) === normalizeInventoryText(other.inventory.storage),
  );
}

export function hasInventoryLot(candidate: InventoryCandidate, wines: readonly Wine[]) {
  const { importKey, storage } = candidate.inventory;
  return wines.some(wine =>
    (importKey && wine.excelLots?.some(lot => lot.importKey === importKey)) ||
    (sameInventoryWine(candidate, wine) && wine.stock.some(entry => normalizeInventoryText(entry.location) === normalizeInventoryText(storage))),
  );
}
