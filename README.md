# MovIQ 2.0 — Catch the Next Bus

A saved trip can still answer a question after the network drops. A traveller misses the airport bus and asks whether skipping coffee will save the flight. Firebase AI Logic interprets the request. The saved timetable calculates the next departure, arrival and minutes to spare, keeping the planned restroom break and original fare estimate.

[Open the live travel reader](https://moviqlink.github.io/moviq-2.0/travel/index.html)

## Try it in a minute

1. Select **Try a sample airport trip**. Its fictional timetable is generated using the current time. Wait for **Saved on this device**.
2. With the Chrome on-device model downloaded and available, disconnect and reload. Enter **My bus just left. Drop the coffee stop so I can still catch my flight.** Select **Recalculate from now**.
3. For the fresh sample, look for **24 min to spare**, **Coffee 0 min** and **Restroom 4 min**. **Gemini on device** identifies local model inference. A fixed phrase such as **Skip coffee** also works in browsers without a model, labelled **Offline rules**.
4. To try the cloud, open a fresh sample online in a browser without the local model. Select the cloud consent checkbox and use the same free-form request. **Gemini in cloud** identifies the cloud response. The user can also export the plan and reopen it in another browser.

The sample departures are six and twenty-four minutes after sample creation. Use **Start a fresh sample trip** before repeating the test. The reader explicitly reports expired trips, missing schedules and accessibility checks that require live data.

## Run locally

Run `node tools/serve.mjs` from the repository root and open the loopback address printed in the terminal. The browser SDK ships with the reader. The local server uses Node.js and curl, binds only to the loopback interface and provides the same public Firebase settings used by the hosted demo when you opt in to cloud inference. No Firebase credentials or npm installation are needed for this test.

Use `node --test tests/reader.test.mjs` for the offline timetable checks. To generate a fresh file for the import control, run `node tools/travel-demo.mjs > travel-plan.json`.

## How Firebase is used

`travel/intent.js` imports the Firebase JS SDK, calls `getGenerativeModel` and `generateContent`, and reads the SDK's reported inference source. Local-only requests use `ONLY_ON_DEVICE`. With explicit cloud consent, `PREFER_ON_DEVICE` enables Gemini Developer API fallback under Firebase App Check with reCAPTCHA Enterprise. The model receives the entered sentence and returns a constrained action. The trip and deadline stay in the reader. `travel/schedule.js` uses published or sample departures to calculate the result.

### Where the web configuration comes from

The small `travel/firebase-options.js` file in this repository points to the demo's public configuration on Firebase Hosting. On GitHub Pages the reader fetches those settings **after you allow cloud interpretation and submit a request**. App Check then obtains a reCAPTCHA Enterprise token before Firebase AI Logic sends the request to Gemini. The separate on-device path can reopen and run offline once the reader and the model have been saved.

To test the two paths, read the source label directly below the arrival time. We verified **Gemini in cloud** on the public Pages origin with production App Check and **Gemini on device** with a saved sample and the browser offline. In both tests the bus change preserved a four-minute restroom break and left 24 minutes before the deadline. The local server above supports the same consent flow when testing a clone. A generic static file server on an unregistered origin supports the offline reader and the local model.

## What was built for the hackathon

The original MovIQ project handled city transit plans and tickets. This Web/Chrome entry delivers the portable travel reader, offline reopening and recalculation, the bilingual Firebase AI Logic request interpreter, explicit cloud consent and source attribution. This repository contains the complete standalone reader. The included airport journey is fictional. Inference comparisons use the same timetable on both paths.

The application source is MIT licensed. Firebase SDK notices are in `NOTICE`.
