// The browser version of photos.js. "Save to gallery" becomes a download.

const load = async (uri) => (await fetch(uri)).blob();

// A short address, because the editor gets it in the page's own address.
export const preparePhoto = async ({ uri }) => URL.createObjectURL(await load(uri));

export async function readPhoto(uri) {
  const blob = await load(uri);
  const address = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { mime: blob.type, data: address.slice(address.indexOf(",") + 1) };
}

export const maySave = async () => true;

function download(uri, name) {
  const link = Object.assign(document.createElement("a"), { href: uri, download: name });
  link.click();
}

export const saveFile = async (uri) => download(uri, `Artify-${Date.now()}.jpg`);

export async function savePicture({ data, mime }) {
  const uri = URL.createObjectURL(await load(`data:${mime};base64,${data}`));
  download(uri, `Artify-${Date.now()}.${mime === "image/png" ? "png" : "jpg"}`);
  setTimeout(() => URL.revokeObjectURL(uri), 60_000);
}
