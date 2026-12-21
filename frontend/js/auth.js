/* auth.js — login page + shared route-guard/shell used by every other page */

function escHtml(str){
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function requireAuth(){
  if (!getToken()){
    window.location.href = "login.html";
    return false;
  }
  return true;
}

function initLoginPage(){
  const form = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const forgotForm = document.getElementById("forgot-form");
  const subtitle = document.getElementById("login-subtitle");
  const errBox = document.getElementById("login-error");
  const okBox = document.getElementById("login-success");
  if (getToken()){
    const redirect = () => { window.location.href = "dashboard.html"; };
    if (window.__splashPromise && typeof window.__splashPromise.then === "function"){
      window.__splashPromise.then(redirect);
    } else {
      redirect();
    }
    return;
  }

  const eyeClosedSvg = '<svg class="eye-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const eyeOpenSvg = '<svg class="eye-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8" fill="#C8102E" stroke="#FFFFFF"/><path d="M4 4l16 16"/></svg>';

  function bindPwToggle(inputId, btnId){
    const input = document.getElementById(inputId);
    const btn = document.getElementById(btnId);
    if (!input || !btn) return;
    btn.addEventListener("click", () => {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      btn.classList.toggle("shown", !showing);
      btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      btn.setAttribute("title", showing ? "Show password" : "Hide password");
      btn.innerHTML = showing ? eyeClosedSvg : eyeOpenSvg;
    });
  }
  bindPwToggle("password", "toggle-pw");
  bindPwToggle("reg-password", "toggle-reg-pw");

  function switchAuthMode(mode){
    errBox.style.display = "none";
    okBox.style.display = "none";
    form.style.display = mode === "login" ? "block" : "none";
    if (registerForm) registerForm.style.display = mode === "register" ? "block" : "none";
    if (forgotForm) forgotForm.style.display = mode === "forgot" ? "block" : "none";
    if (subtitle){
      subtitle.textContent = mode === "register"
        ? "Create an account with your email ID to access predictive maintenance analytics."
        : mode === "forgot"
        ? "Enter your account email to request a password reset."
        : "Sign in to monitor machine health, risk, and optimal intervention windows.";
    }
  }

  const showRegBtn = document.getElementById("show-register-btn");
  const backFromRegBtn = document.getElementById("back-from-reg-btn");
  const forgotBtn = document.getElementById("forgot-pw-btn");
  const backBtn = document.getElementById("back-to-login-btn");

  if (showRegBtn) showRegBtn.addEventListener("click", async () => {
    switchAuthMode("register");
    const regBtn = document.getElementById("register-btn");
    if (regBtn) regBtn.disabled = false;
    try {
      const st = await Api.registrationStatus();
      if (!st.can_register){
        errBox.textContent = "An account is already registered. Only one user account is allowed at a time — delete the existing account in Settings before registering a new one.";
        errBox.style.display = "block";
        if (regBtn) regBtn.disabled = true;
      }
    } catch (e) { /* server-side check still enforces */ }
  });
  if (backFromRegBtn) backFromRegBtn.addEventListener("click", () => switchAuthMode("login"));
  if (forgotBtn) forgotBtn.addEventListener("click", () => {
    const curEmail = document.getElementById("email").value.trim();
    if (curEmail) document.getElementById("reset-email").value = curEmail;
    switchAuthMode("forgot");
  });
  if (backBtn) backBtn.addEventListener("click", () => switchAuthMode("login"));

  if (registerForm){
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.style.display = "none";
      okBox.style.display = "none";
      const name = document.getElementById("reg-name").value.trim();
      const email = document.getElementById("reg-email").value.trim();
      const password = document.getElementById("reg-password").value;
      if (!name || !email || !password){
        errBox.textContent = "All fields are required.";
        errBox.style.display = "block";
        return;
      }
      const hasSymbol = /[^A-Za-z0-9\s]/.test(password);
      if (password.length < 8 || !hasSymbol){
        errBox.textContent = "Password must be at least 8 characters long and include at least one symbol (e.g. !@#$%^&*).";
        errBox.style.display = "block";
        return;
      }
      const regBtn = document.getElementById("register-btn");
      regBtn.classList.remove("signin-anim");
      void regBtn.offsetWidth;
      regBtn.classList.add("signin-anim");
      regBtn.disabled = true;
      regBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span class="btn-label">Creating account...</span>';
      try {
        await Api.register(name, email, password);
        clearSession();
        switchAuthMode("login");
        const loginEmail = document.getElementById("email");
        const loginPw = document.getElementById("password");
        if (loginEmail) loginEmail.value = email;
        if (loginPw) loginPw.value = "";
        okBox.textContent = "Account created successfully! Please sign in with your new email and password.";
        okBox.style.display = "block";
        registerForm.reset();
        regBtn.disabled = false;
        regBtn.innerHTML = '<span class="btn-label">Create Account</span>';
        regBtn.classList.remove("signin-anim");
      } catch (err) {
        errBox.textContent = err.message || "Could not create account.";
        errBox.style.display = "block";
        regBtn.disabled = false;
        regBtn.innerHTML = '<span class="btn-label">Create Account</span>';
        setTimeout(() => regBtn.classList.remove("signin-anim"), 450);
      }
    });
  }

  if (forgotForm){
    forgotForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.style.display = "none";
      okBox.style.display = "none";
      const email = document.getElementById("reset-email").value.trim();
      if (!email){
        errBox.textContent = "Email address is required.";
        errBox.style.display = "block";
        return;
      }
      const resetBtn = document.getElementById("reset-btn");
      resetBtn.classList.remove("signin-anim");
      void resetBtn.offsetWidth;
      resetBtn.classList.add("signin-anim");
      resetBtn.disabled = true;
      resetBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span class="btn-label">Sending request...</span>';
      try {
        const res = await Api.forgotPassword(email);
        okBox.textContent = res.message;
        okBox.style.display = "block";
      } catch (err) {
        errBox.textContent = err.message || "Could not process password reset request.";
        errBox.style.display = "block";
      } finally {
        resetBtn.disabled = false;
        resetBtn.innerHTML = '<span class="btn-label">Request Password Reset</span>';
        setTimeout(() => resetBtn.classList.remove("signin-anim"), 450);
      }
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errBox.style.display = "none";
    okBox.style.display = "none";
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    if (!email || !password){
      errBox.textContent = "Email address and password are required.";
      errBox.style.display = "block";
      return;
    }
    const btn = document.getElementById("login-btn");
    btn.classList.remove("signin-anim");
    void btn.offsetWidth;
    btn.classList.add("signin-anim");
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span class="btn-label">Signing in...</span>';
    try {
      const data = await Api.login(email, password);
      setSession(data.access_token, { name: data.user_name, email: data.user_email });
      setTimeout(() => { window.location.href = "dashboard.html"; }, 420);
    } catch (err) {
      errBox.textContent = err.message || "Invalid email or password.";
      errBox.style.display = "block";
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-label">Sign In</span>';
      setTimeout(() => btn.classList.remove("signin-anim"), 450);
    }
  });
}

/* ---------------- Shared app shell (sidebar/topbar) ---------------- */
const NAV_ITEMS = [
  { href: "dashboard.html", icon: "fa-gauge-high", label: "Dashboard" },
  { href: "assets.html", icon: "fa-server", label: "Assets" },
  { href: "data.html", icon: "fa-upload", label: "Data Upload" },
  { href: "predictions.html", icon: "fa-chart-line", label: "Predictions" },
  { href: "intervention-windows.html", icon: "fa-triangle-exclamation", label: "Intervention Windows" },
  { href: "maintenance.html", icon: "fa-screwdriver-wrench", label: "Maintenance" },
  { href: "alerts.html", icon: "fa-bell", label: "Alerts" },
  { href: "analytics.html", icon: "fa-chart-pie", label: "Analytics" },
  { href: "simulation.html", icon: "fa-flask", label: "Simulation" },
  { href: "settings.html", icon: "fa-gear", label: "Settings" },
];

let SHELL_ALERTS_CACHE = [];

function renderShell(activeHref, pageTitle){
  if (!requireAuth()) return;
  const user = getUser() || { name: "User", email: "" };
  const initials = (user.name || "U").split(" ").map(s=>s[0]).slice(0,2).join("").toUpperCase();

  document.getElementById("app-shell").innerHTML = `
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <aside class="sidebar" id="sidebar">
      <div class="brand">
        <div class="brand-title">
          <span class="brand-primary">VIGILANT AI</span>
          <span class="logo-accent brand-engine"><span class="engine-dot" aria-hidden="true"></span>Engine</span>
        </div>
        <div class="brand-sub">Predictive Maintenance Decision Support</div>
      </div>
      <nav class="nav">
        ${NAV_ITEMS.map(item => `
          <a href="${item.href}" class="${item.href === activeHref ? 'active' : ''}">
            <i class="fa-solid ${item.icon} nav-icon"></i> ${item.label}
          </a>`).join("")}
      </nav>
      <div class="sidebar-footer">
        <button type="button" class="pwa-sidebar-install" data-pwa-install hidden style="display:none">
          <i class="fa-solid fa-download"></i> Install App
        </button>
        <div class="user-chip">
          <div class="avatar" id="shell-avatar">${escHtml(initials)}</div>
          <div>
            <div class="u-name" id="shell-user-name">${escHtml(user.name)}</div>
            <div class="u-email">${escHtml(user.email)}</div>
          </div>
        </div>
        <button class="logout-btn" id="logout-btn">Log out</button>
      </div>
    </aside>
    <div class="main">
      <div class="topbar">
        <div class="topbar-left">
          <button class="menu-toggle" id="menu-toggle" aria-label="Toggle menu"><i class="fa-solid fa-bars"></i></button>
          <h1>${escHtml(pageTitle)}</h1>
        </div>
        <div class="top-actions">
          <button type="button" class="icon-btn" id="bell-btn" title="Notifications" aria-expanded="false">
            <i class="fa-solid fa-bell"></i>
            <span class="dot" id="alert-dot" style="display:none"></span>
          </button>
          <button type="button" class="icon-btn" id="account-btn" title="Account" aria-expanded="false">
            <i class="fa-solid fa-user"></i>
          </button>

          <div class="top-popover" id="bell-popover">
            <div class="top-popover-head">
              <span>Notifications</span>
              <a href="alerts.html" style="font-size:11px;text-decoration:underline;text-transform:none">View all</a>
            </div>
            <div id="desktop-alert-ctrl" style="margin-bottom:8px"></div>
            <div id="bell-popover-body"><div style="font-size:12px;color:var(--text-muted)">Loading alerts...</div></div>
          </div>

          <div class="top-popover top-popover-sm" id="account-popover">
            <div class="top-popover-head">
              <span>Account</span>
            </div>
            <div style="padding:4px 0 10px;border-bottom:1px solid var(--border);margin-bottom:8px">
              <div style="font-weight:700;font-size:13.5px" id="acct-pop-name">${escHtml(user.name)}</div>
              <div style="font-size:11.5px;color:var(--text-muted)">${escHtml(user.email)}</div>
            </div>
            <a href="settings.html" class="popover-link"><span><i class="fa-solid fa-gear"></i> Settings</span><i class="fa-solid fa-chevron-right" style="font-size:11px"></i></a>
            <button type="button" class="popover-link" data-pwa-install hidden style="display:none"><span><i class="fa-solid fa-download"></i> Install App</span><i class="fa-solid fa-chevron-right" style="font-size:11px"></i></button>
            <button type="button" class="popover-link" id="acct-pop-logout"><span><i class="fa-solid fa-right-from-bracket"></i> Log out</span></button>
          </div>
        </div>
      </div>
      <div class="page" id="page-content"></div>
    </div>
    <nav class="mobile-bottom-nav" id="mobile-bottom-nav" aria-label="Quick navigation">
      <a href="dashboard.html" class="${activeHref === 'dashboard.html' ? 'active' : ''}">
        <i class="fa-solid fa-gauge-high"></i>
        <span>Home</span>
      </a>
      <a href="assets.html" class="${activeHref === 'assets.html' ? 'active' : ''}">
        <i class="fa-solid fa-server"></i>
        <span>Assets</span>
      </a>
      <a href="intervention-windows.html" class="${activeHref === 'intervention-windows.html' ? 'active' : ''}">
        <i class="fa-solid fa-triangle-exclamation"></i>
        <span>Windows</span>
      </a>
      <a href="alerts.html" class="${activeHref === 'alerts.html' ? 'active' : ''}">
        <i class="fa-solid fa-bell"></i>
        <span class="bnav-badge" id="bnav-alert-badge" style="display:none">0</span>
        <span>Alerts</span>
      </a>
      <button type="button" id="bnav-more-btn" aria-label="More navigation" aria-expanded="false" aria-controls="more-sheet">
        <i class="fa-solid fa-ellipsis"></i>
        <span>More</span>
      </button>
    </nav>
    <div class="bottom-sheet-backdrop" id="more-sheet-backdrop"></div>
    <section class="bottom-sheet" id="more-sheet" role="dialog" aria-modal="true" aria-label="More menu">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <div>
          <div class="sheet-title">More</div>
          <div style="font-size:11.5px;color:var(--smoke)">${escHtml(user.name)} · ${escHtml(user.email)}</div>
        </div>
        <button type="button" class="pwa-install-close" id="more-sheet-close" aria-label="Close menu">&times;</button>
      </div>
      <div class="sheet-list">
        <a href="data.html" class="sheet-item ${activeHref === 'data.html' ? 'active' : ''}">
          <i class="fa-solid fa-upload sheet-ico"></i><span>Data Upload</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <a href="predictions.html" class="sheet-item ${activeHref === 'predictions.html' ? 'active' : ''}">
          <i class="fa-solid fa-chart-line sheet-ico"></i><span>Predictions</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <a href="maintenance.html" class="sheet-item ${activeHref === 'maintenance.html' ? 'active' : ''}">
          <i class="fa-solid fa-screwdriver-wrench sheet-ico"></i><span>Maintenance</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <a href="analytics.html" class="sheet-item ${activeHref === 'analytics.html' ? 'active' : ''}">
          <i class="fa-solid fa-chart-pie sheet-ico"></i><span>Analytics</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <a href="simulation.html" class="sheet-item ${activeHref === 'simulation.html' ? 'active' : ''}">
          <i class="fa-solid fa-flask sheet-ico"></i><span>Simulation</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <a href="settings.html" class="sheet-item ${activeHref === 'settings.html' ? 'active' : ''}">
          <i class="fa-solid fa-gear sheet-ico"></i><span>Settings</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </a>
        <button type="button" class="sheet-item" data-pwa-install hidden style="display:none">
          <i class="fa-solid fa-download sheet-ico"></i><span>Install App</span><i class="fa-solid fa-chevron-right sheet-chev"></i>
        </button>
        <div class="sheet-divider"></div>
        <button type="button" class="sheet-item danger" id="sheet-logout-btn">
          <i class="fa-solid fa-right-from-bracket sheet-ico"></i><span>Log out</span>
        </button>
      </div>
    </section>
  `;

  const doLogout = () => {
    clearSession();
    window.location.href = "login.html";
  };
  document.getElementById("logout-btn").addEventListener("click", doLogout);
  document.getElementById("acct-pop-logout").addEventListener("click", doLogout);
  const sheetLogoutBtn = document.getElementById("sheet-logout-btn");
  if (sheetLogoutBtn) sheetLogoutBtn.addEventListener("click", doLogout);

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const toggle = document.getElementById("menu-toggle");
  function setDrawer(open){
    if (!sidebar) return;
    sidebar.classList.toggle("open", open);
    if (backdrop) backdrop.classList.toggle("open", open);
  }
  if (toggle){
    toggle.addEventListener("click", () => setDrawer(!sidebar.classList.contains("open")));
  }
  const moreSheet = document.getElementById("more-sheet");
  const moreBackdrop = document.getElementById("more-sheet-backdrop");
  const moreClose = document.getElementById("more-sheet-close");
  const bnavMore = document.getElementById("bnav-more-btn");
  function setMoreSheet(open){
    if (!moreSheet || !moreBackdrop) return;
    moreSheet.classList.toggle("open", open);
    moreBackdrop.classList.toggle("open", open);
    if (bnavMore){
      bnavMore.setAttribute("aria-expanded", String(open));
      bnavMore.classList.toggle("active", open);
    }
  }
  if (bnavMore){
    bnavMore.addEventListener("click", () => setMoreSheet(!moreSheet.classList.contains("open")));
  }
  if (moreBackdrop) moreBackdrop.addEventListener("click", () => setMoreSheet(false));
  if (moreClose) moreClose.addEventListener("click", () => setMoreSheet(false));
  if (moreSheet){
    moreSheet.querySelectorAll("a.sheet-item").forEach(a => a.addEventListener("click", () => setMoreSheet(false)));
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMoreSheet(false);
  });
  if (backdrop){
    backdrop.addEventListener("click", () => setDrawer(false));
  }
  if (sidebar){
    sidebar.querySelectorAll(".nav a").forEach(a => a.addEventListener("click", () => setDrawer(false)));
  }

  const bellBtn = document.getElementById("bell-btn");
  const acctBtn = document.getElementById("account-btn");
  const bellPop = document.getElementById("bell-popover");
  const acctPop = document.getElementById("account-popover");

  function closePopovers(){
    bellPop.classList.remove("open");
    acctPop.classList.remove("open");
    bellBtn.classList.remove("open");
    acctBtn.classList.remove("open");
    bellBtn.setAttribute("aria-expanded", "false");
    acctBtn.setAttribute("aria-expanded", "false");
  }

  bellBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = bellPop.classList.contains("open");
    closePopovers();
    if (!isOpen){
      bellPop.classList.add("open");
      bellBtn.classList.add("open");
      bellBtn.setAttribute("aria-expanded", "true");
      refreshBellAlerts();
    }
  });

  acctBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = acctPop.classList.contains("open");
    closePopovers();
    if (!isOpen){
      acctPop.classList.add("open");
      acctBtn.classList.add("open");
      acctBtn.setAttribute("aria-expanded", "true");
    }
  });

  document.addEventListener("click", (e) => {
    const clickable = e.target.closest(".btn, .icon-btn, .logout-btn, .popover-link");
    if (clickable){
      clickable.classList.add("clicked");
      setTimeout(() => clickable.classList.remove("clicked"), 360);
    }
    if (!e.target.closest(".top-actions")) closePopovers();
  });

  initDesktopNotifications();
  if (window.VigilantPWA && typeof window.VigilantPWA.syncInstallButtons === "function"){
    window.VigilantPWA.syncInstallButtons();
  }
  refreshBellAlerts();
  if (!window.__lsmAlertPoll){
    window.__lsmAlertPoll = setInterval(refreshBellAlerts, 20000);
  }
}

let SW_REG = null;
function initDesktopNotifications(){
  if (window.VigilantPWA && typeof window.VigilantPWA.getRegistration === "function"){
    window.VigilantPWA.getRegistration().then(reg => { if (reg) SW_REG = reg; }).catch(() => {});
  } else if ("serviceWorker" in navigator){
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(reg => { SW_REG = reg; }).catch(() => {});
  }
  renderDesktopAlertControl();
}

function renderDesktopAlertControl(){
  const slot = document.getElementById("desktop-alert-ctrl");
  if (!slot || !("Notification" in window)) return;
  if (Notification.permission === "granted"){
    slot.innerHTML = `<div style="font-size:11px;color:var(--smoke);padding:4px 0"><i class="fa-solid fa-circle-check" style="color:var(--cherry)"></i> Background desktop alerts active for CRITICAL machines</div>`;
  } else if (Notification.permission === "default"){
    slot.innerHTML = `<button type="button" class="btn btn-secondary btn-sm" id="enable-desktop-alerts-btn" style="width:100%;font-size:11.5px;padding:6px 10px"><i class="fa-regular fa-bell"></i> Enable background CRITICAL alerts</button>`;
    const btn = document.getElementById("enable-desktop-alerts-btn");
    if (btn){
      btn.addEventListener("click", async () => {
        const perm = await Notification.requestPermission();
        renderDesktopAlertControl();
        if (perm === "granted"){
          showToast("Background CRITICAL desktop alerts enabled");
          notifyCriticalAlerts(SHELL_ALERTS_CACHE);
        }
      });
    }
  } else {
    slot.innerHTML = `<div style="font-size:11px;color:var(--smoke);padding:4px 0">Browser notifications blocked — enable in site permissions for background alerts.</div>`;
  }
}

function notifyCriticalAlerts(alerts){
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem("lsm_notified_critical_ids") || "[]"); } catch (e) { seen = []; }
  const seenSet = new Set(seen);
  let changed = false;

  for (const a of (alerts || [])){
    if (["Failure", "Critical", "High"].includes(a.severity) && !a.is_read && !seenSet.has(a.id)){
      seenSet.add(a.id);
      changed = true;
      const title = a.title || (a.severity === "Failure" ? "MACHINE FAILED" : "CRITICAL Machine Alert");
      const opts = {
        body: a.message || "Machine requires attention. Open alerts to review.",
        tag: `lsm-${(a.severity || "alert").toLowerCase()}-${a.id}`,
        data: { url: "/alerts.html" },
      };
      if (SW_REG && SW_REG.showNotification){
        SW_REG.showNotification(title, opts).catch(() => {});
      } else {
        try { new Notification(title, opts); } catch (e) {}
      }
    }
  }
  if (changed){
    localStorage.setItem("lsm_notified_critical_ids", JSON.stringify(Array.from(seenSet).slice(-100)));
  }
}

async function refreshBellAlerts(){
  try {
    SHELL_ALERTS_CACHE = await Api.alerts({ silentAuthFail: true });
    notifyCriticalAlerts(SHELL_ALERTS_CACHE);
    const unread = SHELL_ALERTS_CACHE.filter(a => !a.is_read);
    const dot = document.getElementById("alert-dot");
    if (dot) dot.style.display = unread.length > 0 ? "block" : "none";
    const bnavBadge = document.getElementById("bnav-alert-badge");
    if (bnavBadge){
      if (unread.length > 0){
        bnavBadge.textContent = unread.length > 99 ? "99+" : String(unread.length);
        bnavBadge.style.display = "inline-block";
      } else {
        bnavBadge.style.display = "none";
      }
    }

    const body = document.getElementById("bell-popover-body");
    if (!body) return;
    const recent = SHELL_ALERTS_CACHE.slice(0, 5);
    if (!recent.length){
      body.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0">No alerts right now.</div>`;
      return;
    }
    body.innerHTML = recent.map(a => `
      <div class="popover-item">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
          <div>
            <div style="font-weight:${a.is_read ? '500' : '700'};font-size:12.5px">${escHtml(a.title)}</div>
            <div style="font-size:11px;color:var(--text-muted)">${escHtml(a.machine_name || '')} · ${fmtDate(a.created_at)}</div>
          </div>
          ${!a.is_read ? `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" onclick="markBellAlertRead(${a.id}, event)">Read</button>` : ''}
        </div>
      </div>
    `).join("");
  } catch (e) { /* keep shell resilient */ }
}

async function markBellAlertRead(id, ev){
  if (ev) ev.stopPropagation();
  try {
    await Api.markAlertRead(id);
    await refreshBellAlerts();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function showToast(message, type="success"){
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function skeletonHtml(msg = "Loading...", variant = "default"){
  const isDash = variant === "dashboard" || /dashboard/i.test(msg);
  if (isDash){
    return `
      <div class="skel-wrap" aria-busy="true" aria-label="${escHtml(msg)}">
        <div class="skel-block skel-hero"></div>
        <div class="skel-grid">
          <div class="skel-block skel-card"></div>
          <div class="skel-block skel-card"></div>
          <div class="skel-block skel-card"></div>
          <div class="skel-block skel-card"></div>
        </div>
        <div class="skel-block skel-hero" style="height:8.5rem"></div>
      </div>`;
  }
  return `
    <div class="skel-wrap" aria-busy="true" aria-label="${escHtml(msg)}">
      <div class="skel-block skel-line short"></div>
      <div class="skel-block skel-row"></div>
      <div class="skel-block skel-row"></div>
      <div class="skel-block skel-row"></div>
      <div class="skel-block skel-row" style="opacity:.7"></div>
    </div>`;
}

function loadingHtml(msg){
  return skeletonHtml(msg);
}
function emptyHtml(title, msg){
  return `<div class="empty-state"><h4>${title}</h4><p>${msg}</p></div>`;
}

/* ---------------- Shared formatting helpers (used across all pages) ---------------- */
function riskClass(risk){
  return { LOW:"low", MEDIUM:"medium", HIGH:"high", CRITICAL:"critical" }[risk] || "neutral";
}
function fmtMoney(n){
  if (n == null) return "—";
  return "₹" + Number(n).toLocaleString("en-IN");
}
function fmtHours(n){
  if (n == null) return "—";
  if (n > 999) return Math.round(n).toLocaleString() + "h";
  return Math.round(n * 10) / 10 + "h";
}
function fmtDate(iso){
  if (!iso) return "—";
  return new Date(iso).toLocaleString([], { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" });
}
