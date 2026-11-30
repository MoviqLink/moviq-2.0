// A fictional trip, timed relative to the moment the reader opens it.
export function sampleAirportTrip(now = Date.now()) {
  const at = (minutes) => now + minutes * 60_000;
  return {
    format: 'journey-pack-v1',
    example: true,
    destination: 'Airport terminal (sample)',
    flight: 'Demo flight',
    deadline: at(50),
    fare: { amount: { currency: 'USD', amountMinor: 300 } },
    stepFree: false,
    versions: ['Illustrative timetable for this demo. All stops and departures are fictional.'],
    legs: [{
      mode: 'bus',
      from: 'Central stop',
      to: 'Airport terminal',
      line: 'Airport bus',
      depart: at(-1),
      arrive: at(19),
      departures: [[at(-1), at(19)], [at(6), at(26)], [at(24), at(44)]],
    }],
    pause: { index: 0, coffee: 15, restroom: 4 },
  };
}
