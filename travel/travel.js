import { sampleAirportTrip } from './sample.js';
import { recalculate } from './schedule.js';
import { cloudAvailable, literalIntent, modelIntent } from './intent.js';
const el = (id) => document.getElementById(id);
const say = (text) => {
  el('status').textContent = text;
};
const clock = (ms) =>
  new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  }).format(ms);
const storageKey = 'sara-travel-pack-v1';
let pack;
let lastSteps = [];
function validate(p) {
  const time = (n) => Number.isSafeInteger(n) && Math.abs(n) < 8.64e15;
  if (
    !p ||
    p.format !== 'journey-pack-v1' ||
    typeof p.destination !== 'string' ||
    typeof p.stepFree !== 'boolean' ||
    !time(p.deadline) ||
    !Array.isArray(p.versions) ||
    !p.versions.every((v) => typeof v === 'string') ||
    !Array.isArray(p.legs) ||
    !p.legs.length ||
    p.legs.length > 120 ||
    !p.legs.every(
      (l) =>
        l &&
        ['walk', 'bus', 'subway', 'rail', 'taxi', 'ferry'].includes(l.mode) &&
        [l.from, l.to, l.line].every((t) => typeof t === 'string') &&
        time(l.depart) &&
        time(l.arrive) &&
        l.arrive >= l.depart &&
        Array.isArray(l.departures) &&
        l.departures.every(
          (pair) =>
            Array.isArray(pair) && pair.length === 2 && pair.every(time) && pair[1] >= pair[0],
        ),
    )
  )
    throw Error('Invalid travel plan file.');
  if (
    p.fare &&
    (p.fare.amount?.currency !== 'USD' ||
      !Number.isSafeInteger(p.fare.amount.amountMinor) ||
      p.fare.amount.amountMinor < 0)
  )
    throw Error('Invalid fare.');
  if (
    p.pause &&
    (!Number.isInteger(p.pause.index) ||
      !p.legs[p.pause.index] ||
      ![p.pause.coffee, p.pause.restroom].every((n) => Number.isInteger(n) && n >= 0 && n <= 180))
  )
    throw Error('Invalid break times.');
  return p;
}
function row(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function render(p) {
  pack = validate(p);
  el('sample').hidden = p.example !== true;
  el('sample').textContent = 'Start a fresh sample trip';
  lastSteps =
    Array.isArray(p.revision?.steps) &&
    p.revision.steps.every(
      (s) =>
        s &&
        Number.isInteger(s.index) &&
        p.legs[s.index] &&
        Number.isSafeInteger(s.depart) &&
        Number.isSafeInteger(s.arrive) &&
        s.arrive >= s.depart &&
        s.arrive <= p.deadline,
    )
      ? p.revision.steps
      : [];
  el('result').textContent =
    lastSteps.length && typeof p.revision.description === 'string' ? p.revision.description : '';
  el('trip').hidden = false;
  el('destination').textContent = p.destination;
  const price = p.fare
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
        p.fare.amount.amountMinor / 100,
      )
    : 'unavailable';
  el('summary').textContent = [
    p.flight,
    'Arrive by ' + clock(p.deadline) + ' New York time',
    'Original fare estimate: ' + price,
  ]
    .filter(Boolean)
    .join(' · ');
  el('legs').replaceChildren(
    ...p.legs.map((l) =>
      row(
        'li',
        clock(l.depart) +
          '–' +
          clock(l.arrive) +
          ' · ' +
          (l.line || l.mode) +
          ' · ' +
          l.from +
          ' → ' +
          l.to,
      ),
    ),
  );
  el('start').replaceChildren(
    ...p.legs.map((l, i) => new Option((l.line || l.mode) + ' · ' + l.from, String(i))),
  );
  el('pauseStop').replaceChildren(...p.legs.map((l, i) => new Option(l.from, String(i))));
  el('pauseStop').value = String(p.pause?.index ?? 0);
  el('coffee').value = String(p.pause?.coffee ?? 0);
  el('restroom').value = String(p.pause?.restroom ?? 0);
  el('cloudLabel').hidden = !cloudAvailable;
  el('sources').replaceChildren(...p.versions.map((v) => row('li', v)));
}
async function keep(p) {
  render(p);
  localStorage.setItem(storageKey, JSON.stringify(p));
  if (!('serviceWorker' in navigator)) {
    say('Plan saved. Download the file to keep a copy.');
    return;
  }
  const registration =
    (await navigator.serviceWorker.getRegistration('./index.html')) ??
    (await navigator.serviceWorker.register('./sw.js'));
  if (!registration?.active) {
    const worker = registration?.installing ?? registration?.waiting;
    if (!worker)
      throw Error('Offline installation did not finish. Download the plan to keep a copy.');
    await new Promise((resolve, reject) => {
      const inspect = () => {
        if (worker.state === 'activated') {
          worker.removeEventListener('statechange', inspect);
          resolve();
        }
        if (worker.state === 'redundant') {
          worker.removeEventListener('statechange', inspect);
          reject(Error('Offline installation failed. Download the plan to keep a copy.'));
        }
      };
      worker.addEventListener('statechange', inspect);
      inspect();
    });
  }
  say('Saved on this device. Offline calculations use published timetables.');
}
el('sample').onclick = () => {
  keep(sampleAirportTrip()).catch((error) => say(error.message));
};
el('import').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw Error('File too large.');
    await keep(JSON.parse(await file.text()));
  } catch (err) {
    say(err.message);
  }
};
el('pauses').onsubmit = (e) => {
  e.preventDefault();
  const pause = {
    index: Number(el('pauseStop').value),
    coffee: Number(el('coffee').value),
    restroom: Number(el('restroom').value),
  };
  keep({ ...pack, pause, revision: null })
    .then(() => say('Break times saved. Recalculate to see the new arrival.'))
    .catch((err) => say(err.message));
};
el('replan').onsubmit = async (e) => {
  e.preventDefault();
  const start = Number(el('start').value);
  const words = el('request').value.trim();
  let action = literalIntent(words);
  if (
    words &&
    (globalThis.LanguageModel || (cloudAvailable && el('cloud').checked && navigator.onLine))
  ) {
    el('result').textContent = 'Interpreting your request…';
    try {
      action = (await modelIntent(words, el('cloud').checked)) ?? action;
    } catch {
      // The traveller can still use the commands this reader recognises offline.
    }
  }
  if (!action) {
    el('result').textContent =
      'Try “He perdido el bus. ¿Sigo llegando si quito el café?”, “Skip coffee”, or leave the field empty to recalculate.';
    return;
  }
  const { missed, skipCoffee } = action;
  const skip = missed
    ? (lastSteps.find((step) => step.index === start)?.depart ?? pack.legs[start].depart)
    : null;
  const answer = recalculate(pack, start, Date.now(), skip, skipCoffee);
  if (answer.error) {
    el('result').textContent = answer.error;
    return;
  }
  lastSteps = answer.steps;
  el('result').textContent = [
    'Scheduled arrival ' + clock(answer.arrive) + ' · ' + answer.margin + ' min to spare',
    (action.source ?? 'Offline rules') + ' · Published timetable',
    ...(pack.pause && pack.pause.index >= start
      ? [
          'Coffee ' +
            (skipCoffee ? 0 : pack.pause.coffee) +
            ' min · Restroom ' +
            pack.pause.restroom +
            ' min',
        ]
      : []),
    ...answer.steps.map(
      (s) =>
        clock(s.depart) +
        ' · ' +
        (pack.legs[s.index].line || 'Walk') +
        ' → ' +
        pack.legs[s.index].to,
    ),
  ].join('\n');
  pack = { ...pack, revision: { steps: lastSteps, description: el('result').textContent } };
  try {
    localStorage.setItem(storageKey, JSON.stringify(pack));
  } catch {
    say('Local storage is full. Download the revised plan to keep it.');
  }
};
function fileOfPlan() {
  return new File([JSON.stringify(pack)], 'travel-plan.json', { type: 'application/json' });
}
el('download').onclick = () => {
  const a = document.createElement('a');
  const u = URL.createObjectURL(fileOfPlan());
  a.href = u;
  a.download = 'travel-plan.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
};
el('share').onclick = async () => {
  const files = [fileOfPlan()];
  try {
    if (navigator.canShare?.({ files })) await navigator.share({ title: 'Travel plan', files });
    else {
      el('download').click();
      say('Send the downloaded file and open it on the travel plan page of the receiving phone.');
    }
  } catch (err) {
    if (err.name !== 'AbortError') say('Sharing failed. You can download the travel plan.');
  }
};
async function open() {
  const journey = new URLSearchParams(location.search).get('journey');
  if (!journey) {
    const saved = localStorage.getItem(storageKey);
    if (saved) await keep(JSON.parse(saved));
    else say('Open a saved plan file, or download a plan from your current journey.');
    return;
  }
  const res = await fetch('/api/journeys/' + encodeURIComponent(journey) + '/travel-pack');
  if (!res.ok) throw Error('Unable to download the journey on this device.');
  await keep(await res.json());
  history.replaceState(null, '', './index.html');
}
open().catch((err) => say(err.message));
