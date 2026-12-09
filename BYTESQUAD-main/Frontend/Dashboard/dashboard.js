(() => {
  const client = window.hopeSupabase;
  const app = document.querySelector("#dashboard-app");
  const loading = document.querySelector("#auth-loading");
  const connection = document.querySelector("#connection-status");
  const connectionLabel = document.querySelector("#connection-label");
  const dashboardError = document.querySelector("#dashboard-error");
  const moduleStatus = document.querySelector("#module-status");
  const moduleTargets = {
    overview: ".welcome-row",
    customers: "#customer-overview",
    people: "#people-summary",
    sales: "#sales-summary",
    reports: "#revenue-overview"
  };
  const unavailableModules = {
    products: "Product records and product-level metrics aren’t included in this dashboard summary.",
    user_management: "User management isn’t available from this dashboard summary."
  };
  document.querySelectorAll(".rail-item[data-module]").forEach((item) => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".rail-item[data-module]").forEach((tab) => {
        if (tab === item) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
      });

      const target = moduleTargets[item.dataset.module];
      const message = unavailableModules[item.dataset.module];
      moduleStatus.textContent = message ?? "";
      moduleStatus.hidden = !message;
      if (message) {
        moduleStatus.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      document.querySelector(target).scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  let redirecting = false;
  let verifying = false;

  if (!client?.auth) {
    window.clearTimeout(window.__dashboardAuthWatchdog);
    window.location.replace(loginUrl("auth-error"));
    return;
  }

  function loginUrl(reason) {
    const url = new URL("../Login/index.html", window.location.href);
    if (reason === "signed-out") url.searchParams.set("reason", "signed-out");
    else if (reason === "pending" || reason === "blocked") url.searchParams.set("account", reason);
    else if (reason === "unconfigured") url.searchParams.set("reason", reason);
    else if (reason === "auth-error") url.searchParams.set("reason", reason);
    else if (reason === "expired") url.searchParams.set("reason", reason);
    return url.href;
  }

  async function denyAccess(reason) {
    if (redirecting) return;
    redirecting = true;
    if (reason !== "signed-out" && reason !== "auth-error") {
      try {
        await window.HopeAuth.signOutLocal();
      } catch (error) {
        console.error("Could not clear the denied session.", error);
      }
    }
    window.location.replace(loginUrl(reason));
  }

  function setConnection(state, text) {
    connection.dataset.state = state;
    connectionLabel.textContent = text;
  }

  function setError(text) {
    dashboardError.textContent = text;
    dashboardError.hidden = !text;
    dashboardError.dataset.kind = text ? "error" : "";
  }

  function numeric(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) throw new TypeError("The dashboard response contains an invalid number.");
    return parsed;
  }

  function validateSummary(summary) {
    const metrics = summary?.metrics;
    if (!metrics || !Array.isArray(summary.monthlyRevenue) || !Array.isArray(summary.weeklyRevenue) || !Array.isArray(summary.customerSegments)) {
      throw new TypeError("The dashboard response is missing required aggregate data.");
    }
    const checkedMetrics = {
      totalRevenue: numeric(metrics.totalRevenue),
      activeCustomers: numeric(metrics.activeCustomers),
      totalSalesTransactions: numeric(metrics.totalSalesTransactions),
      teamMembers: numeric(metrics.teamMembers)
    };
    const monthly = summary.monthlyRevenue.map((point) => ({ label: String(point.label), value: numeric(point.value) }));
    const weekly = summary.weeklyRevenue.map((point) => ({ label: String(point.label), value: numeric(point.value) }));
    const segments = summary.customerSegments.map((segment) => {
      if (typeof segment.name !== "string" || !/^#[0-9a-f]{6}$/i.test(segment.color)) {
        throw new TypeError("The dashboard response contains an invalid customer segment.");
      }
      return {
        name: segment.name,
        customers: numeric(segment.customers),
        percent: numeric(segment.percent),
        color: segment.color
      };
    });
    return { metrics: checkedMetrics, monthly, weekly, segments };
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
  }

  function renderWelcome(user) {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const today = new Date();
    document.querySelector("#greeting-time").textContent = greeting;
    document.querySelector("#greeting-name").textContent = window.HopeAuth.getDisplayName(user);
    document.querySelector("#dashboard-today").textContent = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    }).format(today);
    const dateTime = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0")
    ].join("-");
    document.querySelector("#dashboard-today").dateTime = dateTime;
  }

  function renderMetrics(metrics) {
    document.querySelector("#total-revenue").textContent = formatCurrency(metrics.totalRevenue);
    document.querySelector("#active-customers").textContent = new Intl.NumberFormat().format(metrics.activeCustomers);
    document.querySelector("#sales-transactions").textContent = new Intl.NumberFormat().format(metrics.totalSalesTransactions);
    document.querySelector("#team-members").textContent = new Intl.NumberFormat().format(metrics.teamMembers);
  }

  function createSvgElement(tag, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
    return element;
  }

  function renderMonthly(points) {
    const chart = document.querySelector("#monthly-chart");
    const message = document.querySelector("#monthly-message");
    chart.replaceChildren();
    if (!points.length) {
      chart.hidden = true;
      message.textContent = "No monthly revenue data is available.";
      message.hidden = false;
      return;
    }
    chart.hidden = false;
    message.hidden = true;
    const width = 760;
    const height = 220;
    const padding = { top: 16, right: 14, bottom: 34, left: 12 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const maxValue = Math.max(...points.map((point) => point.value), 1);
    const coordinates = points.map((point, index) => ({
      x: padding.left + (points.length === 1 ? plotWidth / 2 : (index * plotWidth) / (points.length - 1)),
      y: padding.top + plotHeight - (point.value / maxValue) * plotHeight,
      label: point.label,
      value: point.value
    }));

    [0, 1, 2, 3].forEach((index) => {
      const y = padding.top + (plotHeight * index) / 3;
      chart.append(createSvgElement("line", { x1: padding.left, y1: y, x2: width - padding.right, y2: y, class: "chart-gridline" }));
    });

    const defs = createSvgElement("defs");
    const gradient = createSvgElement("linearGradient", { id: "revenue-fill", x1: "0", x2: "0", y1: "0", y2: "1" });
    gradient.append(createSvgElement("stop", { offset: "0%", "stop-color": "#60a5fa", "stop-opacity": ".28" }));
    gradient.append(createSvgElement("stop", { offset: "100%", "stop-color": "#60a5fa", "stop-opacity": "0" }));
    defs.append(gradient);
    chart.append(defs);

    const polylinePoints = coordinates.map((point) => `${point.x},${point.y}`).join(" ");
    const areaPath = `${polylinePoints} ${coordinates[coordinates.length - 1].x},${height - padding.bottom} ${coordinates[0].x},${height - padding.bottom}`;
    chart.append(createSvgElement("polygon", { points: areaPath, class: "chart-area" }));
    chart.append(createSvgElement("polyline", { points: polylinePoints, class: "chart-line" }));

    coordinates.forEach((point, index) => {
      const circle = createSvgElement("circle", { cx: point.x, cy: point.y, r: 3.5, class: "chart-point" });
      const title = createSvgElement("title");
      title.textContent = `${point.label}: ${formatCurrency(point.value)}`;
      circle.append(title);
      chart.append(circle);
      if (points.length <= 8 || index % Math.ceil(points.length / 8) === 0 || index === points.length - 1) {
        const label = createSvgElement("text", { x: point.x, y: height - 8, "text-anchor": "middle", class: "chart-label" });
        label.textContent = point.label;
        chart.append(label);
      }
    });
  }

  function renderWeekly(points) {
    const chart = document.querySelector("#weekly-chart");
    const message = document.querySelector("#weekly-message");
    chart.replaceChildren();
    if (!points.length) {
      message.textContent = "No weekly revenue data is available.";
      message.hidden = false;
      return;
    }
    message.hidden = true;
    const maxValue = Math.max(...points.map((point) => point.value), 1);
    points.forEach((point) => {
      const day = document.createElement("div");
      day.className = "week-day";
      const track = document.createElement("div");
      track.className = "bar-track";
      const bar = document.createElement("div");
      bar.className = "week-bar";
      bar.style.height = `${Math.max(point.value > 0 ? 2 : 0, (point.value / maxValue) * 100)}%`;
      bar.style.minHeight = point.value > 0 ? "2px" : "0";
      bar.title = `${point.label}: ${formatCurrency(point.value)}`;
      track.append(bar);
      const label = document.createElement("span");
      label.className = "week-label";
      label.textContent = point.label;
      day.append(track, label);
      chart.append(day);
    });
  }

  function renderSegments(segments) {
    const pie = document.querySelector("#pie-chart");
    const legend = document.querySelector("#segment-legend");
    pie.replaceChildren();
    legend.replaceChildren();
    const total = segments.reduce((sum, segment) => sum + segment.customers, 0);
    if (!segments.length || !total) {
      pie.style.background = "#172033";
      pie.setAttribute("aria-label", "No customer segment data available");
      const empty = document.createElement("p");
      empty.className = "chart-message";
      empty.textContent = "No customer segment data is available.";
      legend.append(empty);
      return;
    }

    let currentAngle = 0;
    const stops = [];
    segments.forEach((segment) => {
      const sliceAngle = (segment.customers / total) * 360;
      const midpoint = currentAngle + sliceAngle / 2;
      stops.push(`${segment.color} ${currentAngle}deg ${currentAngle + sliceAngle}deg`);
      const radians = ((midpoint - 90) * Math.PI) / 180;
      const radius = 31;
      const label = document.createElement("span");
      label.className = "pie-label";
      label.textContent = `${Math.round(segment.percent)}%`;
      label.style.left = `${50 + Math.cos(radians) * radius}%`;
      label.style.top = `${50 + Math.sin(radians) * radius}%`;
      label.setAttribute("aria-hidden", "true");
      pie.append(label);

      const item = document.createElement("div");
      item.className = "legend-item";
      const swatch = document.createElement("span");
      swatch.className = "legend-swatch";
      swatch.style.backgroundColor = segment.color;
      const name = document.createElement("span");
      name.textContent = segment.name;
      const count = document.createElement("small");
      count.textContent = `${new Intl.NumberFormat().format(segment.customers)} customers`;
      name.append(count);
      const percent = document.createElement("span");
      percent.className = "legend-percent";
      percent.textContent = `${Math.round(segment.percent)}%`;
      item.append(swatch, name, percent);
      legend.append(item);
      currentAngle += sliceAngle;
    });
    pie.style.background = `conic-gradient(${stops.join(", ")})`;
    pie.setAttribute("aria-label", segments.map((segment) => `${segment.name}: ${Math.round(segment.percent)}%`).join(", "));
  }

  async function loadSummary() {
    setConnection("loading", "Loading live dashboard data…");
    setError("");
    try {
      const { data, error } = await client.rpc("dashboard_summary");
      if (error) throw error;
      const summary = validateSummary(data);
      renderMetrics(summary.metrics);
      renderMonthly(summary.monthly);
      renderWeekly(summary.weekly);
      renderSegments(summary.segments);
      setConnection("live", "Live Supabase Data");
    } catch (error) {
      console.error("Could not load the dashboard_summary RPC.", error);
      setConnection("error", "Dashboard data unavailable");
      setError("Live dashboard data could not be loaded from Supabase. No sample or cached values are being displayed.");
    }
  }

  async function verifyAccess() {
    if (verifying || redirecting) return;
    verifying = true;
    try {
      const access = await window.HopeAuth.getCurrentAccess();
      if (!access.allowed) {
        await denyAccess(access.reason);
        return;
      }
      window.clearTimeout(window.__dashboardAuthWatchdog);
      document.querySelector("#role-badge").textContent = window.HopeAuth.roleLabel(access.role);
      document.querySelector("#account-role").textContent = window.HopeAuth.roleLabel(access.role);
      renderWelcome(access.user);
      if (app.hidden) {
        loading.hidden = true;
        app.hidden = false;
        await loadSummary();
      }
    } catch (error) {
      console.error("Could not verify the Supabase session.", error);
      await denyAccess("auth-error");
    } finally {
      verifying = false;
    }
  }

  document.querySelector("#sign-out-button").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    redirecting = true;
    app.hidden = true;
    loading.hidden = false;
    loading.textContent = "Signing out…";
    document.querySelector("#total-revenue").textContent = "—";
    document.querySelector("#active-customers").textContent = "—";
    document.querySelector("#sales-transactions").textContent = "—";
    document.querySelector("#team-members").textContent = "—";
    document.querySelector("#monthly-chart").replaceChildren();
    document.querySelector("#weekly-chart").replaceChildren();
    document.querySelector("#pie-chart").replaceChildren();
    document.querySelector("#segment-legend").replaceChildren();
    try {
      try {
        const { error } = await window.HopeAuth.withTimeout(client.auth.signOut(), "Sign-out");
        if (error) throw error;
      } catch (error) {
        console.error("Supabase sign-out failed.", error);
      }
      try {
        await window.HopeAuth.signOutLocal();
      } catch (error) {
        console.error("Could not clear the local Supabase session.", error);
      }
    } finally {
      window.location.replace(loginUrl("signed-out"));
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" && !redirecting) {
      void denyAccess("expired");
    } else if (event === "TOKEN_REFRESHED" && !session && !redirecting) {
      void denyAccess("signed-out");
    } else if (event === "USER_UPDATED") {
      window.setTimeout(() => void verifyAccess(), 0);
    }
  });

  window.addEventListener("focus", () => void verifyAccess());
  window.setInterval(() => void verifyAccess(), 60_000);
  void verifyAccess();
})();
