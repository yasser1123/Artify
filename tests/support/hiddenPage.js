import { createPage } from "../../src/engine/page";

// A photo file for the tests: the size on the first line, then the plain pixels, as base64.
export function toFile({ width, height, data }) {
  return Buffer.concat([Buffer.from(`${width} ${height}\n`), Buffer.from(data)]).toString("base64");
}

export function fromFile(base64) {
  const bytes = Buffer.from(base64, "base64");
  const end = bytes.indexOf("\n");
  const [width, height] = bytes.toString("latin1", 0, end).split(" ").map(Number);
  if (!width || !height) throw new Error("This file cannot be opened as a photo");
  return { width, height, data: new Uint8ClampedArray(bytes.subarray(end + 1)) };
}

// Stands in for the WebView. Behind it runs the real page code with the real OpenCV. Only the
// reading and writing of photo files, which needs a browser, is replaced.
export function fakeWebView(cv) {
  const sent = []; // everything the app sent, as text, the way a WebView gets it
  const made = []; // the file types the page was asked to write
  let page = null;

  const codec = {
    decode: async (data) => {
      const photo = fromFile(data);
      const pixels = (longestSide = Infinity) => {
        const scale = Math.min(1, longestSide / Math.max(photo.width, photo.height));
        if (scale === 1) return photo;
        const full = cv.matFromImageData(photo);
        const small = new cv.Mat();
        cv.resize(full, small, new cv.Size(photo.width * scale, photo.height * scale), 0, 0, cv.INTER_AREA);
        const picture = { width: small.cols, height: small.rows, data: new Uint8ClampedArray(small.data) };
        [full, small].forEach((mat) => mat.delete());
        return picture;
      };
      return { width: photo.width, height: photo.height, pixels };
    },
    encode: async (picture, mime) => {
      made.push(mime);
      return toFile(picture);
    },
  };

  const webView = {
    sent,
    made,
    onMessage: null,
    send(message) {
      const text = JSON.stringify(message);
      sent.push(text);
      const receiver = page;
      setTimeout(() => receiver?.receive(JSON.parse(text)), 0);
    },
    // Loads the page. A second call is what a phone does after it had to stop the first one.
    load() {
      const thisPage = createPage({ cv, codec, post: (message) => {
        if (page === thisPage) webView.onMessage(JSON.stringify(message));
      } });
      page = thisPage;
      webView.onMessage(JSON.stringify({ type: "ready" }));
    },
    crash() {
      page = null;
    },
  };
  return webView;
}
