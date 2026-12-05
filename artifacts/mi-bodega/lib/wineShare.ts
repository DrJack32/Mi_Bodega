import { formatDenomination } from './wineCatalog';
import type { Wine } from './wineData';

type ShareableWine = Pick<Wine, 'name' | 'winery' | 'vintage' | 'type' | 'denomination' | 'grapes' | 'alcohol' | 'photos' | 'agingCategory' | 'agingMonths'> & {
  excelLots?: readonly { aging?: string }[];
};

const TYPE_LABELS: Partial<Record<Wine['type'], string>> = {
  tinto: 'Tinto', blanco: 'Blanco', rosado: 'Rosado', espumoso: 'Espumoso',
  generoso: 'Generoso', dulce: 'Dulce', orange: 'Orange',
};

const text = (value: string) => value.trim().replace(/\s+/g, ' ');

export function getWineShareCard(wine: ShareableWine) {
  const name = text(wine.name);
  const winery = text(wine.winery);
  const vintage = text(wine.vintage);
  const title = name || winery || 'Vino';
  const alcohol = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:%\s*)?(?:vol\.?)?\s*$/i.exec(wine.alcohol);
  const denomination = formatDenomination(wine.denomination);
  const style = [TYPE_LABELS[wine.type], denomination].filter(Boolean).join(' · ');
  const details = [text(wine.grapes), alcohol ? `${alcohol[1].replace('.', ',')} % vol.` : ''].filter(Boolean).join(' · ');
  const category = text(wine.agingCategory);
  const months = text(wine.agingMonths);
  const duration = /^\d{1,3}$/.test(months) && Number(months) > 0 ? `${Number(months)} ${Number(months) === 1 ? 'mes' : 'meses'}` : '';
  const importedAging = wine.excelLots?.map(lot => text(lot.aging ?? '')).find(Boolean);
  const aging = category ? [category, duration].filter(Boolean).join(' · ')
    : duration ? `Crianza: ${duration}`
      : importedAging ? `Crianza: ${importedAging}` : '';

  // This is the entire share payload; never spread the stored wine here.
  return {
    title: /^\d{4}$/.test(vintage) && !title.split(/\W+/).includes(vintage) ? `${title} ${vintage}` : title,
    winery: name && winery.toLocaleLowerCase('es') !== name.toLocaleLowerCase('es') ? winery : '',
    style,
    details,
    aging,
    photo: wine.photos[0]?.trim() || null,
  };
}
