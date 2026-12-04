import type { Cell, CellValue, DataValidation, Row, Worksheet } from 'exceljs';
import { Workbook } from 'exceljs/dist/exceljs.min.js';
import type { Wine } from './wineData';
import { formatDenomination } from './wineCatalog';
import { findInventoryDuplicate, hasInventoryLot, INVENTORY_WINE_TYPES, normalizeInventoryText, STORAGE_LOCATIONS, type InventoryCandidate } from './wineInventory';

export const MAX_EXCEL_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 1000;
const COLUMNS = {
  reference: ['Referencia', 17], name: ['Nombre del vino', 32], winery: ['Bodega', 26],
  vintage: ['Añada', 14], type: ['Tipo', 16], country: ['País', 17], region: ['Región', 22],
  denomination: ['Denominación de origen', 26], grapes: ['Uvas y porcentajes', 27],
  alcohol: ['Graduación (%)', 19], volume: ['Formato (ml)', 17], aging: ['Crianza', 32],
  quantity: ['Cantidad', 13], storage: ['Ubicación', 29], purchaseDate: ['Fecha de compra', 21],
  price: ['Precio por botella (€)', 25], profile: ['Perfil del vino', 36], pairing: ['Maridaje', 32],
  service: ['Servicio', 23], drinkingWindow: ['Ventana de consumo', 26], photoFiles: ['Archivos de foto', 32],
  referencePhotoUrl: ['Enlace a imagen de referencia', 34], status: ['Estado', 16], remarks: ['Observaciones', 36],
} as const;
type Field = keyof typeof COLUMNS;
const fields = Object.keys(COLUMNS) as Field[];
const normalized = normalizeInventoryText;

export type InventoryPreviewRow = {
  line: number;
  name: string;
  data?: InventoryCandidate;
  issues: string[];
};

function initializeSheet(sheet: Worksheet, columns: { header: string; key: string; width: number }[]) {
  sheet.columns = columns;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  sheet.getRow(1).height = 25;
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF662B3A' } };
    cell.alignment = { vertical: 'middle' };
  });
}

export async function makeInventoryTemplate() {
  const workbook = new Workbook();
  const inventory = workbook.addWorksheet('Inventario');
  initializeSheet(inventory, fields.map(key => ({ key, header: COLUMNS[key][0], width: COLUMNS[key][1] })));
  inventory.getColumn('purchaseDate').numFmt = 'dd/mm/yyyy';
  inventory.getColumn('alcohol').numFmt = '0.##';
  inventory.getColumn('price').numFmt = '0.00';
  inventory.getColumn('reference').numFmt = '@';
  inventory.getColumn('vintage').numFmt = '@';

  for (const [field, values] of [
    ['storage', STORAGE_LOCATIONS], ['type', INVENTORY_WINE_TYPES], ['status', ['Confirmado', 'Revisar']],
  ] as const) {
    const column = inventory.getColumn(field).number;
    const validation: DataValidation = {
      type: 'list', allowBlank: true, showErrorMessage: true, errorStyle: 'stop',
      formulae: [`"${values.join(',')}"`], error: 'Selecciona un valor de la lista.',
    };
    for (let row = 2; row <= MAX_ROWS + 1; row++) inventory.getCell(row, column).dataValidation = validation;
  }

  initializeSheet(workbook.addWorksheet('Fuentes'), [
    { key: 'reference', header: 'Referencia', width: 17 },
    { key: 'field', header: 'Dato respaldado', width: 25 },
    { key: 'transcription', header: 'Transcripción o evidencia', width: 52 },
    { key: 'source', header: 'Fuente', width: 32 },
    { key: 'url', header: 'Enlace', width: 45 },
  ]);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

function cellText(value: CellValue) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (value && typeof value === 'object' && 'hyperlink' in value) return value.text.trim();
  if (value && typeof value === 'object' && 'richText' in value) return value.richText.map(part => part.text).join('').trim();
  return '';
}

function parseDate(value: CellValue) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : '';
  const text = cellText(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const formatted = iso?.[0] ?? (local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : '');
  if (!formatted) return '';
  const date = new Date(`${formatted}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === formatted ? formatted : '';
}

function numericValue(text: string) {
  return /^\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

function parseRow(row: Row, columns: Map<Field, number>): InventoryPreviewRow {
  const issues: string[] = [];
  const cell = (field: Field): Cell | undefined => {
    const column = columns.get(field);
    return column ? row.getCell(column) : undefined;
  };
  for (const field of columns.keys()) {
    const value = cell(field)?.value;
    if (value && typeof value === 'object' && ('formula' in value || 'sharedFormula' in value || 'error' in value)) {
      issues.push(`${COLUMNS[field][0]}: usa un valor, no una fórmula o un error de Excel.`);
    }
  }
  const text = (field: Field) => cellText(cell(field)?.value);
  const name = text('name');
  const winery = text('winery');
  const quantity = numericValue(text('quantity'));
  const storage = STORAGE_LOCATIONS.find(location => normalized(location) === normalized(text('storage')));
  const vintage = text('vintage');
  const typeValue = normalized(text('type'));
  const type = INVENTORY_WINE_TYPES.find(value => value === typeValue);
  const volume = numericValue(text('volume'));
  const alcoholText = text('alcohol');
  const alcoholRaw = cell('alcohol')?.value;
  const alcohol = typeof alcoholRaw === 'number' && cell('alcohol')?.numFmt?.includes('%')
    ? Number((alcoholRaw * 100).toFixed(4))
    : numericValue(alcoholText.replace(/\s*%$/, ''));
  const price = numericValue(text('price'));
  const rawDate = cell('purchaseDate')?.value;
  const purchaseDate = parseDate(rawDate);
  const status = normalized(text('status'));
  const photoCell = cell('referencePhotoUrl')?.value;
  const url = photoCell && typeof photoCell === 'object' && 'hyperlink' in photoCell
    ? photoCell.hyperlink.trim() : text('referencePhotoUrl');

  if (!name) issues.push('Falta el nombre del vino.');
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 9999) issues.push('Cantidad: introduce un entero entre 1 y 9999.');
  if (!storage) issues.push('Selecciona una de las nueve ubicaciones.');
  if (vintage && !/^\d{4}$/.test(vintage) && normalized(vintage) !== 'sin anada') issues.push('Añada: usa un año de cuatro cifras o «Sin añada».');
  if (typeValue && !type) issues.push('Tipo de vino no reconocido.');
  if (text('volume') && (!Number.isSafeInteger(volume) || volume <= 0)) issues.push('Formato: introduce el volumen en ml, por ejemplo 750.');
  if (alcoholText && (!Number.isFinite(alcohol) || alcohol > 100)) issues.push('Graduación: introduce un número entre 0 y 100.');
  if (text('price') && !Number.isFinite(price)) issues.push('Precio: introduce el importe en euros, sin el símbolo.');
  if (rawDate != null && rawDate !== '' && !purchaseDate) issues.push('Fecha de compra: usa una fecha de Excel o DD/MM/AAAA.');
  if (url && !/^https:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/i.test(url)) issues.push('La imagen de referencia debe ser un enlace HTTPS.');
  if (status === 'revisar') issues.push(text('remarks') || 'Marcado para revisar en el Excel.');
  else if (status && status !== 'confirmado') issues.push('Estado: selecciona Confirmado o Revisar.');

  return {
    line: row.number, name, issues,
    data: issues.length || !storage ? undefined : {
      name, winery, vintage: normalized(vintage) === 'sin anada' ? 'Sin añada' : vintage, type: type ?? 'otro',
      country: text('country'), region: text('region'), denomination: formatDenomination(text('denomination')), grapes: text('grapes'),
      alcohol: alcoholText ? `${alcohol}%` : '', volume: text('volume') ? `${volume}ml` : '',
      inventory: {
        importKey: JSON.stringify([name, winery, vintage, Number.isFinite(volume) ? String(volume) : '', storage].map(normalized)),
        quantity, storage, reference: text('reference') || undefined, purchaseDate: purchaseDate || undefined,
        pricePerBottle: text('price') ? price : undefined, aging: text('aging') || undefined,
        profile: text('profile') || undefined, pairing: text('pairing') || undefined, service: text('service') || undefined,
        drinkingWindow: text('drinkingWindow') || undefined, photoFiles: text('photoFiles') || undefined,
        referencePhotoUrl: url || undefined, remarks: text('remarks') || undefined,
      },
    },
  };
}

export async function readInventoryWorkbook(bytes: ArrayBuffer, existing: readonly Wine[]) {
  if (bytes.byteLength > MAX_EXCEL_BYTES) throw new Error('El archivo supera el límite de 5 MB. No incluyas imágenes dentro del Excel.');
  const workbook = new Workbook();
  try {
    // The browser build accepts ArrayBuffer; ExcelJS types describe its Node build.
    await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    throw new Error('No se pudo leer el Excel. Selecciona un archivo .xlsx válido.');
  }
  const sheet = workbook.getWorksheet('Inventario');
  if (!sheet) throw new Error('No se encontró la hoja «Inventario». Usa la plantilla de Mi Bodega.');
  const fieldByHeader = new Map(fields.map(field => [normalized(COLUMNS[field][0]), field]));
  const columns = new Map<Field, number>();
  sheet.getRow(1).eachCell((entry, column) => {
    const field = fieldByHeader.get(normalized(cellText(entry.value)));
    if (!field) return;
    if (columns.has(field)) throw new Error(`La columna «${COLUMNS[field][0]}» aparece más de una vez.`);
    columns.set(field, column);
  });
  for (const field of ['name', 'quantity', 'storage'] as const) {
    if (!columns.has(field)) throw new Error(`Falta la columna «${COLUMNS[field][0]}». Usa la plantilla de Mi Bodega.`);
  }

  const preview: InventoryPreviewRow[] = [];
  const seen: (InventoryCandidate & { line: number })[] = [];
  sheet.eachRow((row, line) => {
    if (line === 1 || !Array.from(columns.values()).some(column => row.getCell(column).value != null && row.getCell(column).value !== '')) return;
    if (preview.length >= MAX_ROWS) throw new Error(`El Excel contiene más de ${MAX_ROWS} filas. Divídelo en varias tandas.`);
    const entry = parseRow(row, columns);
    if (entry.data) {
      const inBatch = findInventoryDuplicate(entry.data, seen);
      if (inBatch) {
        entry.issues.push(`Posible duplicado de la fila ${inBatch.line}.`);
        entry.data = undefined;
      } else {
        seen.push({ ...entry.data, line });
        if (hasInventoryLot(entry.data, existing)) {
          entry.issues.push('Posible duplicado de un vino que ya tienes guardado.');
          entry.data = undefined;
        }
      }
    }
    preview.push(entry);
  });
  return preview;
}
