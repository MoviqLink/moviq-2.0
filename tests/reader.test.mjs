import assert from 'node:assert/strict';
import test from 'node:test';
import { literalIntent } from '../travel/intent.js';
import { sampleAirportTrip } from '../travel/sample.js';
import { recalculate } from '../travel/schedule.js';

const now = Date.UTC(2026, 10, 30, 20, 0);

test('skipping coffee catches the earlier bus and preserves the restroom and fare', () => {
  const trip = sampleAirportTrip(now);
  const missed = trip.legs[0].depart;
  assert.equal(recalculate(trip, 0, now, missed, false).margin, 6);
  assert.equal(recalculate(trip, 0, now, missed, true).margin, 24);
  assert.equal(trip.pause.restroom, 4);
  assert.equal(trip.fare.amount.amountMinor, 300);
});

test('the free-form demonstration wording requires model interpretation', () => {
  assert.equal(literalIntent('My bus just left. Drop the coffee stop so I can still catch my flight.'), null);
  assert.equal(literalIntent('Se me acaba de escapar el autobús. Quita la parada para tomar café, que tengo un vuelo.'), null);
  assert.deepEqual(literalIntent('Skip coffee'), { missed: false, skipCoffee: true });
});

test('expired schedules and missing accessibility checks are shown explicitly', () => {
  const trip = sampleAirportTrip(now);
  assert.match(recalculate(trip, 0, trip.deadline + 1, null).error, /deadline has passed/);
  trip.stepFree = true;
  assert.match(recalculate(trip, 0, now, null).error, /elevator status/);
});
