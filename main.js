"use strict";

/*
 * 记账本（Ledger Book）
 * 适用于 Obsidian 1.4+，无需构建：直接加载 main.js。
 * 数据保存在库内 JSON 文件（默认 记账/transactions.json），随库同步。
 */

const obsidian = require("obsidian");
const {
  Plugin,
  PluginSettingTab,
  Setting,
  Modal,
  ItemView,
  Notice,
  TFile,
  TFolder,
  MarkdownRenderChild,
  normalizePath,
  setIcon,
} = obsidian;

const VIEW_TYPE = "ledger-book-view";
const DATA_VERSION = 1;

const DEFAULT_SETTINGS = {
  folder: "记账",
  currency: "¥",
  monthlyBudget: 0,
  showStatusBar: true,
  expenseCategories: [
    "餐饮",
    "交通",
    "购物",
    "居住",
    "娱乐",
    "医疗",
    "人情",
    "学习",
    "水电",
    "通讯",
    "其他",
  ],
  incomeCategories: ["工资", "奖金", "理财", "兼职", "退款", "其他"],
  accounts: ["现金", "微信", "支付宝", "银行卡", "信用卡"],
};

const CATEGORY_ICONS = {
  餐饮: "🍜",
  吃饭: "🍚",
  外卖: "🥡",
  交通: "🚌",
  打车: "🚕",
  购物: "🛒",
  居住: "🏠",
  房租: "🏠",
  娱乐: "🎮",
  游戏: "🎮",
  电影: "🎬",
  医疗: "💊",
  健康: "💊",
  人情: "🎁",
  礼物: "🎁",
  学习: "📚",
  教育: "📚",
  水电: "💡",
  燃气: "🔥",
  通讯: "📱",
  话费: "📱",
  旅行: "✈️",
  旅游: "✈️",
  宠物: "🐾",
  美容: "💅",
  运动: "🏃",
  工资: "💰",
  奖金: "🏆",
  理财: "📈",
  投资: "📈",
  兼职: "💼",
  退款: "↩️",
  红包: "🧧",
  报销: "🧾",
  其他: "📦",
};

/* ------------------------------------------------------------------ */
/* 纯函数工具                                                          */
/* ------------------------------------------------------------------ */

function pad2(value) {
  return String(value).padStart(2, "0");
}

function dateToStr(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function todayStr() {
  return dateToStr(new Date());
}

function currentMonth() {
  return todayStr().slice(0, 7);
}

function monthOf(dateStr) {
  return String(dateStr == null ? "" : dateStr).slice(0, 7);
}

function monthLabel(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month == null ? "" : month));
  if (!m) return String(month == null ? "" : month);
  return `${m[1]}年${Number(m[2])}月`;
}

function dayLabel(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr == null ? "" : dateStr));
  if (!m) return String(dateStr == null ? "" : dateStr);
  return `${Number(m[2])}月${Number(m[3])}日`;
}

function weekdayLabel(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr == null ? "" : dateStr));
  if (!m) return "";
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];
}

function shiftMonth(month, delta) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month == null ? "" : month));
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  base.setMonth(base.getMonth() + Number(delta || 0));
  return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}`;
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parseAmount(value) {
  if (typeof value === "number") return round2(value);
  if (value == null) return NaN;
  let text = String(value).trim();
  if (!text) return NaN;
  text = text.replace(/[\uFF10-\uFF19\uFF0E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  text = text.replace(/[，,\s]/g, "").replace(/[¥￥$€£]/g, "");
  if (!/^-?\d*(\.\d+)?$/.test(text) || text === "" || text === "." || text === "-") return NaN;
  return round2(parseFloat(text));
}

function formatNumber(value) {
  const n = Number(value) || 0;
  return n.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMoney(value, currency) {
  const n = Number(value) || 0;
  const symbol = currency == null || currency === "" ? "¥" : String(currency);
  return `${n < 0 ? "-" : ""}${symbol}${formatNumber(Math.abs(n))}`;
}

function formatAmountInput(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function normalizeDate(value) {
  if (typeof value === "string") {
    const text = value.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (m) {
      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);
      const date = new Date(year, month - 1, day);
      if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) {
        return text;
      }
      /* 形如 2026-02-30 的不存在日期：不回退到 Date 自动顺延，直接使用今天 */
      return todayStr();
    }
    if (text) {
      const parsed = new Date(text);
      if (!isNaN(parsed.getTime())) return dateToStr(parsed);
    }
    return todayStr();
  }
  if (value instanceof Date && !isNaN(value.getTime())) return dateToStr(value);
  return todayStr();
}

function normalizeFolder(value) {
  const text = String(value == null ? "" : value).trim().replace(/\\/g, "/");
  const parts = text
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..");
  return parts.join("/") || "记账";
}

function normalizeCurrency(value) {
  const text = String(value == null ? "" : value).trim();
  return text ? text.slice(0, 4) : "¥";
}

function splitList(value) {
  const text = Array.isArray(value) ? value.join("\n") : value == null ? "" : String(value);
  const seen = new Set();
  const list = [];
  for (const part of text.split(/[\n,，、;；]+/)) {
    const item = part.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    list.push(item);
  }
  return list;
}

function normalizeCategories(value, fallback) {
  const list = splitList(value);
  if (list.length) return list;
  return Array.isArray(fallback) ? fallback.slice() : ["其他"];
}

function categoriesFor(settings, type) {
  const source = settings || DEFAULT_SETTINGS;
  const list = type === "income" ? source.incomeCategories : source.expenseCategories;
  if (Array.isArray(list) && list.length) return list.slice();
  return ["其他"];
}

function iconForCategory(name) {
  const key = String(name == null ? "" : name).trim();
  if (!key) return "🏷️";
  if (CATEGORY_ICONS[key]) return CATEGORY_ICONS[key];
  for (const [word, icon] of Object.entries(CATEGORY_ICONS)) {
    if (key.includes(word)) return icon;
  }
  return "🏷️";
}

function generateId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `tx_${crypto.randomUUID()}`;
    }
  } catch (e) {
    /* ignore */
  }
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTransaction(input) {
  if (!input || typeof input !== "object") return null;
  const type = input.type === "income" ? "income" : "expense";
  const amount = parseAmount(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const category = String(input.category == null ? "" : input.category).trim() || "其他";
  const account = String(input.account == null ? "" : input.account).trim() || "现金";
  const note = String(input.note == null ? "" : input.note).trim();
  const date = normalizeDate(input.date);
  const created = Number(input.createdAt);
  const createdAt = Number.isFinite(created) && created > 0 ? created : Date.now();
  return {
    id: String(input.id || generateId()),
    type,
    amount: round2(amount),
    category,
    account,
    note,
    date,
    createdAt,
  };
}

function parseTransactions(raw) {
  if (raw == null || !String(raw).trim()) return [];
  const parsed = JSON.parse(String(raw));
  let list;
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && Array.isArray(parsed.transactions)) list = parsed.transactions;
  else throw new Error("账本文件格式不正确");
  return list.map(normalizeTransaction).filter(Boolean);
}

function mergeTransactions(primary, secondary) {
  const map = new Map();
  for (const tx of [...(primary || []), ...(secondary || [])]) {
    if (!tx || !tx.id) continue;
    if (!map.has(tx.id)) map.set(tx.id, tx);
  }
  return Array.from(map.values());
}

function sortTransactions(list) {
  return (list || []).slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const ca = Number(a.createdAt) || 0;
    const cb = Number(b.createdAt) || 0;
    if (ca !== cb) return cb - ca;
    return String(b.id).localeCompare(String(a.id));
  });
}

function monthTransactions(list, month) {
  return sortTransactions((list || []).filter((tx) => tx && monthOf(tx.date) === month));
}

function summarize(list) {
  const result = {
    income: 0,
    expense: 0,
    balance: 0,
    count: 0,
    byCategory: { expense: [], income: [] },
  };
  const maps = { expense: new Map(), income: new Map() };
  for (const tx of list || []) {
    if (!tx || typeof tx !== "object") continue;
    const type = tx.type === "income" ? "income" : "expense";
    const amount = Number(tx.amount) || 0;
    result.count += 1;
    if (type === "income") result.income += amount;
    else result.expense += amount;
    const map = maps[type];
    const entry = map.get(tx.category) || { name: tx.category, amount: 0, count: 0 };
    entry.amount += amount;
    entry.count += 1;
    map.set(tx.category, entry);
  }
  result.income = round2(result.income);
  result.expense = round2(result.expense);
  result.balance = round2(result.income - result.expense);
  for (const type of ["expense", "income"]) {
    const total = type === "income" ? result.income : result.expense;
    result.byCategory[type] = Array.from(maps[type].values())
      .map((entry) => ({
        name: entry.name,
        amount: round2(entry.amount),
        count: entry.count,
        percent: total > 0 ? round2((entry.amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }
  return result;
}

function groupByDate(list) {
  const sorted = sortTransactions(list || []);
  const map = new Map();
  for (const tx of sorted) {
    if (!map.has(tx.date)) map.set(tx.date, []);
    map.get(tx.date).push(tx);
  }
  return Array.from(map.entries()).map(([date, items]) => {
    let income = 0;
    let expense = 0;
    for (const tx of items) {
      if (tx.type === "income") income += tx.amount;
      else expense += tx.amount;
    }
    return { date, items, income: round2(income), expense: round2(expense) };
  });
}

function parseLedgerBlock(source) {
  const opts = { month: "", type: "expense", title: "", limit: 8 };
  const lines = String(source == null ? "" : source)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    const matched = /^([A-Za-z\u4e00-\u9fa5_-]+)\s*[:：]\s*(.+)$/.exec(line);
    if (matched) {
      const key = matched[1].toLowerCase();
      const value = matched[2].trim();
      if (key === "month" || key === "月份") opts.month = value;
      else if (key === "type" || key === "类型") {
        opts.type = value === "income" || value === "收入" ? "income" : "expense";
      } else if (key === "title" || key === "标题") opts.title = value;
      else if (key === "limit" || key === "条数") {
        const n = parseInt(value, 10);
        opts.limit = Number.isFinite(n) ? Math.max(0, Math.min(50, n)) : 8;
      }
      continue;
    }
    if (/^\d{4}-\d{2}$/.test(line)) opts.month = line;
  }
  if (!/^\d{4}-\d{2}$/.test(opts.month)) opts.month = "";
  return opts;
}

function escapeMdCell(value) {
  return String(value == null ? "" : value)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

function csvCell(value) {
  return `"${String(value == null ? "" : value).replace(/"/g, '""')}"`;
}

function categoryTableLines(entries, currency, emptyText) {
  if (!entries || !entries.length) return [emptyText];
  const lines = ["| 分类 | 金额 | 占比 |", "| :--- | ---: | ---: |"];
  for (const entry of entries) {
    lines.push(`| ${iconForCategory(entry.name)} ${escapeMdCell(entry.name)} | ${formatMoney(entry.amount, currency)} | ${Number(entry.percent || 0).toFixed(1)}% |`);
  }
  return lines;
}

function buildReportMarkdown(month, list, settings) {
  const conf = settings || DEFAULT_SETTINGS;
  const currency = conf.currency || "¥";
  const txList = sortTransactions(list || []);
  const stats = summarize(txList);
  const lines = [];
  lines.push("---");
  lines.push("type: ledger-report");
  lines.push(`month: ${month}`);
  lines.push("tags: [记账, 月报]");
  lines.push(`generated: ${new Date().toISOString()}`);
  lines.push("---");
  lines.push("");
  lines.push(`# ${monthLabel(month)} 记账月报`);
  lines.push("");
  lines.push(`> 收入 ${formatMoney(stats.income, currency)} ｜ 支出 ${formatMoney(stats.expense, currency)} ｜ 结余 ${formatMoney(stats.balance, currency)} ｜ 共 ${stats.count} 笔`);
  lines.push("");
  lines.push("## 概览");
  lines.push("");
  lines.push("| 项目 | 金额 |");
  lines.push("| :--- | ---: |");
  lines.push(`| 收入 | ${formatMoney(stats.income, currency)} |`);
  lines.push(`| 支出 | ${formatMoney(stats.expense, currency)} |`);
  lines.push(`| 结余 | ${formatMoney(stats.balance, currency)} |`);
  const budget = Number(conf.monthlyBudget) || 0;
  if (budget > 0) {
    const remain = round2(budget - stats.expense);
    lines.push(`| 月度预算 | ${formatMoney(budget, currency)} |`);
    lines.push(`| 预算${remain < 0 ? "超支" : "剩余"} | ${formatMoney(Math.abs(remain), currency)} |`);
  }
  lines.push("");
  lines.push("## 分类统计");
  lines.push("");
  lines.push("### 支出");
  lines.push("");
  lines.push(...categoryTableLines(stats.byCategory.expense, currency, "本月暂无支出。"));
  lines.push("");
  lines.push("### 收入");
  lines.push("");
  lines.push(...categoryTableLines(stats.byCategory.income, currency, "本月暂无收入。"));
  lines.push("");
  lines.push("## 明细");
  lines.push("");
  if (!txList.length) {
    lines.push("本月暂无记录。");
    lines.push("");
  } else {
    for (const day of groupByDate(txList)) {
      lines.push(`### ${dayLabel(day.date)} ${weekdayLabel(day.date)}`);
      lines.push("");
      lines.push("| 类型 | 分类 | 备注 | 账户 | 金额 |");
      lines.push("| :--- | :--- | :--- | :--- | ---: |");
      for (const tx of day.items) {
        lines.push(
          `| ${tx.type === "income" ? "收入" : "支出"} | ${escapeMdCell(`${iconForCategory(tx.category)} ${tx.category}`)} | ${escapeMdCell(tx.note || "")} | ${escapeMdCell(tx.account)} | ${formatMoney(tx.amount, currency)} |`
        );
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

function buildCsv(list) {
  const rows = [["日期", "类型", "分类", "账户", "备注", "金额", "创建时间"]];
  for (const tx of sortTransactions(list || [])) {
    rows.push([
      tx.date,
      tx.type === "income" ? "收入" : "支出",
      tx.category,
      tx.account,
      tx.note || "",
      Number(tx.amount).toFixed(2),
      new Date(Number(tx.createdAt) || Date.now()).toISOString(),
    ]);
  }
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function errMsg(error) {
  return error && error.message ? error.message : String(error);
}

function appendCard(parent, label, value, kind) {
  const card = parent.createDiv({ cls: `ledger-card ledger-card-${kind}` });
  card.createDiv({ cls: "ledger-card-label", text: label });
  card.createDiv({ cls: `ledger-card-value ledger-value-${kind}`, text: value });
}

function bindTextCommit(inputEl, commit) {
  inputEl.addEventListener("blur", () => {
    Promise.resolve(commit()).catch((error) => console.error("[ledger-book]", error));
  });
  inputEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      inputEl.blur();
    }
  });
}

/* ------------------------------------------------------------------ */
/* 账本数据层                                                          */
/* ------------------------------------------------------------------ */

class LedgerStore {
  constructor(plugin) {
    this.plugin = plugin;
    this.transactions = [];
    this.error = null;
    this._queue = Promise.resolve();
  }

  get app() {
    return this.plugin.app;
  }

  get folder() {
    return normalizeFolder(this.plugin.settings.folder);
  }

  get filePath() {
    return normalizePath(`${this.folder}/transactions.json`);
  }

  async ensureFolder(folder) {
    const normalized = normalizePath(folder);
    if (!normalized || normalized === "/") return;
    const parts = normalized.split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const known = this.app.vault.getAbstractFileByPath(current);
      if (known instanceof TFolder) continue;
      if (known) throw new Error(`无法创建文件夹，路径已被文件占用：${current}`);
      try {
        await this.app.vault.createFolder(current);
      } catch (error) {
        const recorded = this.app.vault.getAbstractFileByPath(current);
        if (recorded instanceof TFolder) continue;
        const existsOnDisk = await this.app.vault.adapter.exists(current);
        if (existsOnDisk) continue;
        throw error;
      }
    }
  }

  async load() {
    const adapter = this.app.vault.adapter;
    try {
      if (await adapter.exists(this.filePath)) {
        const raw = await adapter.read(this.filePath);
        this.transactions = parseTransactions(raw);
      } else {
        this.transactions = [];
      }
      this.error = null;
    } catch (error) {
      this.error = error;
      console.error("[ledger-book] 读取账本失败", error);
    }
    return this.transactions;
  }

  assertWritable() {
    if (this.error) throw new Error("账本文件读取失败，请先修复或检查数据文件");
  }

  async save() {
    const run = async () => {
      await this.ensureFolder(this.folder);
      const payload = JSON.stringify(
        {
          version: DATA_VERSION,
          updatedAt: new Date().toISOString(),
          transactions: this.transactions,
        },
        null,
        2
      );
      await this.app.vault.adapter.write(this.filePath, payload);
    };
    this._queue = this._queue.then(run, run);
    return this._queue;
  }

  async add(input) {
    this.assertWritable();
    const tx = normalizeTransaction({ ...input, id: generateId(), createdAt: Date.now() });
    if (!tx) throw new Error("无效的记账数据");
    this.transactions.push(tx);
    try {
      await this.save();
    } catch (error) {
      this.transactions = this.transactions.filter((item) => item.id !== tx.id);
      throw error;
    }
    this.plugin.scheduleRefresh();
    return tx;
  }

  async update(id, patch) {
    this.assertWritable();
    const index = this.transactions.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("未找到这笔记录");
    const previous = this.transactions[index];
    const merged = normalizeTransaction({ ...previous, ...patch, id, createdAt: previous.createdAt });
    if (!merged) throw new Error("无效的记账数据");
    this.transactions[index] = merged;
    try {
      await this.save();
    } catch (error) {
      this.transactions[index] = previous;
      throw error;
    }
    this.plugin.scheduleRefresh();
    return merged;
  }

  async remove(id) {
    this.assertWritable();
    const index = this.transactions.findIndex((item) => item.id === id);
    if (index < 0) return false;
    const previous = this.transactions[index];
    this.transactions.splice(index, 1);
    try {
      await this.save();
    } catch (error) {
      this.transactions.splice(index, 0, previous);
      throw error;
    }
    this.plugin.scheduleRefresh();
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 记账表单（视图 / 快速记账 / 编辑共用一个组件）                       */
/* ------------------------------------------------------------------ */

class EntryForm {
  constructor(plugin, opts) {
    const options = opts || {};
    this.plugin = plugin;
    this.opts = options;
    this.initial = options.initial || null;
    this.lockedType = Boolean(options.lockedType);
    this.submitLabel = options.submitLabel || "记一笔";
    this.onSubmit = typeof options.onSubmit === "function" ? options.onSubmit : null;
    this.onDelete = typeof options.onDelete === "function" ? options.onDelete : null;
    const initialType = this.initial ? this.initial.type : options.type;
    this.type = initialType === "income" ? "income" : "expense";
    this.formEl = null;
    this.typeButtons = {};
    this.currencyEl = null;
    this.amountEl = null;
    this.categoryEl = null;
    this.accountEl = null;
    this.dateEl = null;
    this.noteEl = null;
    this.submitEl = null;
    this._submitting = false;
  }

  get settings() {
    return this.plugin.settings;
  }

  render(container) {
    const form = container.createEl("form", { cls: "ledger-form" });
    this.formEl = form;

    const row = form.createDiv({ cls: "ledger-entry-row" });
    const toggle = row.createDiv({ cls: "ledger-type-toggle" });
    for (const type of ["expense", "income"]) {
      const button = toggle.createEl("button", {
        cls: "ledger-type-btn",
        text: type === "expense" ? "支出" : "收入",
        attr: { type: "button", "aria-label": type === "expense" ? "切换为支出" : "切换为收入" },
      });
      button.dataset.type = type;
      button.addEventListener("click", () => {
        if (!this.lockedType) this.setType(type);
      });
      this.typeButtons[type] = button;
    }

    const amountWrap = row.createDiv({ cls: "ledger-amount-wrap" });
    this.currencyEl = amountWrap.createSpan({ cls: "ledger-currency", text: this.settings.currency || "¥" });
    this.amountEl = amountWrap.createEl("input", {
      cls: "ledger-amount",
      attr: {
        type: "text",
        inputmode: "decimal",
        placeholder: "0.00",
        autocomplete: "off",
        "aria-label": "金额",
      },
    });

    const grid = form.createDiv({ cls: "ledger-grid" });

    const categoryField = grid.createEl("label", { cls: "ledger-field" });
    categoryField.createSpan({ cls: "ledger-field-label", text: "分类" });
    this.categoryEl = categoryField.createEl("select", { cls: "ledger-category", attr: { "aria-label": "分类" } });

    const accountField = grid.createEl("label", { cls: "ledger-field" });
    accountField.createSpan({ cls: "ledger-field-label", text: "账户" });
    this.accountEl = accountField.createEl("select", { cls: "ledger-account", attr: { "aria-label": "账户" } });

    const dateField = grid.createEl("label", { cls: "ledger-field" });
    dateField.createSpan({ cls: "ledger-field-label", text: "日期" });
    this.dateEl = dateField.createEl("input", { cls: "ledger-date", attr: { type: "date", "aria-label": "日期" } });

    const noteField = grid.createEl("label", { cls: "ledger-field" });
    noteField.createSpan({ cls: "ledger-field-label", text: "备注" });
    this.noteEl = noteField.createEl("input", {
      cls: "ledger-note",
      attr: { type: "text", placeholder: "可选", autocomplete: "off", "aria-label": "备注" },
    });

    const actions = form.createDiv({ cls: "ledger-form-actions" });
    this.submitEl = actions.createEl("button", {
      cls: "ledger-submit mod-cta",
      text: this.submitLabel,
      attr: { type: "submit" },
    });
    if (this.onDelete) {
      const deleteButton = actions.createEl("button", {
        cls: "ledger-delete mod-warning",
        text: "删除",
        attr: { type: "button" },
      });
      deleteButton.addEventListener("click", () => {
        if (this.onDelete) this.onDelete();
      });
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.handleSubmit();
    });

    if (this.initial) {
      this.amountEl.value = formatAmountInput(this.initial.amount);
      this.dateEl.value = this.initial.date || todayStr();
      this.noteEl.value = this.initial.note || "";
    } else {
      this.dateEl.value = this.opts.date || todayStr();
    }

    this.updateTypeUi();
    this.populateCategoryOptions(
      this.initial && this.initial.type === this.type ? this.initial.category : undefined,
      true
    );
    this.populateAccountOptions(this.initial ? this.initial.account : undefined, true);
    return form;
  }

  updateTypeUi() {
    for (const [type, button] of Object.entries(this.typeButtons)) {
      button.toggleClass("is-active", type === this.type);
      button.setAttr("aria-pressed", type === this.type ? "true" : "false");
    }
  }

  setType(type) {
    const next = type === "income" ? "income" : "expense";
    if (next === this.type) return;
    this.type = next;
    this.updateTypeUi();
    this.populateCategoryOptions(undefined, false);
  }

  populateCategoryOptions(preferred, keepMissing) {
    const list = categoriesFor(this.settings, this.type);
    let wanted = preferred !== undefined ? preferred : this.categoryEl.value;
    if (!list.length) list.push("其他");
    if (wanted && !list.includes(wanted)) {
      if (keepMissing === false) wanted = "";
      else list.push(wanted);
    }
    this.categoryEl.empty();
    for (const name of list) {
      this.categoryEl.createEl("option", { value: name, text: `${iconForCategory(name)} ${name}` });
    }
    this.categoryEl.value = wanted && list.includes(wanted) ? wanted : list[0];
  }

  populateAccountOptions(preferred, keepMissing) {
    const list = splitList(this.settings.accounts);
    if (!list.length) list.push("现金");
    let wanted = preferred !== undefined ? preferred : this.accountEl.value;
    if (wanted && !list.includes(wanted)) {
      if (keepMissing === false) wanted = "";
      else list.push(wanted);
    }
    this.accountEl.empty();
    for (const name of list) this.accountEl.createEl("option", { value: name, text: name });
    this.accountEl.value = wanted && list.includes(wanted) ? wanted : list[0];
  }

  reloadOptions() {
    if (!this.formEl) return;
    this.currencyEl.setText(this.settings.currency || "¥");
    this.populateCategoryOptions(undefined, true);
    this.populateAccountOptions(undefined, true);
  }

  getValues() {
    const amount = parseAmount(this.amountEl.value);
    if (!Number.isFinite(amount) || amount <= 0) return { error: "请输入大于 0 的金额" };
    return {
      type: this.type,
      amount,
      category: this.categoryEl.value || "其他",
      account: this.accountEl.value || "现金",
      date: normalizeDate(this.dateEl.value),
      note: this.noteEl.value.trim(),
    };
  }

  async handleSubmit() {
    if (this._submitting) return;
    const values = this.getValues();
    if (values.error) {
      new Notice(values.error);
      if (this.amountEl) this.amountEl.focus();
      return;
    }
    if (!this.onSubmit) return;
    this._submitting = true;
    if (this.submitEl) this.submitEl.disabled = true;
    try {
      await this.onSubmit(values);
    } catch (error) {
      console.error("[ledger-book]", error);
      new Notice(`操作失败：${errMsg(error)}`);
    } finally {
      this._submitting = false;
      if (this.submitEl) this.submitEl.disabled = false;
    }
  }

  resetEntry() {
    if (this.amountEl) this.amountEl.value = "";
    if (this.noteEl) this.noteEl.value = "";
    if (this.amountEl) this.amountEl.focus();
  }

  getDate() {
    return this.dateEl ? this.dateEl.value : "";
  }

  setDate(value) {
    if (this.dateEl) this.dateEl.value = value || todayStr();
  }
}

/* ------------------------------------------------------------------ */
/* 弹窗                                                                */
/* ------------------------------------------------------------------ */

class QuickAddModal extends Modal {
  constructor(app, plugin, type) {
    super(app);
    this.plugin = plugin;
    this.presetType = type === "income" ? "income" : "expense";
    this.form = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: this.presetType === "income" ? "记一笔收入" : "记一笔支出" });
    this.form = new EntryForm(this.plugin, {
      type: this.presetType,
      onSubmit: async (values) => {
        await this.plugin.store.add(values);
        new Notice(`已记${values.type === "income" ? "收入" : "支出"} ${formatMoney(values.amount, this.plugin.settings.currency)}`);
        this.close();
      },
    });
    this.form.render(contentEl);
    const amountEl = this.form.amountEl;
    if (amountEl) {
      window.setTimeout(() => {
        try {
          amountEl.focus();
        } catch (e) {
          /* ignore */
        }
      }, 60);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ConfirmModal extends Modal {
  constructor(app, title, message, onConfirm, confirmText) {
    super(app);
    this.title = title;
    this.message = message;
    this.onConfirm = onConfirm;
    this.confirmText = confirmText || "删除";
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: this.title });
    contentEl.createEl("p", { text: this.message });
    const actions = contentEl.createDiv({ cls: "ledger-modal-actions" });
    const cancel = actions.createEl("button", { cls: "ledger-cancel", text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", {
      cls: "ledger-confirm-delete mod-warning",
      text: this.confirmText,
      attr: { type: "button" },
    });
    confirm.addEventListener("click", async () => {
      if (confirm.disabled) return;
      confirm.disabled = true;
      try {
        await this.onConfirm();
        this.close();
      } catch (error) {
        console.error("[ledger-book]", error);
        new Notice(`操作失败：${errMsg(error)}`);
        confirm.disabled = false;
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

class EditTransactionModal extends Modal {
  constructor(app, plugin, tx) {
    super(app);
    this.plugin = plugin;
    this.tx = tx;
    this.form = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: "编辑这笔记录" });
    this.form = new EntryForm(this.plugin, {
      initial: this.tx,
      submitLabel: "保存修改",
      onSubmit: async (values) => {
        await this.plugin.store.update(this.tx.id, values);
        new Notice("已保存修改");
        this.close();
      },
      onDelete: () => {
        this.close();
        const summary = `${this.tx.date} · ${this.tx.category} · ${formatMoney(this.tx.amount, this.plugin.settings.currency)}`;
        new ConfirmModal(this.app, "删除这笔记录？", `${summary}，删除后不可恢复。`, async () => {
          await this.plugin.store.remove(this.tx.id);
          new Notice("已删除");
        }).open();
      },
    });
    this.form.render(contentEl);
  }

  onClose() {
    this.contentEl.empty();
  }
}

/* ------------------------------------------------------------------ */
/* 侧边栏视图                                                          */
/* ------------------------------------------------------------------ */

class LedgerView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.month = currentMonth();
    this.breakdownType = "expense";
    this.search = "";
    this.entryForm = null;
    this.currentList = [];
    this.currentStats = null;
    this.monthInput = null;
    this.incomeValue = null;
    this.expenseValue = null;
    this.balanceValue = null;
    this.budgetEl = null;
    this.budgetTextEl = null;
    this.budgetFillEl = null;
    this.breakdownEl = null;
    this.breakdownTabs = {};
    this.listEl = null;
    this.countEl = null;
    this.searchEl = null;
    this.errorEl = null;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return "记账本";
  }

  getIcon() {
    return "wallet";
  }

  async onOpen() {
    this.contentEl.addClass("ledger-view");
    this.build();
    this.refresh();
  }

  async onClose() {
    this.contentEl.empty();
  }

  makeCard(parent, label, kind) {
    const card = parent.createDiv({ cls: `ledger-card ledger-card-${kind}` });
    card.createDiv({ cls: "ledger-card-label", text: label });
    return card.createDiv({ cls: `ledger-card-value ledger-value-${kind}` });
  }

  iconButton(parent, icon, label, handler) {
    const button = parent.createEl("button", {
      cls: "clickable-icon ledger-icon-btn",
      attr: { type: "button", "aria-label": label, title: label },
    });
    setIcon(button, icon);
    button.addEventListener("click", handler);
    return button;
  }

  build() {
    const root = this.contentEl;
    root.empty();

    const header = root.createDiv({ cls: "ledger-header" });
    header.createDiv({ cls: "ledger-heading", text: "记账本" });
    const headerActions = header.createDiv({ cls: "ledger-header-actions" });
    this.iconButton(headerActions, "refresh-cw", "刷新", async () => {
      await this.plugin.store.load();
      this.refresh();
      new Notice("已刷新");
    });
    this.iconButton(headerActions, "settings", "设置", () => this.plugin.openSettings());

    this.errorEl = root.createDiv({ cls: "ledger-error-banner is-hidden" });

    const monthBar = root.createDiv({ cls: "ledger-monthbar" });
    this.iconButton(monthBar, "chevron-left", "上个月", () => this.setMonth(shiftMonth(this.month, -1)));
    this.monthInput = monthBar.createEl("input", {
      cls: "ledger-month-input",
      attr: { type: "month", "aria-label": "月份" },
    });
    this.monthInput.addEventListener("change", () => {
      if (/^\d{4}-\d{2}$/.test(this.monthInput.value)) this.setMonth(this.monthInput.value);
      else this.monthInput.value = this.month;
    });
    this.iconButton(monthBar, "chevron-right", "下个月", () => this.setMonth(shiftMonth(this.month, 1)));
    const todayButton = monthBar.createEl("button", {
      cls: "ledger-today-btn",
      text: "本月",
      attr: { type: "button" },
    });
    todayButton.addEventListener("click", () => this.setMonth(currentMonth()));

    const summary = root.createDiv({ cls: "ledger-summary" });
    this.incomeValue = this.makeCard(summary, "收入", "income");
    this.expenseValue = this.makeCard(summary, "支出", "expense");
    this.balanceValue = this.makeCard(summary, "结余", "balance");

    this.budgetEl = root.createDiv({ cls: "ledger-budget" });
    const budgetHead = this.budgetEl.createDiv({ cls: "ledger-budget-head" });
    this.budgetTitleEl = budgetHead.createSpan({ cls: "ledger-budget-title" });
    this.budgetTextEl = budgetHead.createSpan({ cls: "ledger-budget-text" });
    const budgetTrack = this.budgetEl.createDiv({ cls: "ledger-bar-track" });
    this.budgetFillEl = budgetTrack.createDiv({ cls: "ledger-bar-fill" });

    const formCard = root.createDiv({ cls: "ledger-form-card" });
    this.entryForm = new EntryForm(this.plugin, {
      onSubmit: async (values) => this.handleAdd(values),
    });
    this.entryForm.render(formCard);

    const breakdownSection = root.createDiv({ cls: "ledger-section" });
    const breakdownHead = breakdownSection.createDiv({ cls: "ledger-section-head" });
    breakdownHead.createSpan({ cls: "ledger-section-title", text: "分类统计" });
    const tabs = breakdownHead.createDiv({ cls: "ledger-mini-tabs" });
    for (const type of ["expense", "income"]) {
      const tab = tabs.createEl("button", {
        cls: "ledger-mini-tab",
        text: type === "expense" ? "支出" : "收入",
        attr: { type: "button" },
      });
      tab.addEventListener("click", () => {
        this.breakdownType = type;
        this.updateBreakdownTabs();
        this.renderBreakdown();
      });
      this.breakdownTabs[type] = tab;
    }
    this.breakdownEl = breakdownSection.createDiv({ cls: "ledger-breakdown" });

    const listSection = root.createDiv({ cls: "ledger-section" });
    const listHead = listSection.createDiv({ cls: "ledger-section-head" });
    listHead.createSpan({ cls: "ledger-section-title", text: "本月明细" });
    this.countEl = listHead.createSpan({ cls: "ledger-count" });
    const searchWrap = listSection.createDiv({ cls: "ledger-search-wrap" });
    this.searchEl = searchWrap.createEl("input", {
      cls: "ledger-search",
      attr: { type: "search", placeholder: "搜索备注 / 分类 / 账户", "aria-label": "搜索记录" },
    });
    this.searchEl.addEventListener("input", () => {
      this.search = this.searchEl.value.trim().toLowerCase();
      this.renderList();
    });
    this.listEl = listSection.createDiv({ cls: "ledger-list" });

    const footer = root.createDiv({ cls: "ledger-footer" });
    const reportButton = footer.createEl("button", { cls: "ledger-footer-btn", text: "生成月报", attr: { type: "button" } });
    reportButton.addEventListener("click", () => this.exportReport());
    const csvButton = footer.createEl("button", { cls: "ledger-footer-btn", text: "导出 CSV", attr: { type: "button" } });
    csvButton.addEventListener("click", () => this.exportCsv());
    const dataButton = footer.createEl("button", { cls: "ledger-footer-btn", text: "数据文件", attr: { type: "button" } });
    dataButton.addEventListener("click", () => this.plugin.openDataFile());
  }

  refresh() {
    if (!this.entryForm || !this.monthInput) return;
    this.monthInput.value = this.month;
    const list = monthTransactions(this.plugin.store.transactions, this.month);
    const stats = summarize(list);
    this.currentList = list;
    this.currentStats = stats;
    const currency = this.plugin.settings.currency || "¥";
    this.incomeValue.setText(formatMoney(stats.income, currency));
    this.expenseValue.setText(formatMoney(stats.expense, currency));
    this.balanceValue.setText(formatMoney(stats.balance, currency));
    this.balanceValue.toggleClass("is-negative", stats.balance < 0);
    this.entryForm.reloadOptions();
    this.renderBudget(stats);
    this.updateBreakdownTabs();
    this.renderBreakdown();
    this.renderList();
    this.renderError();
    this.plugin.updateStatusBar();
  }

  renderError() {
    if (!this.errorEl) return;
    const error = this.plugin.store.error;
    this.errorEl.toggleClass("is-hidden", !error);
    if (error) this.errorEl.setText(`账本文件读取失败，暂时无法记账：${errMsg(error)}`);
  }

  renderBudget(stats) {
    const budget = Number(this.plugin.settings.monthlyBudget) || 0;
    const currency = this.plugin.settings.currency || "¥";
    if (budget <= 0) {
      this.budgetEl.toggleClass("is-hidden", true);
      return;
    }
    this.budgetEl.toggleClass("is-hidden", false);
    const used = stats.expense;
    const percent = Math.max(0, Math.min(100, (used / budget) * 100));
    const over = used > budget;
    this.budgetTitleEl.setText(`本月预算 ${formatMoney(budget, currency)}`);
    this.budgetFillEl.style.width = `${percent}%`;
    this.budgetFillEl.toggleClass("is-over", over);
    const remain = round2(budget - used);
    this.budgetTextEl.setText(
      over
        ? `已超支 ${formatMoney(Math.abs(remain), currency)} · 已用 ${(used / budget * 100).toFixed(0)}%`
        : `剩余 ${formatMoney(remain, currency)} · 已用 ${(used / budget * 100).toFixed(0)}%`
    );
  }

  updateBreakdownTabs() {
    for (const [type, tab] of Object.entries(this.breakdownTabs)) {
      tab.toggleClass("is-active", type === this.breakdownType);
    }
  }

  renderBreakdown() {
    if (!this.breakdownEl) return;
    this.breakdownEl.empty();
    const stats = this.currentStats || summarize([]);
    const entries = stats.byCategory[this.breakdownType] || [];
    const currency = this.plugin.settings.currency || "¥";
    if (!entries.length) {
      this.breakdownEl.createDiv({
        cls: "ledger-empty",
        text: this.breakdownType === "income" ? "本月暂无收入" : "本月暂无支出",
      });
      return;
    }
    for (const entry of entries) {
      const row = this.breakdownEl.createDiv({ cls: `ledger-bar-row is-${this.breakdownType}` });
      const head = row.createDiv({ cls: "ledger-bar-head" });
      head.createSpan({ cls: "ledger-bar-name", text: `${iconForCategory(entry.name)} ${entry.name}` });
      head.createSpan({ cls: "ledger-bar-value", text: `${formatMoney(entry.amount, currency)} · ${Number(entry.percent || 0).toFixed(1)}%` });
      const track = row.createDiv({ cls: "ledger-bar-track" });
      const fill = track.createDiv({ cls: "ledger-bar-fill" });
      fill.style.width = `${Math.max(2, Math.min(100, Number(entry.percent) || 0))}%`;
    }
  }

  renderList() {
    if (!this.listEl) return;
    this.listEl.empty();
    const currency = this.plugin.settings.currency || "¥";
    let list = this.currentList || [];
    if (this.search) {
      const query = this.search;
      list = list.filter((tx) =>
        [tx.category, tx.note, tx.account, Number(tx.amount).toFixed(2), tx.type === "income" ? "收入" : "支出"].some((value) =>
          String(value).toLowerCase().includes(query)
        )
      );
    }
    if (this.countEl) {
      this.countEl.setText(this.search ? `匹配 ${list.length} 笔` : `共 ${list.length} 笔`);
    }
    if (!list.length) {
      this.listEl.createDiv({
        cls: "ledger-empty",
        text: this.search ? "没有匹配的记录" : "这个月还没有记账，先在上面记一笔吧",
      });
      return;
    }
    for (const day of groupByDate(list)) {
      const group = this.listEl.createDiv({ cls: "ledger-day" });
      const head = group.createDiv({ cls: "ledger-day-head" });
      head.createSpan({ cls: "ledger-day-date", text: `${dayLabel(day.date)} ${weekdayLabel(day.date)}` });
      const parts = [];
      if (day.expense > 0) parts.push(`支出 ${formatMoney(day.expense, currency)}`);
      if (day.income > 0) parts.push(`收入 ${formatMoney(day.income, currency)}`);
      head.createSpan({ cls: "ledger-day-total", text: parts.join(" · ") });
      for (const tx of day.items) {
        const row = group.createDiv({
          cls: "ledger-row",
          attr: { tabindex: "0", role: "button", "aria-label": `编辑 ${tx.category} ${formatMoney(tx.amount, currency)}` },
        });
        row.createDiv({ cls: "ledger-row-icon", text: iconForCategory(tx.category) });
        const main = row.createDiv({ cls: "ledger-row-main" });
        const title = main.createDiv({ cls: "ledger-row-title" });
        title.createSpan({ cls: "ledger-row-cat", text: tx.category });
        if (tx.note) title.createSpan({ cls: "ledger-row-note", text: tx.note });
        main.createDiv({ cls: "ledger-row-sub", text: `${tx.account} · ${tx.type === "income" ? "收入" : "支出"}` });
        row.createDiv({
          cls: `ledger-row-amount ${tx.type}`,
          text: `${tx.type === "income" ? "+" : "-"}${formatMoney(tx.amount, currency)}`,
        });
        const openEdit = (event) => {
          if (event && event.preventDefault) event.preventDefault();
          new EditTransactionModal(this.app, this.plugin, tx).open();
        };
        row.addEventListener("click", openEdit);
        row.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") openEdit(event);
        });
      }
    }
  }

  setMonth(month) {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    this.month = month;
    if (!this.entryForm) return;
    const currentDate = this.entryForm.getDate();
    if (!currentDate || monthOf(currentDate) !== month) {
      this.entryForm.setDate(month === currentMonth() ? todayStr() : `${month}-01`);
    }
    this.refresh();
  }

  async handleAdd(values) {
    await this.plugin.store.add(values);
    this.month = monthOf(values.date);
    this.entryForm.resetEntry();
    this.refresh();
    new Notice(`已记${values.type === "income" ? "收入" : "支出"} ${formatMoney(values.amount, this.plugin.settings.currency)}`);
  }

  async exportReport() {
    try {
      const path = await this.plugin.exportMonthReport(this.month);
      new Notice(`月报已生成：${path}`);
    } catch (error) {
      console.error("[ledger-book]", error);
      new Notice(`生成月报失败：${errMsg(error)}`);
    }
  }

  async exportCsv() {
    try {
      const path = await this.plugin.exportMonthCsv(this.month);
      new Notice(`CSV 已导出：${path}`);
    } catch (error) {
      console.error("[ledger-book]", error);
      new Notice(`导出 CSV 失败：${errMsg(error)}`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 笔记代码块 ```ledger / ```记账                                       */
/* ------------------------------------------------------------------ */

class LedgerBlockChild extends MarkdownRenderChild {
  constructor(containerEl, plugin, opts) {
    super(containerEl);
    this.plugin = plugin;
    this.opts = opts || {};
    this.renderBound = () => this.render();
  }

  onload() {
    if (this.plugin.blockRefreshers) this.plugin.blockRefreshers.add(this.renderBound);
    this.render();
  }

  onunload() {
    if (this.plugin.blockRefreshers) this.plugin.blockRefreshers.delete(this.renderBound);
  }

  render() {
    const el = this.containerEl;
    el.empty();
    el.addClass("ledger-block");
    const plugin = this.plugin;
    const settings = plugin.settings || DEFAULT_SETTINGS;
    const currency = settings.currency || "¥";
    const month = /^\d{4}-\d{2}$/.test(this.opts.month || "") ? this.opts.month : currentMonth();
    const list = monthTransactions(plugin.store.transactions, month);
    const stats = summarize(list);

    const head = el.createDiv({ cls: "ledger-block-head" });
    head.createSpan({ cls: "ledger-block-title", text: this.opts.title || `${monthLabel(month)} 记账` });
    head.createSpan({ cls: "ledger-block-count", text: `共 ${stats.count} 笔` });

    const cards = el.createDiv({ cls: "ledger-summary ledger-block-summary" });
    appendCard(cards, "收入", formatMoney(stats.income, currency), "income");
    appendCard(cards, "支出", formatMoney(stats.expense, currency), "expense");
    appendCard(cards, "结余", formatMoney(stats.balance, currency), stats.balance < 0 ? "expense" : "balance");

    const entries = stats.byCategory[this.opts.type] || [];
    if (entries.length) {
      const bars = el.createDiv({ cls: "ledger-breakdown ledger-block-breakdown" });
      for (const entry of entries) {
        const row = bars.createDiv({ cls: `ledger-bar-row is-${this.opts.type}` });
        const barHead = row.createDiv({ cls: "ledger-bar-head" });
        barHead.createSpan({ cls: "ledger-bar-name", text: `${iconForCategory(entry.name)} ${entry.name}` });
        barHead.createSpan({
          cls: "ledger-bar-value",
          text: `${formatMoney(entry.amount, currency)} · ${Number(entry.percent || 0).toFixed(1)}%`,
        });
        const track = row.createDiv({ cls: "ledger-bar-track" });
        const fill = track.createDiv({ cls: "ledger-bar-fill" });
        fill.style.width = `${Math.max(2, Math.min(100, Number(entry.percent) || 0))}%`;
      }
    }

    const limit = Number.isFinite(this.opts.limit) ? this.opts.limit : 8;
    const recent = sortTransactions(list).slice(0, limit);
    if (recent.length) {
      const listEl = el.createDiv({ cls: "ledger-block-list" });
      for (const tx of recent) {
        const item = listEl.createDiv({ cls: "ledger-block-item" });
        item.createSpan({
          cls: "ledger-block-item-main",
          text: `${iconForCategory(tx.category)} ${tx.category}${tx.note ? ` · ${tx.note}` : ""}`,
        });
        item.createSpan({
          cls: `ledger-block-item-amount ${tx.type}`,
          text: `${tx.type === "income" ? "+" : "-"}${formatMoney(tx.amount, currency)}`,
        });
      }
    } else {
      el.createDiv({ cls: "ledger-empty", text: "本月暂无记账记录" });
    }
  }
}

/* ------------------------------------------------------------------ */
/* 设置面板                                                            */
/* ------------------------------------------------------------------ */

class LedgerSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "记账本设置" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: `当前账本：${this.plugin.store.filePath}（${this.plugin.store.transactions.length} 笔）。数据保存在库内的 JSON 文件中，随库同步。`,
    });

    new Setting(containerEl)
      .setName("数据文件夹")
      .setDesc("账本与月报的保存位置，默认“记账”。修改后会把旧账本迁移到新文件夹（同名记录自动合并）。")
      .addText((text) => {
        text.setPlaceholder("记账").setValue(this.plugin.settings.folder);
        bindTextCommit(text.inputEl, async () => {
          await this.plugin.setDataFolder(text.getValue());
          text.setValue(this.plugin.settings.folder);
        });
      });

    new Setting(containerEl)
      .setName("货币符号")
      .setDesc("用于金额显示与月报，例如 ¥、$、€。")
      .addText((text) => {
        text.setValue(this.plugin.settings.currency);
        text.inputEl.maxLength = 4;
        bindTextCommit(text.inputEl, async () => {
          this.plugin.settings.currency = normalizeCurrency(text.getValue());
          await this.plugin.saveSettings();
          text.setValue(this.plugin.settings.currency);
        });
      });

    new Setting(containerEl)
      .setName("月度预算")
      .setDesc("设为 0 表示不显示预算进度。仅统计当月支出。")
      .addText((text) => {
        text.setPlaceholder("0");
        text.setValue(String(this.plugin.settings.monthlyBudget || 0));
        text.inputEl.inputMode = "decimal";
        bindTextCommit(text.inputEl, async () => {
          const value = parseAmount(text.getValue());
          this.plugin.settings.monthlyBudget = Number.isFinite(value) && value > 0 ? value : 0;
          await this.plugin.saveSettings();
          text.setValue(String(this.plugin.settings.monthlyBudget));
        });
      });

    new Setting(containerEl)
      .setName("支出分类")
      .setDesc("用逗号或换行分隔。图标按分类名自动匹配。")
      .addTextArea((area) => {
        area.inputEl.rows = 4;
        area.setValue(this.plugin.settings.expenseCategories.join("，"));
        bindTextCommit(area.inputEl, async () => {
          const list = splitList(area.getValue());
          if (!list.length) {
            new Notice("至少保留一个支出分类");
            area.setValue(this.plugin.settings.expenseCategories.join("，"));
            return;
          }
          this.plugin.settings.expenseCategories = list;
          await this.plugin.saveSettings();
          area.setValue(this.plugin.settings.expenseCategories.join("，"));
        });
      });

    new Setting(containerEl)
      .setName("收入分类")
      .setDesc("用逗号或换行分隔。")
      .addTextArea((area) => {
        area.inputEl.rows = 3;
        area.setValue(this.plugin.settings.incomeCategories.join("，"));
        bindTextCommit(area.inputEl, async () => {
          const list = splitList(area.getValue());
          if (!list.length) {
            new Notice("至少保留一个收入分类");
            area.setValue(this.plugin.settings.incomeCategories.join("，"));
            return;
          }
          this.plugin.settings.incomeCategories = list;
          await this.plugin.saveSettings();
          area.setValue(this.plugin.settings.incomeCategories.join("，"));
        });
      });

    new Setting(containerEl)
      .setName("账户")
      .setDesc("付款/收款账户，用逗号或换行分隔，例如 现金、微信、支付宝、银行卡、信用卡。")
      .addTextArea((area) => {
        area.inputEl.rows = 3;
        area.setValue(this.plugin.settings.accounts.join("，"));
        bindTextCommit(area.inputEl, async () => {
          const list = splitList(area.getValue());
          if (!list.length) {
            new Notice("至少保留一个账户");
            area.setValue(this.plugin.settings.accounts.join("，"));
            return;
          }
          this.plugin.settings.accounts = list;
          await this.plugin.saveSettings();
          area.setValue(this.plugin.settings.accounts.join("，"));
        });
      });

    new Setting(containerEl)
      .setName("状态栏")
      .setDesc("在状态栏显示本月支出。")
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.showStatusBar !== false);
        toggle.onChange(async (value) => {
          this.plugin.settings.showStatusBar = Boolean(value);
          await this.plugin.saveSettings();
        });
      });

    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "提示：在笔记里写 ```ledger 代码块（可加 month: 2026-12、type: income、limit: 10），即可嵌入实时账本摘要。",
    });
  }
}

/* ------------------------------------------------------------------ */
/* 插件入口                                                            */
/* ------------------------------------------------------------------ */

class LedgerPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.store = new LedgerStore(this);
    this.blockRefreshers = new Set();
    this._refreshTimer = null;
    this.statusBarEl = null;
    await this.store.load();

    this.registerView(VIEW_TYPE, (leaf) => new LedgerView(leaf, this));

    this.addRibbonIcon("wallet", "打开记账本", () => this.activateView());

    this.addCommand({
      id: "open-ledger",
      name: "打开记账本",
      callback: () => this.activateView(),
    });
    this.addCommand({
      id: "quick-add-expense",
      name: "快速记一笔支出",
      callback: () => new QuickAddModal(this.app, this, "expense").open(),
    });
    this.addCommand({
      id: "quick-add-income",
      name: "快速记一笔收入",
      callback: () => new QuickAddModal(this.app, this, "income").open(),
    });
    this.addCommand({
      id: "export-month-report",
      name: "生成当月月报",
      callback: async () => {
        try {
          const path = await this.exportMonthReport(currentMonth());
          new Notice(`月报已生成：${path}`);
        } catch (error) {
          console.error("[ledger-book]", error);
          new Notice(`生成月报失败：${errMsg(error)}`);
        }
      },
    });
    this.addCommand({
      id: "export-month-csv",
      name: "导出当月 CSV",
      callback: async () => {
        try {
          const path = await this.exportMonthCsv(currentMonth());
          new Notice(`CSV 已导出：${path}`);
        } catch (error) {
          console.error("[ledger-book]", error);
          new Notice(`导出 CSV 失败：${errMsg(error)}`);
        }
      },
    });

    this.addSettingTab(new LedgerSettingTab(this.app, this));

    this.registerMarkdownCodeBlockProcessor("ledger", (source, el, ctx) => {
      ctx.addChild(new LedgerBlockChild(el, this, parseLedgerBlock(source)));
    });
    this.registerMarkdownCodeBlockProcessor("记账", (source, el, ctx) => {
      ctx.addChild(new LedgerBlockChild(el, this, parseLedgerBlock(source)));
    });

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass("ledger-status");

    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file && file.path === this.store.filePath) {
          this.store.load().then(() => this.scheduleRefresh());
        }
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file && file.path === this.store.filePath) {
          this.store.transactions = [];
          this.store.error = null;
          this.scheduleRefresh();
        }
      })
    );

    this.app.workspace.onLayoutReady(() => this.updateStatusBar());
  }

  onunload() {
    if (this._refreshTimer) {
      clearTimeout(this._refreshTimer);
      this._refreshTimer = null;
    }
    if (this.blockRefreshers) this.blockRefreshers.clear();
  }

  async loadSettings() {
    const saved = (await this.loadData()) || {};
    const merged = Object.assign({}, DEFAULT_SETTINGS, saved);
    merged.folder = normalizeFolder(merged.folder);
    merged.currency = normalizeCurrency(merged.currency);
    merged.monthlyBudget = Math.max(0, Number(merged.monthlyBudget) || 0);
    merged.showStatusBar = merged.showStatusBar !== false;
    merged.expenseCategories = normalizeCategories(merged.expenseCategories, DEFAULT_SETTINGS.expenseCategories);
    merged.incomeCategories = normalizeCategories(merged.incomeCategories, DEFAULT_SETTINGS.incomeCategories);
    merged.accounts = normalizeCategories(merged.accounts, DEFAULT_SETTINGS.accounts);
    this.settings = merged;
  }

  async saveSettings() {
    this.settings.folder = normalizeFolder(this.settings.folder);
    this.settings.currency = normalizeCurrency(this.settings.currency);
    this.settings.monthlyBudget = Math.max(0, Number(this.settings.monthlyBudget) || 0);
    this.settings.showStatusBar = this.settings.showStatusBar !== false;
    this.settings.expenseCategories = normalizeCategories(this.settings.expenseCategories, DEFAULT_SETTINGS.expenseCategories);
    this.settings.incomeCategories = normalizeCategories(this.settings.incomeCategories, DEFAULT_SETTINGS.incomeCategories);
    this.settings.accounts = normalizeCategories(this.settings.accounts, DEFAULT_SETTINGS.accounts);
    await this.saveData(this.settings);
    this.scheduleRefresh();
  }

  async activateView() {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    let leaf = leaves.length ? leaves[0] : null;
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      if (!leaf) leaf = this.app.workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
  }

  openSettings() {
    try {
      const setting = this.app.setting;
      if (setting && typeof setting.open === "function") {
        setting.open();
        if (typeof setting.openTabById === "function") setting.openTabById(this.manifest.id);
        return;
      }
    } catch (error) {
      console.error("[ledger-book]", error);
    }
    new Notice("请在 设置 → 第三方插件 中打开“记账本”的设置");
  }

  scheduleRefresh() {
    if (this._refreshTimer) clearTimeout(this._refreshTimer);
    this._refreshTimer = window.setTimeout(() => {
      this._refreshTimer = null;
      this.refreshAll();
    }, 50);
  }

  refreshAll() {
    this.updateStatusBar();
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const view = leaf.view;
      if (view && typeof view.refresh === "function") view.refresh();
    }
    if (this.blockRefreshers) {
      for (const callback of Array.from(this.blockRefreshers)) {
        try {
          callback();
        } catch (error) {
          console.error("[ledger-book]", error);
        }
      }
    }
  }

  updateStatusBar() {
    if (!this.statusBarEl) return;
    const show = this.settings.showStatusBar !== false;
    this.statusBarEl.toggleClass("ledger-status-hidden", !show);
    if (!show) return;
    if (this.store.error) {
      this.statusBarEl.setText("账本读取失败");
      return;
    }
    const stats = summarize(monthTransactions(this.store.transactions, currentMonth()));
    const currency = this.settings.currency || "¥";
    this.statusBarEl.setText(`本月支出 ${formatMoney(stats.expense, currency)}`);
    this.statusBarEl.setAttr("aria-label", `本月收入 ${formatMoney(stats.income, currency)}，结余 ${formatMoney(stats.balance, currency)}`);
  }

  async setDataFolder(rawFolder) {
    const next = normalizeFolder(rawFolder);
    const prev = this.settings.folder;
    if (next === prev) return;
    const adapter = this.app.vault.adapter;
    const oldPath = normalizePath(`${prev}/transactions.json`);
    const newPath = normalizePath(`${next}/transactions.json`);
    try {
      let merged = this.store.transactions.slice();
      if (await adapter.exists(oldPath)) {
        merged = parseTransactions(await adapter.read(oldPath));
      }
      if (oldPath !== newPath && (await adapter.exists(newPath))) {
        merged = mergeTransactions(parseTransactions(await adapter.read(newPath)), merged);
      }
      this.store.transactions = merged;
      this.settings.folder = next;
      await this.saveSettings();
      await this.store.save();
      if (oldPath !== newPath && (await adapter.exists(oldPath))) {
        try {
          await adapter.remove(oldPath);
        } catch (error) {
          console.warn("[ledger-book] 旧账本文件未能删除", error);
        }
      }
      this.scheduleRefresh();
    } catch (error) {
      console.error("[ledger-book] 切换数据文件夹失败", error);
      this.settings.folder = prev;
      try {
        await this.saveData(this.settings);
        await this.store.load();
      } catch (restoreError) {
        console.error("[ledger-book] 恢复原文件夹失败", restoreError);
      }
      new Notice(`切换数据文件夹失败：${errMsg(error)}`);
    }
  }

  async writeTextFile(rawPath, content) {
    const path = normalizePath(rawPath);
    const folder = path.split("/").slice(0, -1).join("/");
    if (folder) await this.store.ensureFolder(folder);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, content);
      return path;
    }
    if (existing instanceof TFolder) throw new Error(`路径被文件夹占用：${path}`);
    await this.app.vault.create(path, content);
    return path;
  }

  async exportMonthReport(month) {
    const list = monthTransactions(this.store.transactions, month);
    const content = buildReportMarkdown(month, list, this.settings);
    return this.writeTextFile(`${this.settings.folder}/报表/${month}.md`, content);
  }

  async exportMonthCsv(month) {
    const list = monthTransactions(this.store.transactions, month);
    const folder = `${this.settings.folder}/报表`;
    await this.store.ensureFolder(folder);
    const path = normalizePath(`${folder}/${month}.csv`);
    await this.app.vault.adapter.write(path, buildCsv(list));
    return path;
  }

  openDataFile() {
    const file = this.app.vault.getAbstractFileByPath(this.store.filePath);
    if (file instanceof TFile) {
      this.app.workspace.getLeaf(true).openFile(file);
      return;
    }
    new Notice("还没有账本数据文件，先记一笔吧");
  }
}

/* 暴露纯函数与组件，便于脱离 Obsidian 做单元测试（不影响插件运行） */
LedgerPlugin.__internals = {
  DEFAULT_SETTINGS,
  CATEGORY_ICONS,
  VIEW_TYPE,
  dateToStr,
  todayStr,
  currentMonth,
  monthOf,
  monthLabel,
  dayLabel,
  weekdayLabel,
  shiftMonth,
  round2,
  parseAmount,
  formatNumber,
  formatMoney,
  formatAmountInput,
  normalizeDate,
  normalizeFolder,
  normalizeCurrency,
  splitList,
  normalizeCategories,
  categoriesFor,
  iconForCategory,
  generateId,
  normalizeTransaction,
  parseTransactions,
  mergeTransactions,
  sortTransactions,
  monthTransactions,
  summarize,
  groupByDate,
  parseLedgerBlock,
  buildReportMarkdown,
  buildCsv,
  EntryForm,
  QuickAddModal,
  ConfirmModal,
  EditTransactionModal,
  LedgerStore,
  LedgerView,
  LedgerBlockChild,
  LedgerSettingTab,
  LedgerPlugin,
};

module.exports = LedgerPlugin;
