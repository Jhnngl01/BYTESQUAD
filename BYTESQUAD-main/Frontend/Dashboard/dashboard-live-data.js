(() => {
  const numberFormat = new Intl.NumberFormat();
  const currencyFormat = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  });
  const averageFormat = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function numeric(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new TypeError("The dashboard response contains an invalid number.");
    }
    return parsed;
  }

  function validateSummary(summary) {
    const metrics = summary?.metrics;
    if (!metrics || !Array.isArray(summary.monthlyRevenue) || !Array.isArray(summary.customerSegments)) {
      throw new TypeError("The dashboard response is missing required aggregate data.");
    }

    return {
      metrics: {
        totalRevenue: numeric(metrics.totalRevenue),
        activeCustomers: numeric(metrics.activeCustomers),
        totalSalesTransactions: numeric(metrics.totalSalesTransactions),
        teamMembers: numeric(metrics.teamMembers)
      },
      monthlyRevenue: summary.monthlyRevenue.map((point) => {
        const label = point.label == null ? "Undated" : point.label;
        if (typeof label !== "string") {
          throw new TypeError("The dashboard response contains an invalid revenue label.");
        }
        return { label, value: numeric(point.value) };
      }),
      customerSegments: summary.customerSegments.map((segment) => {
        const name = segment.name == null ? "Unspecified payment terms" : segment.name;
        const color = segment.color == null ? "#8b95a5" : segment.color;
        if (typeof name !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) {
          throw new TypeError("The dashboard response contains an invalid customer segment.");
        }
        const percent = numeric(segment.percent);
        if (percent > 100) {
          throw new TypeError("The dashboard response contains an invalid customer segment percentage.");
        }
        return {
          name,
          customers: numeric(segment.customers),
          percent,
          color
        };
      })
    };
  }

  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
    return element;
  }

  function renderMetrics(metrics) {
    document.querySelector("#metric-total-revenue").textContent = currencyFormat.format(metrics.totalRevenue);
    document.querySelector("#metric-orders").textContent = numberFormat.format(metrics.totalSalesTransactions);
    document.querySelector("#metric-customers").textContent = numberFormat.format(metrics.activeCustomers);
    const average = metrics.totalSalesTransactions
      ? metrics.totalRevenue / metrics.totalSalesTransactions
      : 0;
    document.querySelector("#metric-average-order").textContent = averageFormat.format(average);

  }

  let recentSalesRequestId = 0;

  function showRecentSalesMessage(message) {
    const body = document.querySelector("#overview-table tbody");
    if (!body) {
      console.error("The Overview recent sales table is unavailable.");
      return;
    }
    const row = document.createElement("tr");
    row.className = "empty-result";
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.textContent = message;
    row.append(cell);
    body.replaceChildren(row);
  }

  async function loadRecentSales(client, search = "") {
    const requestId = ++recentSalesRequestId;
    const caption = document.querySelector("#orders-caption");
    const count = document.querySelector("#table-count");
    if (!caption || !count || !document.querySelector("#overview-table tbody")) {
      console.error("The Overview recent sales elements are unavailable.");
      return false;
    }
    showRecentSalesMessage("Loading recent sales...");
    count.textContent = "Loading sales records...";

    try {
      const result = await window.HopeDashboardModules.loadRecentSales(client, search);
      if (requestId !== recentSalesRequestId) return false;

      const body = document.querySelector("#overview-table tbody");
      body.replaceChildren();
      if (result.rows.length) {
        result.rows.forEach((values) => {
          const row = document.createElement("tr");
          values.forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.append(cell);
          });
          body.append(row);
        });
      } else {
        showRecentSalesMessage(search.trim()
          ? "No sales transactions match this search."
          : "No visible sales transactions are available.");
      }

      caption.textContent = result.notice || "Latest transactions visible under your Sales permissions.";
      count.textContent = `Showing ${result.rows.length} of ${numberFormat.format(result.total)} sales transactions`;
      return true;
    } catch (error) {
      if (requestId !== recentSalesRequestId) return false;
      const message = error?.message || "The recent sales request failed.";
      const permissionDenied = /read permission/i.test(message);
      if (!permissionDenied) console.error("Could not load recent sales.", error);
      showRecentSalesMessage(permissionDenied
        ? "Recent sales are unavailable under your Sales permissions."
        : "Recent sales could not be loaded.");
      caption.textContent = permissionDenied
        ? "Sales records are unavailable under your current permissions."
        : `The recent sales request failed: ${message}`;
      count.textContent = permissionDenied ? "Sales records restricted" : "Sales records unavailable";
      return false;
    }
  }

  function renderMonthlyRevenue(points) {
    const chart = document.querySelector("#monthly-revenue-chart");
    chart.replaceChildren();
    chart.onpointermove = null;
    chart.onpointerleave = null;

    if (!points.length) {
      const empty = svgElement("text", { x: 380, y: 108, "text-anchor": "middle", class: "chart-label" });
      empty.textContent = "No monthly revenue data is available.";
      chart.append(empty);
      return;
    }

    const width = 760;
    const height = 205;
    const padding = { top: 18, right: 16, bottom: 36, left: 48 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const maxValue = Math.max(...points.map((point) => point.value), 1);
    const coordinates = points.map((point, index) => ({
      x: padding.left + (points.length === 1 ? plotWidth / 2 : (index * plotWidth) / (points.length - 1)),
      y: padding.top + plotHeight - (point.value / maxValue) * plotHeight,
      ...point
    }));

    const defs = svgElement("defs");
    const gradient = svgElement("linearGradient", { id: "chart-fill", x1: "0", x2: "0", y1: "0", y2: "1" });
    gradient.append(
      svgElement("stop", { offset: "0", "stop-color": "#4f8ff6", "stop-opacity": ".28" }),
      svgElement("stop", { offset: "1", "stop-color": "#4f8ff6", "stop-opacity": "0" })
    );
    defs.append(gradient);
    chart.append(defs);

    [0, 1, 2, 3].forEach((index) => {
      const ratio = index / 3;
      const y = padding.top + plotHeight * ratio;
      const value = maxValue * (1 - ratio);
      const line = svgElement("line", {
        x1: padding.left,
        y1: y,
        x2: width - padding.right,
        y2: y,
        class: "chart-gridline"
      });
      const label = svgElement("text", { x: 0, y: y + 3, class: "chart-label" });
      label.textContent = currencyFormat.format(value);
      chart.append(line, label);
    });

    const slopes = coordinates.slice(1).map((point, index) =>
      (point.y - coordinates[index].y) / (point.x - coordinates[index].x)
    );
    const tangents = coordinates.map((_, index) => {
      if (index === 0) return slopes[0];
      if (index === coordinates.length - 1) return slopes[slopes.length - 1];
      const previousSlope = slopes[index - 1];
      const nextSlope = slopes[index];
      if (previousSlope === 0 || nextSlope === 0 || Math.sign(previousSlope) !== Math.sign(nextSlope)) return 0;
      return (2 * previousSlope * nextSlope) / (previousSlope + nextSlope);
    });
    const linePath = `M ${coordinates[0].x} ${coordinates[0].y}${coordinates.slice(1).map((point, index) => {
      const previous = coordinates[index];
      const step = point.x - previous.x;
      const control1 = `${previous.x + step / 3} ${previous.y + tangents[index] * step / 3}`;
      const control2 = `${point.x - step / 3} ${point.y - tangents[index + 1] * step / 3}`;
      return ` C ${control1} ${control2} ${point.x} ${point.y}`;
    }).join("")}`;
    const baseline = height - padding.bottom;
    const areaPath = `${linePath} L ${coordinates[coordinates.length - 1].x} ${baseline} L ${coordinates[0].x} ${baseline} Z`;
    chart.append(
      svgElement("path", { d: areaPath, class: "chart-area" }),
      svgElement("path", { d: linePath, class: "chart-line" })
    );

    chart.append(svgElement("rect", {
      x: padding.left,
      y: padding.top,
      width: plotWidth,
      height: plotHeight,
      class: "chart-interaction-overlay"
    }));
    const hoverLine = svgElement("line", {
      x1: 0,
      y1: padding.top,
      x2: 0,
      y2: height - padding.bottom,
      class: "chart-hover-line",
      visibility: "hidden"
    });
    chart.append(hoverLine);

    const pointElements = [];
    const labelStep = Math.max(1, Math.ceil(points.length / 6));
    coordinates.forEach((point, index) => {
      const circle = svgElement("circle", {
        cx: point.x,
        cy: point.y,
        r: 3.5,
        class: "chart-dot",
        "data-chart-point": index,
        tabindex: 0,
        role: "img",
        "aria-label": `${point.label}: ${currencyFormat.format(point.value)}`
      });
      const title = svgElement("title");
      title.textContent = `${point.label}: ${currencyFormat.format(point.value)}`;
      circle.append(title);
      chart.append(circle);
      pointElements.push(circle);

      if (index % labelStep === 0 || index === coordinates.length - 1) {
        const label = svgElement("text", {
          x: point.x,
          y: height - 8,
          "text-anchor": "middle",
          class: "chart-label"
        });
        label.textContent = point.label;
        chart.append(label);
      }
    });

    const tooltipWidth = 144;
    const tooltipHeight = 46;
    const tooltip = svgElement("g", {
      id: "monthly-revenue-tooltip",
      class: "chart-tooltip",
      role: "tooltip",
      "aria-hidden": "true",
      visibility: "hidden"
    });
    const tooltipBackground = svgElement("rect", {
      width: tooltipWidth,
      height: tooltipHeight,
      rx: 7,
      class: "chart-tooltip-bg"
    });
    const tooltipLabel = svgElement("text", { class: "chart-tooltip-label" });
    const tooltipValue = svgElement("text", { class: "chart-tooltip-value" });
    tooltip.append(tooltipBackground, tooltipLabel, tooltipValue);
    chart.append(tooltip);

    let activeIndex = -1;
    const hideTooltip = () => {
      hoverLine.setAttribute("visibility", "hidden");
      tooltip.setAttribute("visibility", "hidden");
      tooltip.setAttribute("aria-hidden", "true");
      if (activeIndex >= 0) {
        pointElements[activeIndex].setAttribute("class", "chart-dot");
        pointElements[activeIndex].setAttribute("r", "3.5");
      }
      activeIndex = -1;
    };
    const showTooltip = (index) => {
      const point = coordinates[index];
      if (!point) return;
      if (activeIndex >= 0 && activeIndex !== index) {
        pointElements[activeIndex].setAttribute("class", "chart-dot");
        pointElements[activeIndex].setAttribute("r", "3.5");
      }
      activeIndex = index;
      pointElements[index].setAttribute("class", "chart-dot is-active");
      pointElements[index].setAttribute("r", "5");
      hoverLine.setAttribute("x1", point.x);
      hoverLine.setAttribute("x2", point.x);
      hoverLine.setAttribute("visibility", "visible");

      const tooltipX = Math.max(
        padding.left + 4,
        Math.min(width - padding.right - tooltipWidth, point.x - tooltipWidth / 2)
      );
      const tooltipY = point.y - tooltipHeight - 12 >= padding.top
        ? point.y - tooltipHeight - 12
        : point.y + 12;
      tooltip.setAttribute("transform", `translate(${tooltipX} ${tooltipY})`);
      tooltip.setAttribute("visibility", "visible");
      tooltip.setAttribute("aria-hidden", "false");
      tooltipLabel.setAttribute("x", 10);
      tooltipLabel.setAttribute("y", 16);
      tooltipLabel.textContent = point.label;
      tooltipValue.setAttribute("x", 10);
      tooltipValue.setAttribute("y", 34);
      tooltipValue.textContent = currencyFormat.format(point.value);
    };

    pointElements.forEach((circle, index) => {
      circle.addEventListener("focus", () => showTooltip(index));
      circle.addEventListener("blur", (event) => {
        if (!chart.contains(event.relatedTarget)) hideTooltip();
      });
      circle.addEventListener("keydown", (event) => {
        const nextIndex = event.key === "ArrowRight"
          ? Math.min(index + 1, pointElements.length - 1)
          : event.key === "ArrowLeft" ? Math.max(index - 1, 0) : index;
        if (nextIndex !== index) {
          event.preventDefault();
          pointElements[nextIndex].focus();
        }
      });
    });
    chart.onpointermove = (event) => {
      const bounds = chart.getBoundingClientRect();
      const scale = Math.min(bounds.width / width, bounds.height / height);
      if (!scale) return;
      const renderedWidth = width * scale;
      const offsetX = (bounds.width - renderedWidth) / 2;
      const pointerX = (event.clientX - bounds.left - offsetX) / scale;
      if (pointerX < padding.left || pointerX > width - padding.right) {
        hideTooltip();
        return;
      }
      const nearestIndex = coordinates.reduce((nearest, point, index) =>
        Math.abs(point.x - pointerX) < Math.abs(coordinates[nearest].x - pointerX) ? index : nearest, 0);
      showTooltip(nearestIndex);
    };
    chart.onpointerleave = hideTooltip;
  }

  function renderCustomerSegments(segments) {
    const pie = document.querySelector("#pie-chart");
    const legend = document.querySelector("#segment-legend");
    pie.replaceChildren();
    legend.replaceChildren();

    const total = segments.reduce((sum, segment) => sum + segment.customers, 0);
    if (!segments.length || !total) {
      pie.style.background = "#172033";
      pie.setAttribute("aria-label", "No customer segment data available");
      const message = document.createElement("small");
      message.textContent = "No customer segment data is available.";
      legend.append(message);
      return;
    }

    let currentAngle = 0;
    const stops = [];
    segments.forEach((segment) => {
      const sliceAngle = (segment.customers / total) * 360;
      const midpoint = currentAngle + sliceAngle / 2;
      stops.push(`${segment.color} ${currentAngle}deg ${currentAngle + sliceAngle}deg`);

      const radians = ((midpoint - 90) * Math.PI) / 180;
      const label = document.createElement("span");
      label.className = "pie-label";
      label.textContent = `${Math.round(segment.percent)}%`;
      label.style.left = `${50 + Math.cos(radians) * 31}%`;
      label.style.top = `${50 + Math.sin(radians) * 31}%`;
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
      count.textContent = `${numberFormat.format(segment.customers)} customers`;
      name.append(count);
      const percent = document.createElement("span");
      percent.className = "legend-percent";
      percent.textContent = `${Math.round(segment.percent)}%`;
      item.append(swatch, name, percent);
      legend.append(item);
      currentAngle += sliceAngle;
    });

    pie.style.background = `conic-gradient(${stops.join(", ")})`;
    pie.setAttribute(
      "aria-label",
      segments.map((segment) => `${segment.name}: ${Math.round(segment.percent)}%`).join(", ")
    );
  }

  function showUnavailable() {
    document.querySelector("#metric-total-revenue").textContent = "—";
    document.querySelector("#metric-orders").textContent = "—";
    document.querySelector("#metric-customers").textContent = "—";
    document.querySelector("#metric-average-order").textContent = "—";
    document.querySelector("#revenue-caption").textContent = "Live dashboard data could not be loaded. Please refresh to try again.";
    document.querySelector("#chart-period").textContent = "DATA UNAVAILABLE";
    const dataUpdated = document.querySelector("#data-updated");
    if (dataUpdated) dataUpdated.textContent = "Data unavailable";
    document.querySelector("#monthly-revenue-chart").replaceChildren();
    document.querySelector("#pie-chart").replaceChildren();
    document.querySelector("#pie-chart").style.background = "#172033";
    document.querySelector("#pie-chart").setAttribute("aria-label", "Customer segment data unavailable");
    document.querySelector("#segment-legend").textContent = "Live customer segment data is unavailable.";
    const ordersCaption = document.querySelector("#orders-caption");
    if (ordersCaption) {
      ordersCaption.textContent = "Recent sales are unavailable because the dashboard summary could not be loaded.";
    }
    showRecentSalesMessage("Dashboard summary data is unavailable.");
    document.querySelector("#table-count").textContent = "Overview data unavailable";
  }

  async function load() {
    try {
      const client = window.hopeSupabase;
      if (typeof client?.rpc !== "function") {
        throw new Error("Supabase dashboard data access is unavailable.");
      }
      const result = await window.HopeAuth.withTimeout(
        client.rpc("dashboard_summary"),
        "Dashboard data loading"
      );
      if (result.error) throw result.error;

      const summary = validateSummary(result.data);
      renderMetrics(summary.metrics);
      renderMonthlyRevenue(summary.monthlyRevenue);
      renderCustomerSegments(summary.customerSegments);
      document.querySelector("#revenue-caption").textContent = "Monthly sales performance over time";
      document.querySelector("#chart-period").textContent = "ALL RECORDED MONTHS";
      const dataUpdated = document.querySelector("#data-updated");
      if (dataUpdated) dataUpdated.textContent = "Live Supabase data";
      await loadRecentSales(client);
      return true;
    } catch (error) {
      console.error("Could not load the dashboard_summary RPC.", error);
      showUnavailable();
      return false;
    }
  }

  window.HopeDashboardData = Object.freeze({
    load,
    loadRecentSales: (search) => loadRecentSales(window.hopeSupabase, search)
  });
})();
