import { formatDenomination } from './wineCatalog';
import type { Wine } from './wineData';

type ShareableWine = Pick<Wine, 'name' | 'winery' | 'vintage' | 'type' | 'denomination' | 'grapes' | 'alcohol' | 'photos'>;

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

  // This is the entire share payload; never spread the stored wine here.
  return {
    title: /^\d{4}$/.test(vintage) && !title.split(/\W+/).includes(vintage) ? `${title} ${vintage}` : title,
    winery: name && winery.toLocaleLowerCase('es') !== name.toLocaleLowerCase('es') ? winery : '',
    style,
    details,
    photo: wine.photos[0]?.trim() || null,
  };
}
