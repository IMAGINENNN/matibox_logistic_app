import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapsHref, formatDisplayDate, shiftIsoDate } from '../src/utils/date.ts';

test('formatDisplayDate renders unambiguous weekday/day/month/year label', () => {
  assert.equal(formatDisplayDate('2026-12-06'), 'Sun, 6 Dec 2026');
  assert.equal(formatDisplayDate('2026-12-07'), 'Mon, 7 Dec 2026');
  assert.equal(formatDisplayDate('invalid'), 'invalid');
  assert.equal(formatDisplayDate(''), '');
});

test('shiftIsoDate steps across month and year boundaries accurately', () => {
  assert.equal(shiftIsoDate('2026-12-06', 1), '2026-12-07');
  assert.equal(shiftIsoDate('2026-12-06', -1), '2026-12-05');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftIsoDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftIsoDate('2024-03-01', -1), '2024-02-29');
});

test('buildMapsHref follows url -> coordinates -> address fallback order', () => {
  assert.equal(
    buildMapsHref({
      googleMapsUrl: 'https://maps.example/custom',
      latitude: 59.9,
      longitude: 10.7,
      address: 'Oslo'
    }),
    'https://maps.example/custom'
  );
  assert.equal(
    buildMapsHref({ latitude: 59.9139, longitude: 10.7522, address: 'Oslo' }),
    'https://www.google.com/maps/dir/?api=1&destination=59.9139,10.7522'
  );
  assert.equal(
    buildMapsHref({ latitude: null, longitude: null, address: 'Storgata 1, Oslo' }),
    'https://www.google.com/maps/search/?api=1&query=Storgata%201%2C%20Oslo'
  );
  assert.equal(buildMapsHref({ latitude: null, longitude: null, address: '   ' }), null);
});
