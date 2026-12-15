import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("iOS drink opening keeps poster and native play control until playback starts", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const { window } = new JSDOM(html);
  const video = window.document.querySelector("video");
  const button = window.document.getElementById("modal-fullscreen");
  video.src = "drink.mp4";
  video.poster = "cover.jpg";
  const calls = [];
  Object.defineProperty(video, "paused", { configurable: true, value: true });
  video.play = () => { calls.push("play"); return Promise.resolve(); };
  video.webkitEnterFullscreen = () => { calls.push("fullscreen"); };
  setupIOSFullscreen(video, button, { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 });
  assert.equal(video.controls, true);
  assert.equal(video.playsInline, true);
  assert.equal(video.poster, "cover.jpg");
  assert.equal(button.hidden, true);

  video.dispatchEvent(new window.Event("play"));
  assert.equal(button.hidden, false);
  button.click();
  assert.deepEqual(calls, ["play", "fullscreen"]);
});

test("iOS fullscreen control stays hidden without playback", () => {
  const { window } = new JSDOM("<video></video><button hidden></button>");
  const video = window.document.querySelector("video");
  const button = window.document.querySelector("button");
  let fullscreenCalls = 0;
  video.webkitEnterFullscreen = () => { fullscreenCalls += 1; };
  setupIOSFullscreen(video, button, { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 });
  assert.equal(button.hidden, true);
  assert.equal(fullscreenCalls, 0);
});
