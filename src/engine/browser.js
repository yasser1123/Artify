// The script of the hidden page. scripts/build-engine.js puts it in one HTML file with OpenCV.js.
/* global cv */
import { createPage } from "./page";

// iPhones give an empty canvas above 16.7 million pixels.
const MOST_PIXELS = 16_000_000;

function post(message) {
  const text = JSON.stringify(message);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
  else window.parent.postMessage(text, window.location.origin);
}

const newCanvas = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

const codec = {
  decode: (data, mime) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onerror = () => reject(new Error("This file cannot be opened as a photo"));
      image.onload = () => {
        const { naturalWidth, naturalHeight } = image;
        const fit = Math.min(1, Math.sqrt(MOST_PIXELS / (naturalWidth * naturalHeight)));
        const width = Math.floor(naturalWidth * fit);
        const height = Math.floor(naturalHeight * fit);
        const pixels = (longestSide = Infinity) => {
          const scale = Math.min(1, longestSide / Math.max(width, height));
          const canvas = newCanvas(Math.round(width * scale), Math.round(height * scale));
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.imageSmoothingQuality = "high";
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          return context.getImageData(0, 0, canvas.width, canvas.height);
        };
        resolve({ width, height, pixels });
      };
      image.src = `data:${mime};base64,${data}`;
    }),

  encode: ({ width, height, data }, mime, quality) =>
    new Promise((resolve, reject) => {
      const canvas = newCanvas(width, height);
      canvas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("The picture is too large for this device"));
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
          reader.readAsDataURL(blob);
        },
        mime,
        quality,
      );
    }),
};

function start() {
  const page = createPage({ cv, codec, post });
  const receive = (text) => page.receive(JSON.parse(text));
  window.artify = { receive }; // the app calls this in the WebView
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && event.origin === window.location.origin) receive(event.data);
  });
  post({ type: "ready" });
}

if (cv.Mat) start();
else cv.onRuntimeInitialized = start;
