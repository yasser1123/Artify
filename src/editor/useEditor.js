import { useEffect, useRef, useState } from "react";
import { NEUTRAL, sameSettings } from "../engine/settings";
import { notify } from "../platform/notify";
import { maySave, readPhoto, savePicture } from "../platform/photos";
import { createBridge } from "./bridge";
import { canRedo, canUndo, change, redo, reset, startHistory, undo } from "./history";

// Everything the editor screen knows about one photo: which edits are set, what it looks like
// with them, and how to save it. `engine` is a ref to the hidden EngineView.
export function useEditor(photoUri, engine) {
  const [history, setHistory] = useState(startHistory);
  const [dragged, setDragged] = useState(null); // the slider that is moving right now
  const [picture, setPicture] = useState({ id: 0, uri: photoUri }); // the photo itself, until the first edit
  const [saving, setSaving] = useState(false);
  const [bridge] = useState(() => createBridge((message) => engine.current?.send(message)));
  const opening = useRef(null);
  const asked = useRef(NEUTRAL); // the settings of the last preview we asked for

  const settings = dragged ? { ...history.present, ...dragged } : history.present;

  useEffect(() => {
    let closed = false;
    opening.current = readPhoto(photoUri).then((photo) => (closed ? null : bridge.openPhoto(photo)));
    opening.current.catch((error) => {
      if (closed) return;
      console.error("Open error:", error);
      notify("Error", "This photo could not be opened for editing.");
    });
    return () => {
      closed = true;
      bridge.close();
    };
  }, [bridge, photoUri]);

  useEffect(() => {
    if (sameSettings(settings, asked.current)) return;
    asked.current = settings;
    opening.current
      .then(() => bridge.preview(settings))
      .then((result) => {
        if (!result) return; // a newer preview is on its way
        setPicture({ id: result.id, uri: `data:${result.mime};base64,${result.data}`, level: result.level });
      })
      .catch((error) => {
        console.error("Edit error:", error);
        notify("Error", "This edit could not be applied.");
      });
  }, [bridge, settings]);

  async function save() {
    setSaving(true);
    try {
      if (!(await maySave())) {
        notify("Error", "You need to allow gallery access to save the image.");
        return;
      }
      await opening.current;
      const file = await bridge.save(history.present);
      if (!file) return; // the editor was closed
      await savePicture(file);
      notify("Success", "Image saved to your gallery!");
    } catch (error) {
      console.error("Save error:", error);
      notify("Error", "Failed to save the image.");
    } finally {
      setSaving(false);
    }
  }

  return {
    bridge,
    picture,
    settings,
    committed: history.present, // the settings without the slider that is moving
    saving,
    save,
    // `drag` shows an edit while the finger is still down. `change` makes it a step in the history.
    drag: setDragged,
    change(edit) {
      setDragged(null);
      setHistory((now) => change(now, edit));
    },
    reset: () => setHistory(reset),
    undo: canUndo(history) ? () => setHistory(undo) : null,
    redo: canRedo(history) ? () => setHistory(redo) : null,
  };
}
