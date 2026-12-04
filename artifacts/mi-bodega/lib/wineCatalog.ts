export type Choice = { value: string; label: string };

export function catalogText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

const originPrefix = /^(d\s*\.?\s*o(?:[\s.]*(?:ca|p|c))?|denominaci[oó]n\s+de\s+origen(?:\s+(?:calificada|protegida))?)[\s.:\-]+(?=\S)/i;
const originSuffix = /[\s.:\-]+(d\s*\.?\s*o(?:[\s.]*(?:ca|p|c))?)[.]?$/i;

function denominationParts(value: string) {
  const clean = value.trim().replace(/\s+/g, ' ');
  const prefix = originPrefix.exec(clean);
  const suffix = !prefix ? originSuffix.exec(clean) : null;
  const name = prefix ? clean.slice(prefix[0].length) : suffix ? clean.slice(0, suffix.index) : clean;
  const designation = catalogText((prefix ?? suffix)?.[1] ?? '').replace(/[.\s]/g, '');
  const kind = designation === 'doca' || designation === 'doc' || designation.endsWith('calificada') ? 'DOCa'
    : designation === 'dop' || designation.endsWith('protegida') ? 'DOP'
      : designation ? 'DO' : '';
  return { name, kind };
}

export function denominationKey(value: string) {
  return catalogText(denominationParts(value).name).replace(/[.\-–—'’]/g, ' ').replace(/\s+/g, ' ').trim();
}

const LOWERCASE_PARTS = new Set(['a', 'd', 'de', 'del', 'di', 'du', 'el', 'en', 'la', 'las', 'le', 'les', 'los', 'of', 'y']);

export function formatDenomination(value: string) {
  const { name, kind } = denominationParts(value);
  const lower = name.toLowerCase();
  const displayName = name === lower || name === name.toUpperCase()
    ? lower.split(' ').map((word, index) => index > 0 && LOWERCASE_PARTS.has(word) ? word : word.replace(/^\p{L}/u, letter => letter.toUpperCase())).join(' ')
    : name;
  return kind ? `${kind} ${displayName}` : displayName;
}

export function denominationChoices(wines: readonly { denomination: string }[]): Choice[] {
  const choices = new Map<string, { label: string; priority: number }>();
  for (const wine of wines) {
    const raw = wine.denomination ?? '';
    const value = denominationKey(raw);
    if (!value) continue;
    const { kind, name } = denominationParts(raw);
    const priority = ['', 'DO', 'DOP', 'DOCa'].indexOf(kind) * 2 + Number(name !== name.toLowerCase() && name !== name.toUpperCase());
    if (priority > (choices.get(value)?.priority ?? -1)) choices.set(value, { label: formatDenomination(raw), priority });
  }
  return [...choices].map(([value, { label }]) => ({ value, label })).sort((a, b) => a.value.localeCompare(b.value, 'es'));
}

export function tastingDateKey(raw: string) {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const local = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(value);
  const key = iso?.[0] ?? (local ? `${local[4]}-${local[3].padStart(2, '0')}-${local[1].padStart(2, '0')}` : '');
  if (!key || key.startsWith('0000-')) return '';
  const date = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : '';
}

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

type TastedWine = { date: string; tastings?: readonly { date: string }[] };

export function tastingDateKeys(wine: TastedWine) {
  return (wine.tastings?.map(tasting => tasting.date) ?? [wine.date]).map(tastingDateKey).filter(Boolean).sort().reverse();
}

export function tastingMonthChoices(wines: readonly TastedWine[]): Choice[] {
  const months = new Set(wines.flatMap(wine => tastingDateKeys(wine).map(date => date.slice(0, 7))));
  return [...months].sort((a, b) => b.localeCompare(a)).map(value => {
    const [year, month] = value.split('-');
    return { value, label: `${MONTHS[Number(month) - 1]} ${year}` };
  });
}
