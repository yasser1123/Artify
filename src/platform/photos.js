import * as FileSystem from "expo-file-system";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library";

const BASE64 = { encoding: FileSystem.EncodingType.Base64 };
const MOST_PIXELS = 16_000_000; // the hidden page cannot hold more, see src/engine/browser.js

// Makes the copy the editor works on: upright, in a format every phone's browser part can read
// (iPhones and some Android phones store HEIC), and not too large. The original is not touched.
export async function preparePhoto({ uri, mimeType }) {
  const format = mimeType === "image/png" || mimeType === "image/webp" ? SaveFormat.PNG : SaveFormat.JPEG;
  const options = { compress: 0.95, format };
  const copy = await manipulateAsync(uri, [], options);
  const fit = Math.sqrt(MOST_PIXELS / (copy.width * copy.height));
  if (fit >= 1) return copy.uri;
  const smaller = await manipulateAsync(copy.uri, [{ resize: { width: Math.floor(copy.width * fit) } }], options);
  return smaller.uri;
}

export async function readPhoto(uri) {
  const mime = /\.png$/i.test(uri) ? "image/png" : "image/jpeg";
  return { mime, data: await FileSystem.readAsStringAsync(uri, BASE64) };
}

// Asks for the right to add pictures, not to look at the ones that are there.
export async function maySave() {
  const { granted } = await MediaLibrary.requestPermissionsAsync(true);
  return granted;
}

export const saveFile = (uri) => MediaLibrary.saveToLibraryAsync(uri);

// The gallery only takes files, so the picture is written to one first.
export async function savePicture({ data, mime }) {
  const uri = `${FileSystem.cacheDirectory}Artify-${Date.now()}.${mime === "image/png" ? "png" : "jpg"}`;
  await FileSystem.writeAsStringAsync(uri, data, BASE64);
  try {
    await saveFile(uri);
  } finally {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}
