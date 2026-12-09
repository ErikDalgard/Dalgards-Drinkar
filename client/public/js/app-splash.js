(() => {
  if (!document.documentElement.classList.contains("is-standalone")) return;

  let visibleAt = null;
  requestAnimationFrame(() => {
    visibleAt = Date.now();
  });

  let dismissScheduled = false;
  const dismissSplash = () => {
    if (dismissScheduled) return;
    const splash = document.getElementById("app-splash");
    if (!splash) return;
    dismissScheduled = true;
    splash.classList.add("is-dismissing");
    document.documentElement.classList.add("splash-dismissing");
    window.setTimeout(() => splash.remove(), 350);
  };

  document.addEventListener("app:initial-render", () => {
    const elapsed = visibleAt ? Date.now() - visibleAt : 0;
    window.setTimeout(dismissSplash, Math.max(0, 1100 - elapsed));
  }, { once: true });

  window.setTimeout(dismissSplash, 3000);
})();