// The model extracts a requested action. Only the timetable calculates times and prices.
import config from './firebase-options.js';

function hasCloudSettings(settings) {
  return Boolean(settings?.options?.projectId && settings.options.appId &&
    settings.options.apiKey && settings.model && settings.appCheckKey);
}

const remoteConfigured = Boolean(config.endpoint && globalThis.location?.origin === config.origin);
export const cloudAvailable = hasCloudSettings(config) || remoteConfigured;
let downloadedSettings;

async function cloudSettings() {
  if (hasCloudSettings(config)) return config;
  if (downloadedSettings) return downloadedSettings;
  const response = await fetch(config.endpoint, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('Cloud configuration is unavailable.');
  const settings = await response.json();
  if (!hasCloudSettings(settings)) throw Error('Cloud configuration is incomplete.');
  downloadedSettings = settings;
  return settings;
}

export function literalIntent(text) {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!words) return { missed: false, skipCoffee: false };
  const missed =
    /^(?:i (?:have )?missed (?:the|my) (?:train|bus)|(?:he perdido|perdi) el (?:tren|bus|autobus))[.!?]?$/.test(
      words,
    );
  const skipCoffee = /^(?:skip (?:the )?coffee|quita(?:r)? el cafe|sin cafe)[.!?]?$/.test(words);
  if (missed || skipCoffee) return { missed, skipCoffee };
  if (
    /^(?:he perdido el (?:bus|autobus|tren)[.,]? ¿?sigo llegando si quito el cafe\??|i missed the (?:bus|train)[.,]? (?:can|will) i (?:still )?(?:make it|arrive on time) if i skip (?:the )?coffee\??)$/.test(
      words,
    )
  )
    return { missed: true, skipCoffee: true };
  return null;
}

export async function modelIntent(text, cloud) {
  const [
    { initializeApp, getApps },
    { getAI, GoogleAIBackend, getGenerativeModel, InferenceMode, InferenceSource },
  ] = await Promise.all([import('./firebase-app.js'), import('./firebase-ai.js')]);
  const hybrid = cloud && cloudAvailable && navigator.onLine;
  const name = hybrid ? 'transit-cloud' : 'transit-device';
  const settings = hybrid ? await cloudSettings() : null;
  const options = settings?.options ?? { projectId: name, appId: name, apiKey: name };
  let app = getApps().find((a) => a.name === name);
  if (!app) {
    app = initializeApp(options, name);
    if (hybrid) {
      const { initializeAppCheck, ReCaptchaEnterpriseProvider } =
        await import('./firebase-app-check.js');
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(settings.appCheckKey),
        isTokenAutoRefreshEnabled: true,
      });
    }
  }
  const instruction =
    'Classify the travel request written in English or Spanish into exactly one action. missed = missed this vehicle, skip = remove the coffee break, both = missed vehicle and remove coffee, now = recalculate current route, unknown = anything else. Never treat a request to remove a bathroom, change a flight, destination or stop as one of the other actions.';
  const schema = { type: 'string', enum: ['missed', 'skip', 'both', 'now', 'unknown'] };
  const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    mode: hybrid ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.ONLY_ON_DEVICE,
    ...(hybrid
      ? {
          inCloudParams: {
            model: settings.model,
            systemInstruction: instruction,
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
          },
        }
      : {}),
    onDeviceParams: {
      createOptions: {
        initialPrompts: [{ role: 'system', content: [{ type: 'text', value: instruction }] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        expectedInputs: [{ type: 'text', languages: ['en', 'es'] }],
      },
      promptOptions: { responseConstraint: schema },
    },
  });
  const { response } = await model.generateContent(text, { signal: AbortSignal.timeout(20000) });
  const action = JSON.parse(response.text());
  if (!['missed', 'skip', 'both', 'now'].includes(action)) return null;
  return {
    missed: action === 'missed' || action === 'both',
    skipCoffee: action === 'skip' || action === 'both',
    source:
      response.inferenceSource === InferenceSource.ON_DEVICE
        ? 'Gemini on device'
        : 'Gemini in cloud',
  };
}
