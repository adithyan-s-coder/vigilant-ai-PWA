/* pwa.js — VIGILANT AI Engine Progressive Web App controller
 * Provides:
 *  - Global Service Worker registration (scope: "/") on every page incl. login
 *  - Flipkart-style smart install banner & [data-pwa-install] button wiring
 *  - iOS Safari "Add to Home Screen" step-by-step modal guide
 *  - Live "Update available" toast when Vercel deploys a new version
 *  - Live Offline / Reconnected connection status pill
 *  - Safe API cache clearing on logout
 */
(function () {
  "use strict";

  const DISMISS_KEY = "vigilant_pwa_install_dismissed_at";
  const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
  const IOS_BANNER_DELAY_MS = 2800;

  let deferredPrompt = null;
  let swRegistration = null;
  let refreshing = false;

  function isStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: window-controls-overlay)").matches ||
      window.navigator.standalone === true
    );
  }

  function isIosSafari() {
    const ua = window.navigator.userAgent || "";
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isWebkit = /webkit/i.test(ua);
    const isOtherBrowser = /crios|fxios|edgios|opios/i.test(ua);
    return isIos && isWebkit && !isOtherBrowser;
  }

  function wasRecentlyDismissed() {
    try {
      const ts = Number(localStorage.getItem(DISMISS_KEY) || "0");
      return ts > 0 && Date.now() - ts < DISMISS_COOLDOWN_MS;
    } catch (e) {
      return false;
    }
  }

  function markDismissed() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch (e) {
      /* ignore storage errors */
    }
  }

  function toast(msg, type = "success") {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
      return;
    }
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function markStandaloneClass() {
    document.documentElement.classList.toggle("pwa-standalone", isStandalone());
  }

  /* ---------------- Install button synchronization ---------------- */
  function syncInstallButtons() {
    // Always show Install App buttons inside the website when not already installed
    const canOfferInstall = !isStandalone();
    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      if (canOfferInstall) {
        btn.hidden = false;
        btn.style.display = "";
      } else {
        btn.hidden = true;
        btn.style.display = "none";
      }
    });
  }

  /* ---------------- Flipkart-style Install Banner ---------------- */
  function removeInstallBanner() {
    const existing = document.getElementById("pwa-install-banner");
    if (existing) existing.remove();
  }

  function showInstallBanner(mode = "native") {
    if (isStandalone() || wasRecentlyDismissed()) return;
    if (window.location.pathname.endsWith("/offline.html")) return;
    if (document.getElementById("pwa-install-banner")) return;

    const banner = document.createElement("div");
    banner.id = "pwa-install-banner";
    banner.className = "pwa-install-banner" + (mode === "ios" ? " pwa-ios-hint" : "");
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Install VIGILANT AI app");
    if (mode === "ios") {
      banner.innerHTML = `
        <div class="pwa-install-icon">
          <img src="/icons/vigilant-logo-192.png" alt="VIGILANT AI" width="40" height="40">
        </div>
        <div class="pwa-install-copy">
          <div class="pwa-install-title">Install VIGILANT AI</div>
          <div class="pwa-install-sub">Tap Share, then Add to Home Screen</div>
        </div>
        <button type="button" class="pwa-install-close" id="pwa-install-close" aria-label="Dismiss install hint">
          &times;
        </button>
      `;
    } else {
      banner.innerHTML = `
        <div class="pwa-install-icon">
          <img src="/icons/vigilant-logo-192.png" alt="VIGILANT AI" width="44" height="44">
        </div>
        <div class="pwa-install-copy">
          <div class="pwa-install-title">Install VIGILANT AI</div>
          <div class="pwa-install-sub">Full-screen app experience, fast loading &amp; offline access.</div>
        </div>
        <button type="button" class="pwa-install-cta" id="pwa-install-cta">Install App</button>
        <button type="button" class="pwa-install-close" id="pwa-install-close" aria-label="Dismiss install banner">
          &times;
        </button>
      `;
    }
    document.body.appendChild(banner);

    const cta = document.getElementById("pwa-install-cta");
    if (cta) {
      cta.addEventListener("click", () => {
        promptInstall();
      });
    } else {
      banner.querySelector(".pwa-install-copy").addEventListener("click", () => {
        showIosGuideModal();
      });
    }

    document.getElementById("pwa-install-close").addEventListener("click", () => {
      markDismissed();
      removeInstallBanner();
      syncInstallButtons();
    });
  }

  /* ---------------- iOS Safari Add-to-Home-Screen Guide ---------------- */
  function showIosGuideModal() {
    if (document.getElementById("pwa-ios-modal")) return;
    const backdrop = document.createElement("div");
    backdrop.id = "pwa-ios-modal";
    backdrop.className = "pwa-modal-backdrop";
    backdrop.innerHTML = `
      <div class="pwa-modal" role="dialog" aria-modal="true" aria-labelledby="pwa-ios-title">
        <div class="pwa-modal-head">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="/icons/vigilant-logo-192.png" alt="" width="34" height="34" style="border-radius:8px">
            <div>
              <div id="pwa-ios-title" style="font-weight:800;font-size:15px">Install on iPhone / iPad</div>
              <div style="font-size:11.5px;color:var(--smoke)">Safari quick setup</div>
            </div>
          </div>
          <button type="button" class="pwa-install-close" id="pwa-ios-close" aria-label="Close">&times;</button>
        </div>
        <ol class="pwa-ios-steps">
          <li>Tap the <strong>Share</strong> button <i class="fa-solid fa-arrow-up-from-bracket" style="color:#FFFFFF"></i> in Safari's toolbar.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong> in the top-right corner to launch VIGILANT AI like a native app.</li>
        </ol>
        <button type="button" class="btn btn-primary btn-block" id="pwa-ios-done">Got it</button>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    document.getElementById("pwa-ios-close").addEventListener("click", close);
    document.getElementById("pwa-ios-done").addEventListener("click", close);
  }

  function showGenericInstallModal() {
    if (document.getElementById("pwa-ios-modal")) return;
    const isMobile = /android|iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
    const backdrop = document.createElement("div");
    backdrop.id = "pwa-ios-modal";
    backdrop.className = "pwa-modal-backdrop";
    backdrop.innerHTML = `
      <div class="pwa-modal" role="dialog" aria-modal="true" aria-labelledby="pwa-gen-title">
        <div class="pwa-modal-head">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="/icons/vigilant-logo-192.png" alt="VIGILANT AI" width="34" height="34" style="border-radius:8px">
            <div>
              <div id="pwa-gen-title" style="font-weight:800;font-size:15px">Install VIGILANT AI</div>
              <div style="font-size:11.5px;color:var(--smoke)">Quick app install</div>
            </div>
          </div>
          <button type="button" class="pwa-install-close" id="pwa-ios-close" aria-label="Close">&times;</button>
        </div>
        <ol class="pwa-ios-steps">
          ${
            isMobile
              ? `<li>Tap your browser menu (<strong>⋮</strong>) in the top-right corner.</li>
                 <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</li>
                 <li>Confirm <strong>Install</strong> to launch VIGILANT AI full-screen.</li>`
              : `<li>Look for the <strong>Install icon</strong> in the right side of the address bar (or open menu <strong>⋮</strong>).</li>
                 <li>Click <strong>Install VIGILANT AI</strong>.</li>
                 <li>Launch it anytime from your desktop or app launcher.</li>`
          }
        </ol>
        <button type="button" class="btn btn-primary btn-block" id="pwa-ios-done">Got it</button>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    document.getElementById("pwa-ios-close").addEventListener("click", close);
    document.getElementById("pwa-ios-done").addEventListener("click", close);
  }

  async function promptInstall() {
    if (isStandalone()) {
      toast("VIGILANT AI is already installed as an app.");
      return { outcome: "already-installed" };
    }
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        deferredPrompt = null;
        removeInstallBanner();
        syncInstallButtons();
        if (choice && choice.outcome === "accepted") {
          toast("Installing VIGILANT AI to your device...");
        } else {
          markDismissed();
        }
        return choice;
      } catch (e) {
        return { outcome: "error" };
      }
    }
    if (isIosSafari()) {
      showIosGuideModal();
      return { outcome: "ios-guide" };
    }
    showGenericInstallModal();
    return { outcome: "guide" };
  }

  /* ---------------- Service Worker Update Banner ---------------- */
  function showUpdateBanner(waitingWorker) {
    if (document.getElementById("pwa-update-banner")) return;
    const bar = document.createElement("div");
    bar.id = "pwa-update-banner";
    bar.className = "pwa-update-banner";
    bar.setAttribute("role", "status");
    bar.innerHTML = `
      <span>Update available - Refresh</span>
      <button type="button" class="pwa-update-btn" id="pwa-update-btn">Refresh</button>
    `;
    document.body.appendChild(bar);
    document.getElementById("pwa-update-btn").addEventListener("click", () => {
      bar.remove();
      if (waitingWorker) {
        waitingWorker.postMessage({ type: "SKIP_WAITING" });
      } else {
        window.location.reload();
      }
    });
  }

  /* ---------------- Live Offline / Online Status Banner ---------------- */
  function updateNetworkBanner(isOnline) {
    let el = document.getElementById("pwa-network-banner");
    if (!isOnline) {
      if (!el) {
        el = document.createElement("div");
        el.id = "pwa-network-banner";
        el.className = "pwa-network-banner offline";
        el.setAttribute("role", "alert");
        document.body.appendChild(el);
      }
      el.className = "pwa-network-banner offline";
      el.innerHTML = '<i class="fa-solid fa-wifi"></i> Offline - showing last saved data';
    } else if (el) {
      el.className = "pwa-network-banner online";
      el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Back online';
      setTimeout(() => {
        if (navigator.onLine && el.parentNode) el.remove();
      }, 2400);
    }
  }

  /* ---------------- Service Worker Registration ---------------- */
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        swRegistration = reg;

        // Notify if an updated SW is already waiting
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateBanner(reg.waiting);
        }

        // Watch for new deployments pushed to Vercel
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBanner(newWorker);
            }
          });
        });

        // Silently check for updates when user returns to the app
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && reg.update) {
            reg.update().catch(() => {});
          }
        });

        return reg;
      })
      .catch(() => null);
  }

  function clearApiCache() {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_API_CACHE" });
    }
    if ("caches" in window) {
      caches.keys().then((keys) => {
        keys.filter((k) => k.endsWith("-api")).forEach((k) => caches.delete(k));
      }).catch(() => {});
    }
  }

  /* ---------------- Event Wiring ---------------- */
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    syncInstallButtons();
    setTimeout(() => {
      if (deferredPrompt) showInstallBanner("native");
    }, 1200);
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    removeInstallBanner();
    markStandaloneClass();
    syncInstallButtons();
    toast("VIGILANT AI installed on your device!");
  });

  window.addEventListener("online", () => updateNetworkBanner(true));
  window.addEventListener("offline", () => updateNetworkBanner(false));

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  // Delegate clicks on any [data-pwa-install] button across pages/popovers
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-pwa-install]");
    if (trigger) {
      e.preventDefault();
      promptInstall();
    }
  });

  // Initialize immediately
  markStandaloneClass();
  const regPromise = registerServiceWorker();

  function onDomReady() {
    syncInstallButtons();
    if (!navigator.onLine) {
      updateNetworkBanner(false);
    }
    if (isIosSafari() && !isStandalone() && !wasRecentlyDismissed()) {
      setTimeout(() => showInstallBanner("ios"), IOS_BANNER_DELAY_MS);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onDomReady);
  } else {
    onDomReady();
  }

  // Public API for auth.js, api.js, and settings.js
  window.VigilantPWA = {
    install: promptInstall,
    isInstalled: isStandalone,
    isIosSafari,
    getRegistration: () => regPromise.then(() => swRegistration),
    clearApiCache,
    syncInstallButtons,
    checkForUpdates: () => (swRegistration ? swRegistration.update() : Promise.resolve()),
  };
})();
