import { createBridge } from "../src/editor/bridge";
import { NEUTRAL } from "../src/engine/settings";
import { fakeWebView, fromFile, toFile } from "./support/hiddenPage";
import { loadOpenCv } from "./support/opencv";
import { atLeft, LEFT, noisyEdge, paint, twoColours } from "./support/pictures";

const settings = (some) => ({ ...NEUTRAL, ...some });
const photoFile = (left) => ({ data: toFile(twoColours(left)), mime: "image/jpeg" });
const leftColour = (answer) => atLeft(fromFile(answer.data));

describe("with the real page code and the real OpenCV behind it", () => {
  let cv;
  let webView;
  let bridge;
  beforeAll(async () => {
    ({ cv } = await loadOpenCv());
  });
  beforeEach(() => {
    webView = fakeWebView(cv);
    bridge = createBridge(webView.send);
    webView.onMessage = bridge.receive;
  });
  afterEach(() => bridge.close());

  test("the photo crosses once, after that only settings do", async () => {
    webView.load();
    const opened = await bridge.openPhoto(photoFile(LEFT));
    expect([opened.width, opened.height]).toEqual([40, 20]);
    const photoMessages = webView.sent.length;
    for (const brightness of [10, 20, 30, 40, 50]) await bridge.preview(settings({ brightness }));
    const later = webView.sent.slice(photoMessages);
    expect(later).toHaveLength(5);
    for (const text of later) expect(text.length).toBeLessThan(300);
  });

  test("every preview starts from the original, with all settings", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    expect(leftColour(await bridge.preview(settings({ brightness: 50 })))).toEqual([250, 150, 100, 255]);
    expect(leftColour(await bridge.preview(settings({ brightness: 50, saturation: -100 })))).toEqual([174, 174, 174, 255]);
    expect(leftColour(await bridge.preview(NEUTRAL))).toEqual(LEFT);
  });

  test("requests made before the page is ready are kept and answered", async () => {
    const opened = bridge.openPhoto(photoFile(LEFT));
    const preview = bridge.preview(settings({ filter: "sepia" }));
    expect(webView.sent).toHaveLength(0);
    webView.load();
    expect((await opened).width).toBe(40);
    expect(leftColour(await preview)).toEqual([165, 147, 114, 255]);
  });

  test("a second photo shows the second photo", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    await bridge.preview(settings({ brightness: 50 }));
    const unfinished = bridge.preview(settings({ filter: "sepia" }));
    await bridge.openPhoto(photoFile([10, 120, 30, 255]));
    expect(await unfinished).toBeNull(); // nobody needs the first photo in sepia any more
    expect(leftColour(await bridge.preview(settings({ brightness: 50 })))).toEqual([60, 170, 80, 255]);
  });

  test("a new blur or sharpness replaces the one the page still remembers", async () => {
    webView.load();
    const photo = toFile(noisyEdge());
    await bridge.openPhoto({ data: photo, mime: "image/jpeg" });
    const soft = await bridge.preview(settings({ blur: "gaussian" }));
    const smooth = await bridge.preview(settings({ blur: "bilateral" }));
    const sharp = await bridge.preview(settings({ sharpness: 80 }));
    const none = await bridge.preview(NEUTRAL);
    expect(new Set([soft, smooth, sharp, none].map(({ data }) => data)).size).toBe(4);
    expect(none.data).toBe(photo);
  });

  test("the page refuses to edit a photo that is not the open one", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    const answer = new Promise((resolve) => (webView.onMessage = (text) => resolve(JSON.parse(text))));
    webView.send({ type: "preview", id: 99, photo: 98, settings: NEUTRAL });
    expect(await answer).toEqual({ type: "failed", id: 99, reason: "This photo is not open" });
  });

  test("a photo that cannot be read is an error, and the next photo works", async () => {
    webView.load();
    const broken = { data: Buffer.from("not a photo").toString("base64"), mime: "image/jpeg" };
    await expect(bridge.openPhoto(broken)).rejects.toThrow("cannot be opened as a photo");
    await bridge.openPhoto(photoFile(LEFT));
    expect(leftColour(await bridge.preview(NEUTRAL))).toEqual(LEFT);
  });

  test("a failed edit is an error with a reason, and the next edit works", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    await expect(bridge.preview(settings({ filter: "sepai" }))).rejects.toThrow('Unknown filter: "sepai"');
    expect(leftColour(await bridge.preview(settings({ filter: "sepia" })))).toEqual([165, 147, 114, 255]);
  });

  test("OpenCV's own errors arrive as text", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    const { transform } = cv;
    cv.transform = (from, to) => cv.cvtColor(from, to, cv.COLOR_BGR5652RGB); // fails on this picture
    try {
      await expect(bridge.preview(settings({ filter: "sepia" }))).rejects.toThrow(/OpenCV/);
    } finally {
      cv.transform = transform;
    }
  });

  test("when the phone restarts the page, the photo is sent again and the work goes on", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    webView.crash();
    bridge.stopped();
    const preview = bridge.preview(settings({ filter: "sepia" }));
    webView.load();
    expect(leftColour(await preview)).toEqual([165, 147, 114, 255]);
  });

  test("saving gives the full size, the preview a smaller one", async () => {
    webView.load();
    await bridge.openPhoto({ data: toFile(paint(2000, 1000, () => [90, 90, 90, 255])), mime: "image/jpeg" });
    const shown = await bridge.preview(settings({ turns: 1 }));
    expect([shown.width, shown.height]).toEqual([640, 1280]);
    const saved = await bridge.save(settings({ turns: 1 }));
    expect([saved.width, saved.height]).toEqual([1000, 2000]);
    const picture = fromFile(saved.data); // 11 MB of text, so it came in pieces
    expect([picture.width, picture.height, picture.data.length]).toEqual([1000, 2000, 8_000_000]);
  });

  test("the file type fits the picture", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    await bridge.save(NEUTRAL);
    await bridge.save(settings({ threshold: "auto" })); // JPEG would add greys
    await bridge.openPhoto(photoFile([200, 100, 50, 0]));
    await bridge.save(NEUTRAL); // JPEG has no transparency
    expect(webView.made).toEqual(["image/jpeg", "image/png", "image/png"]);
  });

  test("the saved threshold uses the level that was on the screen", async () => {
    webView.load();
    await bridge.openPhoto(photoFile(LEFT));
    const { level } = await bridge.preview(settings({ threshold: "auto" }));
    const automatic = await bridge.save(settings({ threshold: "auto" }));
    const chosen = await bridge.save(settings({ threshold: level }));
    expect(automatic.data).toBe(chosen.data);
  });
});

describe("order and lost answers", () => {
  // Here the test plays the page by hand.
  let sent;
  let bridge;
  const say = (message) => bridge.receive(JSON.stringify(message));
  const done = (request, extra) => say({ type: "done", id: request.id, part: 0, parts: 1, data: "", ...extra });
  const last = () => sent[sent.length - 1];

  beforeEach(() => {
    jest.useFakeTimers();
    sent = [];
    bridge = createBridge((message) => sent.push(message));
  });
  afterEach(() => {
    bridge.close();
    jest.useRealTimers();
  });

  async function open() {
    say({ type: "ready" });
    const opening = bridge.openPhoto({ data: "abc", mime: "image/jpeg" });
    done(last());
    await opening;
    sent.length = 0;
  }

  test("while the page works, only the newest preview is kept", async () => {
    await open();
    const [first, second, third] = [10, 20, 30].map((brightness) => bridge.preview(settings({ brightness })));
    expect(sent).toHaveLength(1);
    done(sent[0], { data: "first" });
    expect((await first).data).toBe("first");
    expect(await second).toBeNull();
    await jest.advanceTimersByTimeAsync(0);
    expect(sent.map((message) => message.settings.brightness)).toEqual([10, 30]);
    done(sent[1], { data: "third" });
    expect((await third).data).toBe("third");
  });

  test("an answer that comes too late is ignored", async () => {
    await open();
    const slow = bridge.preview(settings({ brightness: 10 }));
    const failure = expect(slow).rejects.toThrow("The image engine did not answer");
    await jest.advanceTimersByTimeAsync(30_000);
    await failure;
    const next = bridge.preview(settings({ brightness: 20 }));
    done(sent[0], { data: "too late" });
    done(sent[1], { data: "in time" });
    expect((await next).data).toBe("in time");
  });

  test("an answer about the first photo is ignored once a second one is open", async () => {
    await open();
    const forFirst = bridge.preview(settings({ brightness: 10 }));
    const opening = bridge.openPhoto({ data: "def", mime: "image/jpeg" });
    done(sent[0], { data: "first photo" });
    expect(await forFirst).toBeNull();
    done(last());
    await opening;
    const forSecond = bridge.preview(settings({ brightness: 10 }));
    expect(last().photo).not.toBe(sent[0].photo);
    done(last(), { data: "second photo" });
    expect((await forSecond).data).toBe("second photo");
  });

  test("a page that never loads is an error, not an endless wait", async () => {
    const opening = expect(bridge.openPhoto({ data: "abc", mime: "image/jpeg" })).rejects.toThrow("did not answer");
    await jest.advanceTimersByTimeAsync(30_000);
    await opening;
  });

  test("an edit that stops the page twice is given up", async () => {
    await open();
    const saving = expect(bridge.save(NEUTRAL)).rejects.toThrow("may be too large for this device");
    for (let i = 0; i < 2; i++) {
      bridge.stopped();
      say({ type: "ready" });
    }
    await saving;
    expect(sent.filter((message) => message.type === "save")).toHaveLength(2);
  });

  test("a photo that stops the page twice is not sent again when a new page starts", async () => {
    say({ type: "ready" });
    const opening = expect(bridge.openPhoto({ data: "abc", mime: "image/jpeg" })).rejects.toThrow("may be too large");
    for (let i = 0; i < 2; i++) {
      bridge.stopped();
      say({ type: "ready" });
    }
    await opening;
    bridge.stopped();
    say({ type: "ready" });
    expect(sent.filter((message) => message.type === "photo")).toHaveLength(2);
  });

  test("an edit or a save that comes after closing ends quietly too", async () => {
    await open();
    bridge.close();
    expect(await bridge.preview(NEUTRAL)).toBeNull();
    expect(await bridge.save(NEUTRAL)).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test("closing the editor ends every wait quietly", async () => {
    await open();
    const answers = [bridge.preview(NEUTRAL), bridge.preview(NEUTRAL), bridge.save(NEUTRAL)];
    bridge.close();
    expect(await Promise.all(answers)).toEqual([null, null, null]);
    done(sent[0], { data: "late" });
  });
});
