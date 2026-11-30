/** Earliest arrival on the saved sequence of lines, including services that overtake. */
export function recalculate(pack, start, now, missedDeparture, skipCoffee = false) {
  if (pack.stepFree)
    return { error: 'Live elevator status is needed to verify this accessible journey.' };
  if (now > pack.deadline) return { error: 'The saved arrival deadline has passed.' };
  let ready = now;
  const steps = [];
  for (let index = start; index < pack.legs.length; index++) {
    const leg = pack.legs[index];
    if (index > start) {
      const previous = pack.legs[index - 1];
      // Preserve the planned allowance between legs, including the original stopover.
      ready += Math.max(0, leg.depart - previous.arrive);
    }
    const pause = pack.pause;
    if (pause?.index === index) ready += (pause.restroom + (skipCoffee ? 0 : pause.coffee)) * 60000;
    if (leg.mode === 'walk') {
      const arrive = ready + leg.arrive - leg.depart;
      steps.push({ index, depart: ready, arrive });
      ready = arrive;
      continue;
    }
    if (!leg.departures.length)
      return { error: 'No verified timetable was saved for ' + (leg.line || leg.mode) + '.' };
    const usable = leg.departures.filter(
      ([dep]) =>
        dep >= ready &&
        !(
          index === start &&
          missedDeparture !== null &&
          missedDeparture !== undefined &&
          dep <= missedDeparture
        ),
    );
    const best = usable.reduce((found, row) => (!found || row[1] < found[1] ? row : found), null);
    if (!best)
      return { error: 'No saved service on this route reaches your destination by the deadline.' };
    steps.push({ index, depart: best[0], arrive: best[1] });
    ready = best[1];
  }
  return ready > pack.deadline
    ? { error: 'This route misses the saved deadline.' }
    : { steps, arrive: ready, margin: Math.floor((pack.deadline - ready) / 60000) };
}
