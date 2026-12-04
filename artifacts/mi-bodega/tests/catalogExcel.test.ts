import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook } from 'exceljs/dist/exceljs.min.js';
import { addExcelLots } from '../lib/cellarExcel';
import { makeInventoryTemplate, readInventoryWorkbook } from '../lib/inventoryExcel';
import { denominationChoices, denominationKey, tastingDateKey, tastingMonthChoices } from '../lib/wineCatalog';
import { normalizeWineRecord } from '../lib/wineData';

test('all tasting months are available and equivalent denominations are grouped', () => {
  assert.equal(denominationKey('D. O. Ca. Rioja'), 'rioja');
  assert.deepEqual(denominationChoices([{ denomination: 'Rioja' }, { denomination: 'DOCa Rioja' }]), [{ value: 'rioja', label: 'DOCa Rioja' }]);
  assert.equal(tastingDateKey('31/04/2025'), '');
  assert.deepEqual(tastingMonthChoices([
    { date: '01/12/2026', tastings: [{ date: '01/12/2026' }, { date: '05/01/2026' }] },
    { date: '2025-12-01', tastings: [] },
  ]).map(month => month.value), ['2026-12', '2026-01']);
});

test('legacy Excel stock and metadata survive the v1 backup migration', () => {
  const wine = normalizeWineRecord({ name: 'Toro', inventory: { storage: 'Nevera de vinos', quantity: 3, profile: 'Perfil del productor' } });
  assert.equal(wine.stock[0].quantity, 3);
  assert.equal(wine.tastings.length, 0);
  assert.equal(wine.excelLots?.[0].profile, 'Perfil del productor');
  assert.equal(normalizeWineRecord(wine).stock.length, 1);
});

test('Excel lots use stock, keep distinct locations and cannot be reimported', async () => {
  const workbook = new Workbook();
  await workbook.xlsx.load(Uint8Array.from(await makeInventoryTemplate()).buffer);
  const sheet = workbook.getWorksheet('Inventario')!;
  for (const [line, location, state] of [[2, 'Nevera de vinos', 'Confirmado'], [3, 'Botellero - Estante 7', 'Confirmado'], [4, 'Botellero Premium', 'Revisar']] as const) {
    sheet.getCell(`B${line}`).value = 'Vino de prueba';
    sheet.getCell(`D${line}`).value = '2020';
    sheet.getCell(`H${line}`).value = 'D.O. Toro';
    sheet.getCell(`K${line}`).value = 750;
    sheet.getCell(`M${line}`).value = 2;
    sheet.getCell(`N${line}`).value = location;
    sheet.getCell(`W${line}`).value = state;
  }
  const bytes = Uint8Array.from(new Uint8Array(await workbook.xlsx.writeBuffer())).buffer;
  const rows = await readInventoryWorkbook(bytes, []);
  const imported = addExcelLots([], rows.flatMap(row => row.data ? [row.data] : []));
  assert.equal(imported.count, 2);
  assert.equal(imported.wines.length, 1);
  const wine = imported.wines[0];
  assert.equal(wine.denomination, 'DO Toro');
  assert.equal(wine.tastings.length, 0);
  assert.equal(wine.stock.reduce((sum, stock) => sum + stock.quantity, 0), 4);
  assert.equal(addExcelLots(imported.wines, rows.flatMap(row => row.data ? [row.data] : [])).count, 0);
  assert.ok((await readInventoryWorkbook(bytes, imported.wines)).every(row => !row.data));
});
