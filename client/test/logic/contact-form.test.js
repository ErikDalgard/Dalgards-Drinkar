import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { initContactDialog, initContactForm } from "../../public/js/contact-form.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("contact form opens as a modal and the back button closes it", () => {
    const dom = new JSDOM(html, { url: "https://example.com" });
    const dialog = dom.window.document.getElementById("contact-dialog");
    const trigger = dom.window.document.getElementById("open-contact-dialog");
    const backButton = dom.window.document.getElementById("close-contact-dialog");
    let opened = false;
    let closed = false;
    dialog.showModal = () => { opened = true; };
    dialog.close = () => { closed = true; };

    initContactDialog(dialog, trigger, backButton);
    trigger.click();
    backButton.click();

    assert.equal(opened, true);
    assert.equal(closed, true);
    dom.window.close();
});

async function submitForm(fetchResponse) {
    const dom = new JSDOM(html, { url: "https://example.com" });
    const form = dom.window.document.getElementById("contact-form");
    const button = form.querySelector('button[type="submit"]');
    const originalFetch = globalThis.fetch;
    const originalFormData = globalThis.FormData;
    const originalAlert = globalThis.alert;
    const alerts = [];
    globalThis.fetch = async (...args) => fetchResponse(...args);
    globalThis.FormData = dom.window.FormData;
    globalThis.alert = (message) => alerts.push(message);

    try {
        initContactForm(form);
        form.reportValidity = () => true;
        form.querySelector('[name="message"]').value = "A drink idea";
        form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
        await new Promise((resolve) => setImmediate(resolve));
        return { dom, form, button, alerts };
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.FormData = originalFormData;
        globalThis.alert = originalAlert;
    }
}

test("contact form reports success and resets submitted fields", async () => {
    const { dom, form } = await submitForm(async (url, options) => {
        assert.equal(url, "https://api.web3forms.com/submit");
        assert.equal(options.method, "POST");
        assert.equal(options.body.get("access_key"), "a1b67833-dad9-46e5-a24f-7e51265534eb");
        assert.equal(options.body.get("message"), "A drink idea");
        return { ok: true, json: async () => ({ success: true }) };
    });

    assert.equal(form.closest(".contact-form-view").hidden, true);
    assert.equal(dom.window.document.getElementById("contact-success").hidden, false);
    assert.equal(form.querySelector('[name="name"]').value, "");
    dom.window.close();
});

test("contact form alerts on Web3Forms errors without status text", async () => {
    const { dom, form, button, alerts } = await submitForm(async () => ({
        ok: false,
        json: async () => ({ success: false, message: "Ogiltig nyckel" }),
    }));

    assert.deepEqual(alerts, ["Ogiltig nyckel"]);
    assert.equal(form.querySelector(".contact-form-status"), null);
    assert.equal(button.disabled, false);
    dom.window.close();
});
