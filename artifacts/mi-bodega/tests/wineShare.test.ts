import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getWineShareCard } from '../lib/wineShare';
import { normalizeWineRecord } from '../lib/wineData';

test('shares only objective fields and the first photo', () => {
  const wine = normalizeWineRecord({
    name: 'Tábula', winery: 'Bodegas y Viñedos Tábula', vintage: '2016', type: 'tinto',
    denomination: 'D.O. Ribera del Duero', grapes: '100 % Tempranillo', alcohol: '14.5% vol.',
    photos: ['file:///front.jpg', 'file:///back.jpg'], location: 'dirección privada',
    price: '93,99', rating: 10, notes: 'nota privada', barcode: '12345', stock: [{ location: 'nevera privada', quantity: 3 }],
  });
  assert.deepEqual(getWineShareCard(wine), {
    title: 'Tábula 2016', winery: 'Bodegas y Viñedos Tábula', style: 'Tinto · DO Ribera del Duero',
    details: '100 % Tempranillo · 14,5 % vol.', photo: 'file:///front.jpg',
  });
});

test('omits missing fields, unknown style and duplicate vintage', () => {
  const wine = normalizeWineRecord({ name: 'Reserva 2017', vintage: '2017', alcohol: 'desconocido', tastings: [] });
  assert.deepEqual(getWineShareCard(wine), { title: 'Reserva 2017', winery: '', style: '', details: '', photo: null });
});
