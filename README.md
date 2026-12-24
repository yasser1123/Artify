# Artify

A photo editor for phones, built with React Native and Expo. It edits photos with OpenCV, and it works with no internet.

React Native does not come with OpenCV. This app carries OpenCV.js inside it and runs it in a WebView that nobody sees, so the image code is plain JavaScript and needs no native module. The app sends the photo to that hidden page once. After that it only sends settings, and gets a picture back.

## What it does

- **Sliders:** brightness, contrast, saturation, sharpness and intensity. The picture follows your finger. 0 means unchanged.
- **Filters:** grayscale, sepia, cool, warm and vintage.
- **Blur:** Gaussian softens everything, bilateral smooths surfaces and keeps edges.
- **Threshold:** pure black and white, at a level you choose or one OpenCV picks.
- **Rotate** in steps of 90 degrees.
- **Undo, redo** and **Original**. Edits add up, and going back to the original can be undone too.
- **Save** to the phone's gallery in full size, up to 16 megapixels. Larger photos are made to fit. Photos with transparency and black and white pictures are saved as PNG, the rest as JPEG.

## How it works

The photo is never changed. The editor keeps the photo and one set of settings, and works out the picture from the two in a fixed order: blur, sharpness, colours, threshold, rotation. Undo is therefore just an older set of settings.

```
app/                 the two screens
components/          the hidden page (EngineView), the picture, sliders and buttons
src/engine/          the image engine, which runs inside the hidden page
  settings.js          what can be changed, and what "unchanged" means
  colour.js            all colour edits as one matrix
  pipeline.js          the OpenCV steps
  messages.js          what the app and the page say to each other
  page.js, browser.js  the page itself
src/editor/          history, the app's side of the messages, and the React hook
src/platform/        gallery and files, for phones and for the browser
vendor/opencv/       the official OpenCV.js 4.5.0
scripts/             puts OpenCV.js and the engine into one HTML file
tests/               unit tests
e2e/                 tests of the real app, in a browser and on Android
```

- **Small preview, full-size save.** The screen shows a copy of at most 1280 pixels. Blur and sharpness reach a share of the picture instead of a number of pixels, so the saved photo looks like the preview.
- **Numbered messages.** A late answer is ignored, and while the page is busy only the newest preview is kept.
- **No network.** The hidden page's policy blocks every connection.

## Speed

A 12-megapixel photo (4000 x 3000) in Chromium 147, on a GitHub machine with 4 cores of an AMD EPYC 7763 and 16 GB of memory. Middle of three runs of `npm run measure`, 25 December 2026. A phone is slower, and has not been measured.

| What | Seconds |
| --- | ---: |
| Tap a colour slider | 0.04 |
| Change a filter | 0.07 |
| Gaussian blur | 0.11 |
| Bilateral blur | 0.43 |
| Save in full size, filter and brightness | 0.57 |
| Save in full size, seven edits with bilateral blur | 1.76 |

## Run it

You need Node 20 or newer.

```bash
git clone https://github.com/yasser1123/Artify.git
cd Artify
npm install
```

| Command | What it does |
| --- | --- |
| `npm run web` | Runs the app in a browser. Saving becomes a download. |
| `npm run android` | Builds and runs it on Android. Needs Android Studio. |
| `npm run ios` | Builds and runs it on an iPhone or simulator. Needs a Mac with Xcode. Not tested. |
| `npm test` | Unit tests. They run the real OpenCV.js and check known pixels. |
| `npm run test:browser` | Builds the web version and tests the real screen. The first time, run `npx playwright install chromium`. |

After a change in `src/engine`, run `npm run build:engine`. The commands above do it for you, except `npm test`.

## Known limits

- Tested in a browser and in an Android 14 emulator, not yet on a real phone. The camera button has no test.
- The iPhone version was not built or tested after these changes.
- The largest photo tested is 12 megapixels, in a browser on a computer. A phone with little memory may refuse one that size, and then the app says so.
- Each photo is encoded again when it is saved, and its date and location notes are not kept.

## Licences

- OpenCV.js 4.5.0: Apache 2.0, see [vendor/opencv](vendor/opencv).
- Poppins and Pacifico fonts: SIL Open Font License 1.1, see `assets/fonts`.
- The photo on the start screen, `assets/New.jpg`: its source and licence are not recorded.
- Icons: Lucide and Ionicons.
