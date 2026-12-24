import * as FileSystem from "expo-file-system";
import { manipulateAsync } from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library";
import { maySave, preparePhoto, readPhoto, savePicture } from "../../src/platform/photos";

// The phone's own parts, replaced by a list of what was asked of them.
let calls;
jest.mock("expo-file-system", () => ({
  EncodingType: { Base64: "base64" },
  cacheDirectory: "file:///cache/",
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));
jest.mock("expo-media-library", () => ({ requestPermissionsAsync: jest.fn(), saveToLibraryAsync: jest.fn() }));
jest.mock("expo-image-manipulator", () => ({ manipulateAsync: jest.fn(), SaveFormat: { PNG: "png", JPEG: "jpeg" } }));

beforeEach(() => {
  jest.resetAllMocks();
  calls = [];
  FileSystem.writeAsStringAsync.mockImplementation(async (uri, data, options) => calls.push(["write", uri, data, options.encoding]));
  FileSystem.deleteAsync.mockImplementation(async (uri) => calls.push(["delete", uri]));
  MediaLibrary.saveToLibraryAsync.mockImplementation(async (uri) => calls.push(["gallery", uri]));
});

test("saving writes a real file, gives that to the gallery and cleans up", async () => {
  await savePicture({ data: "QUJD", mime: "image/jpeg" });
  const [, uri] = calls[0];
  expect(uri).toMatch(/^file:\/\/\/cache\/Artify-\d+\.jpg$/);
  expect(calls).toEqual([["write", uri, "QUJD", "base64"], ["gallery", uri], ["delete", uri]]);
});

test("a PNG is saved as a PNG", async () => {
  await savePicture({ data: "QUJD", mime: "image/png" });
  expect(calls[1][1]).toMatch(/\.png$/);
});

test("when the gallery refuses, the error is passed on and the file is still cleaned up", async () => {
  MediaLibrary.saveToLibraryAsync.mockRejectedValue(new Error("no space left"));
  await expect(savePicture({ data: "QUJD", mime: "image/jpeg" })).rejects.toThrow("no space left");
  expect(calls.map(([what]) => what)).toEqual(["write", "delete"]);
});

test("saving only asks for the right to add pictures", async () => {
  MediaLibrary.requestPermissionsAsync.mockResolvedValue({ granted: true });
  expect(await maySave()).toBe(true);
  expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalledWith(true);
});

test("a photo is read as base64 with the right type", async () => {
  FileSystem.readAsStringAsync.mockResolvedValue("QUJD");
  expect(await readPhoto("file:///cache/a.jpg")).toEqual({ mime: "image/jpeg", data: "QUJD" });
  expect(await readPhoto("file:///cache/a.PNG")).toEqual({ mime: "image/png", data: "QUJD" });
});

test("the working copy is JPEG, or PNG when the photo can have transparency", async () => {
  manipulateAsync.mockResolvedValue({ uri: "file:///copy", width: 4000, height: 3000 });
  await preparePhoto({ uri: "file:///a.heic", mimeType: "image/heic" });
  await preparePhoto({ uri: "file:///a.png", mimeType: "image/png" });
  expect(manipulateAsync.mock.calls.map(([, , options]) => options.format)).toEqual(["jpeg", "png"]);
});

test("a photo above 16 megapixels is made to fit", async () => {
  manipulateAsync
    .mockResolvedValueOnce({ uri: "file:///large", width: 8000, height: 6000 })
    .mockResolvedValueOnce({ uri: "file:///fits" });
  expect(await preparePhoto({ uri: "file:///a.jpg" })).toBe("file:///fits");
  const [uri, [{ resize }]] = manipulateAsync.mock.calls[1];
  expect(uri).toBe("file:///large");
  expect(resize.width * (resize.width * 6000) / 8000).toBeLessThanOrEqual(16_000_000);
  expect(resize.width).toBe(4618);
});
