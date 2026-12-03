export function initContactForm(form) {
    if (!form) return;

    const submitButton = form.querySelector('button[type="submit"]');
    const formView = form.closest(".contact-form-view");
    const successView = form.closest(".contact-dialog-content")?.querySelector(".contact-success");
    if (!submitButton || !formView || !successView) {
        console.error("Contact form is missing required elements.");
        return;
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        submitButton.disabled = true;

        try {
            let response;
            try {
                response = await fetch(form.action, {
                    method: "POST",
                    body: new FormData(form),
                    headers: { Accept: "application/json" },
                });
            } catch (error) {
                console.error("Contact form request failed:", error);
                globalThis.alert("Något gick fel. Kontrollera anslutningen och försök igen.");
                return;
            }

            let result;
            try {
                result = await response.json();
            } catch (error) {
                console.error("Could not read the contact form response:", error);
                globalThis.alert("Ett oväntat svar kom tillbaka. Försök igen.");
                return;
            }

            if (!response.ok || !result.success) {
                const message = result.message || "Meddelandet kunde inte skickas. Försök igen.";
                console.error("Contact form submission was rejected:", message);
                globalThis.alert(message);
                return;
            }

            form.reset();
            formView.hidden = true;
            successView.hidden = false;
        } finally {
            submitButton.disabled = false;
        }
    });
}

export function initContactDialog(dialog, trigger, backButton) {
    if (!dialog || !trigger || !backButton) return;

    trigger.addEventListener("click", () => dialog.showModal());
    backButton.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
        const formView = dialog.querySelector(".contact-form-view");
        const successView = dialog.querySelector(".contact-success");
        if (formView && successView) {
            formView.hidden = false;
            successView.hidden = true;
        }
    });
}

if (typeof document !== "undefined") {
    initContactForm(document.getElementById("contact-form"));
    initContactDialog(
        document.getElementById("contact-dialog"),
        document.getElementById("open-contact-dialog"),
        document.getElementById("close-contact-dialog"),
    );
}
