import { inPieces, pieceCollector } from "../engine/messages";

const PATIENCE = 30_000; // a slow phone needs some seconds to load OpenCV the first time
const SAVE_PATIENCE = 120_000;
const MOST_TRIES = 2;

// The app's side of the conversation with the hidden page. `send` hands one message to the page
// and `receive` takes every message that comes out of it.
//
// Every request gives a promise. It fails with a reason, or gives null when nobody needs the
// answer any more: a newer preview was asked for, or another photo was opened.
export function createBridge(send) {
  const waiting = new Map();
  let ready = false;
  let lastId = 0;
  let photo = null;
  let previewing = false;
  let nextPreview = null;

  function settle(request, how, value) {
    clearTimeout(request.timer);
    waiting.delete(request.message.id);
    request[how](value);
  }

  // Before the page is ready this only starts the clock. Everything still waiting is sent then.
  function deliver(request) {
    const { message, patience } = request;
    clearTimeout(request.timer);
    request.timer = setTimeout(
      () => settle(request, "reject", new Error("The image engine did not answer")),
      patience,
    );
    if (!ready) return;
    if (request.tries === MOST_TRIES) {
      // It took the page down twice, so a third time would only repeat that for ever.
      if (message === photo) photo = null;
      settle(request, "reject", new Error("The image engine stopped. The photo may be too large for this device"));
      return;
    }
    request.tries += 1;
    if (message.type === "photo") inPieces(message).forEach(send);
    else send(message);
  }

  function ask(message, patience) {
    return new Promise((resolve, reject) => {
      const request = { message, patience, resolve, reject, tries: 0, collect: pieceCollector() };
      waiting.set(message.id, request);
      deliver(request);
    });
  }

  function dropEverything() {
    for (const request of [...waiting.values()]) settle(request, "resolve", null);
    nextPreview?.resolve(null);
    nextPreview = null;
  }

  // The page says this once it has loaded, and again if the phone had to restart it.
  function onReady() {
    ready = true;
    const unanswered = [...waiting.values()];
    if (photo && !waiting.has(photo.id)) inPieces(photo).forEach(send); // a new page has no photo
    unanswered.forEach(deliver);
  }

  const bridge = {
    receive(text) {
      const message = JSON.parse(text);
      if (message.type === "ready") {
        onReady();
        return;
      }
      const request = waiting.get(message.id);
      if (!request) return; // late
      if (message.type === "failed") {
        settle(request, "reject", new Error(message.reason));
        return;
      }
      const whole = request.collect(message);
      if (whole) settle(request, "resolve", whole);
    },

    // The page is gone. Hold everything until a new one says it is ready.
    stopped() {
      ready = false;
    },

    openPhoto({ data, mime }) {
      dropEverything();
      photo = { type: "photo", id: ++lastId, data, mime };
      return ask(photo, PATIENCE);
    },

    // One preview at a time. While the page works, only the newest wish is kept,
    // so dragging a slider never builds up a queue.
    preview(settings) {
      if (!photo) return Promise.resolve(null); // the editor was closed in the meantime
      if (previewing) {
        nextPreview?.resolve(null);
        return new Promise((resolve, reject) => {
          nextPreview = { settings, resolve, reject };
        });
      }
      previewing = true;
      return ask({ type: "preview", id: ++lastId, photo: photo.id, settings }, PATIENCE).finally(() => {
        previewing = false;
        if (!nextPreview) return;
        const { settings: newest, resolve, reject } = nextPreview;
        nextPreview = null;
        bridge.preview(newest).then(resolve, reject);
      });
    },

    save(settings) {
      if (!photo) return Promise.resolve(null);
      return ask({ type: "save", id: ++lastId, photo: photo.id, settings }, SAVE_PATIENCE);
    },

    close() {
      dropEverything();
      photo = null;
    },
  };
  return bridge;
}
