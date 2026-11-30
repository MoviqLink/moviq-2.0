// The model extracts a requested action. Only the timetable calculates times and prices.
import config from './firebase-options.js';

export const cloudAvailable = Boolean(
  config.options.projectId &&
  config.options.appId &&
  config.options.apiKey &&
  config.model &&
  config.appCheckKey,
);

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
  const options = hybrid ? config.options : { projectId: name, appId: name, apiKey: name };
  let app = getApps().find((a) => a.name === name);
  if (!app) {
    app = initializeApp(options, name);
    if (hybrid) {
      const { initializeAppCheck, ReCaptchaEnterpriseProvider } =
        await import('./firebase-app-check.js');
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(config.appCheckKey),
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
            model: config.model,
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
