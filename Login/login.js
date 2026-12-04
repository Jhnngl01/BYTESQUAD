(() => {
  const client = window.hopeSupabase;
  const message = document.querySelector("#auth-message");
  const loginForm = document.querySelector("#login-form");
  const registerForm = document.querySelector("#register-form");
  const loginView = document.querySelector("#login-view");
  const registerView = document.querySelector("#register-view");
  const recoveryView = document.querySelector("#recovery-view");
  const updatePasswordView = document.querySelector("#update-password-view");
  const recoveryForm = document.querySelector("#recovery-form");
  const updatePasswordForm = document.querySelector("#update-password-form");
  document.querySelectorAll("[data-toggle-password]").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const input = document.getElementById(toggle.getAttribute("aria-controls"));
      const showing = input.type === "password";
      input.type = showing ? "text" : "password";
      toggle.setAttribute("aria-label", showing ? "Hide password" : "Show password");
      toggle.setAttribute("aria-pressed", String(showing));
    });
  });
  const signinTab = document.querySelector("#signin-tab");
  const registerTab = document.querySelector("#register-tab");
  const authSwitcher = document.querySelector(".auth-switcher");
  const switchIndicator = document.querySelector(".auth-switch-indicator");
  const story = document.querySelector(".story");
  const storyEyebrow = document.querySelector("#story-eyebrow");
  const storyTitle = document.querySelector("#story-title");
  const storyCopy = document.querySelector("#story-copy");
  const query = new URLSearchParams(window.location.search);
  const recoveryMode = query.get("view") === "recovery";
  const updateMode = query.get("update-password") === "1";
  const viewTransitionDuration = 100;
  let storyUpdateTimer;
  let viewTransitioning = false;

  function updateSwitcherOffset() {
    const activeTab = registerTab.getAttribute("aria-selected") === "true" ? registerTab : signinTab;
    const switcherRect = authSwitcher.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    const borderWidth = Number.parseFloat(window.getComputedStyle(authSwitcher).borderLeftWidth);
    switchIndicator.style.left = `${tabRect.left - switcherRect.left - borderWidth}px`;
    switchIndicator.style.width = `${tabRect.width}px`;
  }

  function updateStory(registering) {
    window.clearTimeout(storyUpdateTimer);
    story.classList.add("is-changing");
    storyUpdateTimer = window.setTimeout(() => {
      storyEyebrow.textContent = registering ? "A clearer way to work" : "One view of your business";
      storyTitle.innerHTML = registering ? "Your next chapter<br><span>starts here.</span>" : "Welcome back<br><span>to your workspace.</span>";
      storyCopy.textContent = registering
        ? "Contact your Hope, Inc. administrator to request account access."
        : "Bring customers, products, people, and sales into one clear view. Pick up where your team left off and keep the important work moving.";
      story.classList.remove("is-changing");
    }, viewTransitionDuration);
  }

  async function showView(view, animate = true) {
    const activeView = {
      login: loginView,
      register: registerView,
      recovery: recoveryView,
      update: updatePasswordView
    }[view] ?? loginView;
    const currentView = [loginView, registerView, recoveryView, updatePasswordView].find((section) => !section.hidden);
    if (viewTransitioning) return;
    if (currentView === activeView) return;

    const isRegister = view === "register";
    const loginTabSelected = !isRegister;
    signinTab.setAttribute("aria-selected", String(loginTabSelected));
    registerTab.setAttribute("aria-selected", String(isRegister));
    updateSwitcherOffset();
    if (view === "register") updateStory(true);
    else if (view === "login") updateStory(false);

    if (currentView && currentView !== activeView && animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      viewTransitioning = true;
      currentView.classList.add("is-exiting");
      signinTab.disabled = true;
      registerTab.disabled = true;
      const direction = [loginView, registerView, recoveryView, updatePasswordView].indexOf(activeView)
        > [loginView, registerView, recoveryView, updatePasswordView].indexOf(currentView) ? 1 : -1;
      currentView.style.setProperty("--exit-shift", `${direction * -18}px`);
      await new Promise((resolve) => window.setTimeout(resolve, viewTransitionDuration));
      currentView.hidden = true;
      currentView.classList.remove("is-exiting");
      currentView.style.removeProperty("--exit-shift");
      activeView.hidden = false;
      activeView.style.setProperty("--enter-shift", `${direction * 22}px`);
      activeView.classList.add("is-entering");
      void activeView.offsetWidth;
      activeView.classList.remove("is-entering");
      await new Promise((resolve) => window.setTimeout(resolve, viewTransitionDuration));
      activeView.style.removeProperty("--enter-shift");
      viewTransitioning = false;
    } else {
      [loginView, registerView, recoveryView, updatePasswordView].forEach((section) => {
        section.hidden = section !== activeView;
        section.classList.remove("is-exiting", "is-entering");
        section.style.removeProperty("--exit-shift");
        section.style.removeProperty("--enter-shift");
      });
    }

    signinTab.disabled = view === "login";
    registerTab.disabled = view === "register";

  }

  if (!client?.auth) {
    showView(updateMode ? "update" : recoveryMode ? "recovery" : "login");
    showMessage("The authentication service is unavailable. Please try again later.", "error");
    loginForm.querySelector("button[type='submit']").disabled = true;
    registerForm.querySelector("button[type='submit']").disabled = true;
    recoveryForm.querySelector("button[type='submit']").disabled = true;
    updatePasswordForm.querySelector("button[type='submit']").disabled = true;
    return;
  }

  function showMessage(text, kind = "") {
    message.textContent = text;
    if (kind) message.dataset.kind = kind;
    else delete message.dataset.kind;
  }

  function denyMessage(reason) {
    if (reason === "pending") return "This account is pending approval. Contact your Hope, Inc. administrator.";
    if (reason === "blocked") return "This account is blocked. Contact your Hope, Inc. administrator.";
    if (reason === "expired") return "Your session expired. Please sign in again.";
    return "This account does not have an active role assignment. Contact your Hope, Inc. administrator.";
  }

  async function routeAfterAuthorization(access) {
    if (access.allowed) {
      window.location.replace("../Dashboard/index.html");
      return;
    }
    if (access.reason === "signed-out") return;
    const text = denyMessage(access.reason);
    try {
      await window.HopeAuth.signOutLocal();
    } catch (error) {
      console.error("Could not clear the denied session.", error);
    }
    showMessage(text, "error");
  }

  function setBusy(form, busy, label) {
    const button = form.querySelector('button[type="submit"]');
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label;
    } else if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
    button.disabled = busy;
  }

  async function inspectExistingSession() {
    try {
      const access = await window.HopeAuth.getCurrentAccess();
      if (access.allowed) {
        if (updateMode) showView("update");
        else await routeAfterAuthorization(access);
      } else if (access.reason !== "signed-out") {
        await routeAfterAuthorization(access);
      } else if (updateMode) {
        showMessage("The password-reset session is missing or expired. Request a new reset link.", "error");
        showView("recovery");
      }
    } catch (error) {
      console.error("Could not verify the current Supabase session.", error);
      showMessage("Unable to verify your session right now. Please try again.", "error");
    }
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("");
    setBusy(loginForm, true, "Signing in…");
    const formData = new FormData(loginForm);
    try {
      const { data, error } = await window.HopeAuth.withTimeout(client.auth.signInWithPassword({
        email: String(formData.get("email")).trim(),
        password: String(formData.get("password"))
      }), "Sign-in");
      if (error) throw error;
      const access = window.HopeAuth.getAuthorization(data.user);
      await routeAfterAuthorization({ ...access, user: data.user });
    } catch (error) {
      console.error("Supabase sign-in failed.", error);
      const message = error?.name === "TimeoutError"
        ? "Supabase did not respond in time. Check your connection and try again."
        : error instanceof TypeError || /network|fetch/i.test(error?.message ?? "")
          ? "Could not reach Supabase. Check your internet connection and try again."
          : "Sign-in failed. Check your email and password, then try again.";
      showMessage(message, "error");
    } finally {
      setBusy(loginForm, false);
    }
  });

  registerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    showMessage("Public registration is not available. No account was created and your details were not sent. Contact your Hope, Inc. administrator to request access.", "info");
  });

  recoveryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("");
    setBusy(recoveryForm, true, "Sending link…");
    const email = String(new FormData(recoveryForm).get("email")).trim();
    const redirectTo = new URL("./index.html?update-password=1", window.location.href).href;
    try {
      const { error } = await window.HopeAuth.withTimeout(
        client.auth.resetPasswordForEmail(email, { redirectTo }),
        "Password recovery"
      );
      if (error) throw error;
      showMessage("If an account exists for that email, a password reset link has been sent.", "success");
    } catch (error) {
      console.error("Supabase password recovery failed.", error);
      showMessage("Could not request a password reset. Please try again later.", "error");
    } finally {
      setBusy(recoveryForm, false);
    }
  });

  updatePasswordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("");
    const formData = new FormData(updatePasswordForm);
    const password = String(formData.get("password"));
    if (password !== String(formData.get("confirm-password"))) {
      showMessage("The passwords do not match.", "error");
      return;
    }
    setBusy(updatePasswordForm, true, "Updating password…");
    try {
      const { error } = await window.HopeAuth.withTimeout(client.auth.updateUser({ password }), "Password update");
      if (error) throw error;
      await window.HopeAuth.signOutLocal();
      showView("login");
      showMessage("Your password was updated. Sign in with your new password.", "success");
      window.history.replaceState({}, "", "./index.html");
    } catch (error) {
      console.error("Supabase password update failed.", error);
      showMessage("Could not update the password. The reset link may have expired; request a new one.", "error");
    } finally {
      setBusy(updatePasswordForm, false);
    }
  });

  client.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      showView("update");
      showMessage("Choose and confirm your new password.", "success");
    } else if (event === "SIGNED_OUT") {
      showMessage("Your session ended. Sign in again to continue.", "error");
    }
  });

  signinTab.addEventListener("click", () => { void showView("login"); });
  registerTab.addEventListener("click", () => { void showView("register"); });
  updateSwitcherOffset();
  window.addEventListener("resize", updateSwitcherOffset);
  document.querySelectorAll(".mode-link").forEach((button) => {
    button.addEventListener("click", () => { void showView(button.dataset.mode); });
  });

  if (query.get("view") === "register") void showView("register", false);
  else if (recoveryMode) void showView("recovery", false);
  else if (updateMode) void showView("update", false);
  else void showView("login", false);

  const accountNotice = query.get("account");
  const authReason = query.get("reason");
  if (accountNotice === "pending" || accountNotice === "blocked") {
    showMessage(denyMessage(accountNotice), "error");
  } else if (query.get("reason") === "unconfigured") {
    showMessage(denyMessage("unconfigured"), "error");
  } else if (query.get("reason") === "auth-error") {
    showMessage("Your session could not be verified. Please sign in again.", "error");
  } else if (query.get("reason") === "expired") {
    showMessage("Your session expired. Please sign in again.", "error");
  } else if (authReason === "signed-out") {
    showMessage("You have been signed out.", "success");
  }

  if (updateMode && authReason !== "auth-error") {
    void inspectExistingSession();
  }
})();
