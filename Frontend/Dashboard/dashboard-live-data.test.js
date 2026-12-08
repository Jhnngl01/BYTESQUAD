import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "dashboard-live-data.js"), "utf8");

class MockElement {
  constructor() {
    this.children = [];
    this.style = {};
    this.attributes = {};
    this.eventListeners = {};
    this.textContent = "";
  }

  addEventListener(name, listener) {
    (this.eventListeners[name] ||= []).push(listener);
  }

  append(...elements) {
    this.children.push(...elements);
  }

  replaceChildren(...elements) {
    this.children = elements;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  contains(element) {
    return this.children.includes(element);
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 760, height: 205 };
  }
}

test("overview handles live and unavailable data without an update-label element", async () => {
  const selectors = [
    "#metric-total-revenue",
    "#metric-orders",
    "#metric-customers",
    "#metric-average-order",
    "#monthly-revenue-chart",
    "#pie-chart",
    "#segment-legend",
    "#revenue-caption",
    "#chart-period",
    "#table-count"
  ];
  const elements = new Map(selectors.map((selector) => [selector, new MockElement()]));
  const document = {
    querySelector: (selector) => elements.get(selector),
    createElement: () => new MockElement(),
    createElementNS: () => new MockElement()
  };
  const summary = {
    metrics: { totalRevenue: 0, activeCustomers: 1, totalSalesTransactions: 1, teamMembers: 1 },
    monthlyRevenue: [
      { label: null, value: 0 },
      { label: "Jan", value: 20 },
      { label: "Feb", value: 10 }
    ],
    customerSegments: [{ name: null, customers: 1, percent: 100, color: null }]
  };
  const window = {
    HopeAuth: { withTimeout: (promise) => promise },
    hopeSupabase: { rpc: async () => ({ data: summary, error: null }) }
  };

  vm.runInNewContext(source, {
    window,
    document,
    console: { error() {} },
    Intl,
    Math,
    Number,
    Object,
    String,
    TypeError
  });

  assert.equal(await window.HopeDashboardData.load(), true);
  const chart = elements.get("#monthly-revenue-chart");
  assert(chart.children.some((element) => element.textContent === "Undated"));
  const revenueLine = chart.children.find((element) => element.attributes.class === "chart-line");
  const revenueArea = chart.children.find((element) => element.attributes.class === "chart-area");
  assert.match(revenueLine.attributes.d, / C /);
  assert.match(revenueArea.attributes.d, / C .* Z$/);
  const point = chart.children.find((element) => element.attributes["data-chart-point"] === "0");
  assert.equal(point.attributes.tabindex, "0");
  chart.onpointermove({ clientX: 48 });
  const tooltip = chart.children.find((element) => element.attributes.role === "tooltip");
  assert.equal(tooltip.attributes.visibility, "visible");
  assert.equal(point.attributes.class, "chart-dot is-active");
  assert(tooltip.children.some((element) => element.textContent === "$0"));
  chart.onpointerleave();
  assert.equal(tooltip.attributes.visibility, "hidden");

  const legendText = JSON.stringify(elements.get("#segment-legend").children, (key, value) => (
    key === "style" || key === "attributes" ? undefined : value
  ));
  assert.match(legendText, /Unspecified payment terms/);

  window.hopeSupabase.rpc = async () => ({ data: null, error: new Error("RPC unavailable") });
  assert.equal(await window.HopeDashboardData.load(), false);
  assert.equal(
    elements.get("#revenue-caption").textContent,
    "Live dashboard data could not be loaded. Please refresh to try again."
  );
});
