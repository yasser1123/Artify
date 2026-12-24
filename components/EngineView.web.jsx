import { Asset } from "expo-asset";
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

const page = require("../assets/engine/engine.html");

// The same hidden page as on a phone, in an iframe. It lets the real screen run in a browser.
const EngineView = forwardRef(function EngineView({ onMessage }, ref) {
  const frame = useRef(null);
  const [uri, setUri] = useState(null);

  useEffect(() => {
    const listen = (event) => {
      if (event.source === frame.current?.contentWindow) onMessage(event.data);
    };
    window.addEventListener("message", listen);
    setUri(Asset.fromModule(page).uri); // only now, so the first message is not missed
    return () => window.removeEventListener("message", listen);
  }, [onMessage]);

  useImperativeHandle(ref, () => ({
    send: (message) => frame.current?.contentWindow.postMessage(JSON.stringify(message), window.location.origin),
  }), []);

  if (!uri) return null;
  return (
    <iframe
      ref={frame}
      src={uri}
      title="Image engine"
      aria-hidden
      tabIndex={-1}
      style={{ position: "absolute", opacity: 0, height: 0, width: 0, border: 0 }}
    />
  );
});

export default EngineView;
