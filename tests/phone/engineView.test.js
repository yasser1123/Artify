import React, { createRef } from "react";
import renderer, { act } from "react-test-renderer";
import EngineView from "../../components/EngineView";

const mockInject = jest.fn();
jest.mock("react-native-webview", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  return {
    WebView: forwardRef(function WebView(props, ref) {
      useImperativeHandle(ref, () => ({ injectJavaScript: mockInject }));
      return null;
    }),
  };
});
jest.mock("expo-asset", () => ({
  Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: "file:///cache/engine.html" }) }) },
}));

async function show(props) {
  const ref = createRef();
  let view;
  await act(async () => {
    view = renderer.create(<EngineView ref={ref} onMessage={() => {}} onStopped={() => {}} {...props} />);
  });
  return { ref, webView: () => view.root.findByType(require("react-native-webview").WebView) };
}

test("the hidden page is a file inside the app, not an address on the internet", async () => {
  const { webView } = await show();
  expect(webView().props.source).toEqual({ uri: "file:///cache/engine.html" });
  expect(webView().props.originWhitelist).toEqual(["file://*"]);
  expect(webView().props.allowFileAccess).toBe(true);
});

test("a message reaches the page exactly as it was sent", async () => {
  const { ref } = await show();
  const message = { type: "preview", id: 7, data: "quotes \" ' ` and \\ and \u2028 and </script> and ${x}" };
  ref.current.send(message);
  const window = { artify: { receive: jest.fn() } };
  new Function("window", mockInject.mock.lastCall[0])(window);
  expect(JSON.parse(window.artify.receive.mock.calls[0][0])).toEqual(message);
});

test("messages from the page are passed on as text", async () => {
  const onMessage = jest.fn();
  const { webView } = await show({ onMessage });
  webView().props.onMessage({ nativeEvent: { data: '{"type":"ready"}' } });
  expect(onMessage).toHaveBeenCalledWith('{"type":"ready"}');
});

test.each(["onRenderProcessGone", "onContentProcessDidTerminate"])("%s starts a new page and says so", async (event) => {
  const onStopped = jest.fn();
  const { webView } = await show({ onStopped });
  const first = webView();
  await act(async () => first.props[event]());
  expect(onStopped).toHaveBeenCalledTimes(1);
  expect(() => first.props).toThrow(); // the old one is gone
  expect(webView().props.source).toEqual({ uri: "file:///cache/engine.html" });
});
