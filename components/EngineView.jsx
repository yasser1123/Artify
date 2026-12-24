import { Asset } from "expo-asset";
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { WebView } from "react-native-webview";

const page = require("../assets/engine/engine.html");

// The hidden page that runs OpenCV.js. Nobody sees it: it only takes messages and answers them.
// The page is a file inside the app, so it opens with no internet.
const EngineView = forwardRef(function EngineView({ onMessage, onStopped }, ref) {
  const webView = useRef(null);
  const [uri, setUri] = useState(null);
  const [run, setRun] = useState(0);

  useEffect(() => {
    Asset.fromModule(page)
      .downloadAsync() // copies it out of the app package, nothing is downloaded
      .then(({ localUri }) => setUri(localUri))
      .catch((error) => console.error("The image engine could not be unpacked:", error));
  }, []);

  useImperativeHandle(ref, () => ({
    send(message) {
      // Twice, because the JSON text itself has to become a piece of JavaScript.
      const text = JSON.stringify(JSON.stringify(message));
      webView.current?.injectJavaScript(`window.artify.receive(${text}); true;`);
    },
  }), []);

  // Phones stop a page that uses too much memory. A new one takes its place.
  const restart = () => {
    onStopped();
    setRun((number) => number + 1);
  };

  if (!uri) return null;
  return (
    <WebView
      key={run}
      ref={webView}
      source={{ uri }}
      originWhitelist={["file://*"]}
      allowFileAccess
      onMessage={(event) => onMessage(event.nativeEvent.data)}
      onRenderProcessGone={restart}
      onContentProcessDidTerminate={restart}
      containerStyle={{ position: "absolute", height: 0, width: 0 }}
      style={{ opacity: 0, height: 0, width: 0 }}
    />
  );
});

export default EngineView;
