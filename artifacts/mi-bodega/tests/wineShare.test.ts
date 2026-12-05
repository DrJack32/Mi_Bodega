import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getWineShareCard } from '../lib/wineShare';
import { normalizeWineRecord } from '../lib/wineData';

test('shares only objective fields and the first photo', () => {
  const wine = normalizeWineRecord({
    name: 'Tábula', winery: 'Bodegas y Viñedos Tábula', vintage: '2016', type: 'tinto',
    denomination: 'D.O. Ribera del Duero', grapes: '100 % Tempranillo', alcohol: '14.5% vol.',
    agingCategory: 'Reserva', agingMonths: '14',
    photos: ['file:///front.jpg', 'file:///back.jpg'], location: 'dirección privada',
    price: '93,99', rating: 10, notes: 'nota privada', barcode: '12345', stock: [{ location: 'nevera privada', quantity: 3 }],
  });
  assert.deepEqual(getWineShareCard(wine), {
    title: 'Tábula 2016', winery: 'Bodegas y Viñedos Tábula', style: 'Tinto · DO Ribera del Duero',
    details: '100 % Tempranillo · 14,5 % vol.', aging: 'Reserva · 14 meses', photo: 'file:///front.jpg',
  });
});

test('omits missing fields, unknown style and duplicate vintage', () => {
  const wine = normalizeWineRecord({ name: 'Reserva 2017', vintage: '2017', alcohol: 'desconocido', tastings: [] });
  assert.deepEqual(getWineShareCard(wine), { title: 'Reserva 2017', winery: '', style: '', details: '', aging: '', photo: null });
});

test('shares the saved category or duration without inventing a classification', () => {
  const wine = normalizeWineRecord({ name: 'Rioja', tastings: [] });
  assert.equal(getWineShareCard({ ...wine, agingCategory: 'Gran Reserva' }).aging, 'Gran Reserva');
  assert.equal(getWineShareCard({ ...wine, agingMonths: '1' }).aging, 'Crianza: 1 mes');
  assert.equal(getWineShareCard({ ...wine, agingMonths: '0' }).aging, '');
});

test('shares only the aging from an imported technical sheet', () => {
  const wine = normalizeWineRecord({ name: 'Tábula', tastings: [], excelLots: [{
    aging: '14 meses en barrica y 6 en tina.', storage: 'Ubicación privada', quantity: 3,
    pricePerBottle: 9.99, remarks: 'Observación privada',
  }] });
  assert.deepEqual(getWineShareCard(wine), {
    title: 'Tábula', winery: '', style: '', details: '', aging: 'Crianza: 14 meses en barrica y 6 en tina.', photo: null,
  });
});
