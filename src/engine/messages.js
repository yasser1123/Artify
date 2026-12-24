// What the app and the hidden page say to each other. Every message is JSON text.
//
// App to page:
//   photo    id, mime, data            opens a photo, sent once and cut into pieces
//   preview  id, photo, settings       wants a small picture for the screen
//   save     id, photo, settings       wants the full-size picture
// Page to app:
//   ready                              OpenCV has loaded
//   done     id, and the result        a picture is cut into pieces too
//   failed   id, reason
//
// `id` is the number of the request and `photo` is the id of the request that opened the photo.
// An answer whose id nobody waits for any more is late, and is ignored.

// A photo is several megabytes of base64 text. Short pieces keep each message within what
// phones accept.
const PIECE = 512 * 1024;

export function inPieces(message, size = PIECE) {
  const data = message.data ?? "";
  const parts = Math.max(1, Math.ceil(data.length / size));
  return Array.from({ length: parts }, (_, part) => ({
    ...message,
    part,
    parts,
    data: data.slice(part * size, (part + 1) * size),
  }));
}

// Give it every piece. It returns the whole message with the last one and null before that.
// Pieces arrive in order, so one that does not fit belongs to a message that was cut off.
export function pieceCollector() {
  let id = null;
  let pieces = [];
  return (message) => {
    if (message.part === 0) {
      id = message.id;
      pieces = [];
    }
    if (message.id !== id || message.part !== pieces.length) return null;
    pieces.push(message.data);
    if (pieces.length < message.parts) return null;
    const { part, parts, ...whole } = message;
    whole.data = pieces.join("");
    id = null;
    pieces = [];
    return whole;
  };
}
