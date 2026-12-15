import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { setupIOSFullscreen } from "../../public/js/dialogs.js";

test("fullscreen control stays hidden outside iOS", () => {
  const { window } = new JSDOM("<video></video><button></button>");
  const video = window.document.querySelector("video");
  const button = window.document.querySelector("button");
  button.hidden = false;
  setupIOSFullscreen(video, button, { userAgent: "Android", platform: "Linux", maxTouchPoints: 0 });
  assert.equal(button.hidden, true);
});

test("iOS fullscreen control calls native fullscreen playback", () => {
  const { window } = new JSDOM("<video></video><button hidden></button>");
  const video = window.document.querySelector("video");
  const button = window.document.querySelector("button");
  let fullscreenCalls = 0;
  Object.defineProperty(video, "readyState", { configurable: true, value: 1 });
  video.webkitEnterFullscreen = () => { fullscreenCalls += 1; };
  const setVisible = setupIOSFullscreen(video, button, { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 });
  setVisible(true);
  assert.equal(button.hidden, false);
  button.click();
  assert.equal(fullscreenCalls, 1);
});
