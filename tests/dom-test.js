"use strict";

const assert = require("assert");
const Module = require("module");

/* ---------------- minimal DOM ---------------- */
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.parent = null;
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this.classSet = new Set();
    this.value = "";
    this.textContent = "";
    this.disabled = false;
    this.rows = 0;
    this.focused = false;
  }
  createEl(tag, opts) {
    const el = new FakeEl(tag);
    applyOpts(el, opts);
    el.parent = this;
    this.children.push(el);
    return el;
  }
  createDiv(opts) {
    return this.createEl("div", opts);
  }
  createSpan(opts) {
    return this.createEl("span", opts);
  }
  empty() {
    this.children = [];
    this.textContent = "";
    return this;
  }
  addClass(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.classSet.add(part);
    }
    return this;
  }
  removeClass(...names) {
    for (const name of names) this.classSet.delete(name);
    return this;
  }
  toggleClass(name, force) {
    if (force === undefined) {
      if (this.classSet.has(name)) this.classSet.delete(name);
      else this.classSet.add(name);
    } else if (force) this.classSet.add(name);
    else this.classSet.delete(name);
    return this;
  }
  hasClass(name) {
    return this.classSet.has(name);
  }
  setText(text) {
    this.textContent = String(text == null ? "" : text);
    this.children = [];
    return this;
  }
  setAttr(name, value) {
    if (value === undefined || value === null) return this;
    this.attributes[name] = String(value);
    if (name === "value") this.value = String(value);
    if (name === "type") this.type = String(value);
    return this;
  }
  getAttribute(name) {
    return this.attributes[name];
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  dispatch(type, event) {
    const ev = event || { type, preventDefault() {}, stopPropagation() {} };
    if (!ev.preventDefault) ev.preventDefault = () => {};
    const list = this.listeners[type] || [];
    for (const fn of list) fn(ev);
    return ev;
  }
  focus() {
    this.focused = true;
  }
  blur() {
    this.focused = false;
    this.dispatch("blur", { type: "blur" });
  }
  getText() {
    const parts = [];
    if (this.textContent) parts.push(this.textContent);
    for (const child of this.children) parts.push(child.getText());
    return parts.join(" ");
  }
  findByClass(name) {
    if (this.classSet.has(name)) return this;
    for (const child of this.children) {
      const found = child.findByClass(name);
      if (found) return found;
    }
    return null;
  }
  findAllByClass(name, out) {
    const result = out || [];
    if (this.classSet.has(name)) result.push(this);
    for (const child of this.children) child.findAllByClass(name, result);
    return result;
  }
}

function applyOpts(el, opts) {
  if (!opts) return;
  if (opts.cls) el.addClass(opts.cls);
  if (opts.text !== undefined) el.setText(opts.text);
  if (opts.title !== undefined) el.setAttr("title", opts.title);
  if (opts.type !== undefined) el.setAttr("type", opts.type);
  if (opts.placeholder !== undefined) el.setAttr("placeholder", opts.placeholder);
  if (opts.value !== undefined) el.value = String(opts.value);
  if (opts.attr) for (const [key, value] of Object.entries(opts.attr)) el.setAttr(key, value);
}

/* ---------------- mock obsidian ---------------- */
class TFolder {
  constructor(path) {
    this.path = path;
    this.children = [];
  }
}
class TFile {
  constructor(path) {
    this.path = path;
  }
}
class Plugin {
  constructor(app, manifest) {
    this.app = app;
    this.manifest = manifest || { id: "ledger-book" };
  }
  async loadData() {
    return this._data || {};
  }
  async saveData(data) {
    this._data = data;
  }
  addRibbonIcon() {
    return new FakeEl("div");
  }
  addCommand() {}
  addSettingTab() {}
  registerView() {}
  registerEvent() {}
  registerMarkdownCodeBlockProcessor() {}
  addStatusBarItem() {
    return new FakeEl("div");
  }
}
class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
  }
}
class Setting {}
class Modal {
  constructor(app) {
    this.app = app;
    this.contentEl = new FakeEl("div");
  }
  open() {
    this.opened = true;
    this.onOpen();
  }
  close() {
    this.opened = false;
    this.onClose();
  }
}
class ItemView {
  constructor(leaf) {
    this.leaf = leaf;
    this.app = leaf && leaf.app;
    this.contentEl = new FakeEl("div");
  }
}
class MarkdownRenderChild {
  constructor(containerEl) {
    this.containerEl = containerEl;
  }
}
class Notice {
  constructor(message) {
    Notice.messages.push(message);
  }
}
Notice.messages = [];

const mock = {
  Plugin,
  PluginSettingTab,
  Setting,
  Modal,
  ItemView,
  Notice,
  TFile,
  TFolder,
  MarkdownRenderChild,
  normalizePath(value) {
    let text = String(value == null ? "" : value).replace(/\\/g, "/");
    text = text.replace(/\/+/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
    return text;
  },
  setIcon() {},
};

const originalLoad = Module._load;
Module._load = function (request) {
  if (request === "obsidian") return mock;
  return originalLoad.apply(this, arguments);
};

global.window = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id),
};

const LedgerPlugin = require("../legacy.cjs");
const I = LedgerPlugin.__internals;

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log("✓", name);
  } catch (error) {
    console.error("✗", name);
    console.error(error);
    process.exitCode = 1;
  }
}

function makeSettings() {
  return JSON.parse(JSON.stringify(I.DEFAULT_SETTINGS));
}

function makePlugin(initial, initialTodo) {
  const plugin = {
    app: {
      vault: {
        adapter: {
          getResourcePath(path) {
            return "app://local/" + path;
          },
        },
      },
    },
    settings: makeSettings(),
    blockRefreshers: new Set(),
    scheduleRefresh() {},
    updateStatusBar() {},
    openSettings() {},
    _nextExif: null,
    getImageUrl(path) {
      return "app://local/" + path;
    },
    async importImageFile(file) {
      return {
        path: "记账/附件/" + (file && file.name ? file.name : "image.jpg"),
        exif: plugin._nextExif,
      };
    },
    async reverseGeocode() {
      return "";
    },
    async exportMonthReport() {
      return "记账/报表/2026-12.md";
    },
    async exportMonthCsv() {
      return "记账/报表/2026-12.csv";
    },
    openDataFile() {},
  };
  plugin.settings.autoGeocode = false;
  plugin.store = {
    transactions: initial || [],
    error: null,
    filePath: "记账/transactions.json",
    async load() {},
    async add(values) {
      const tx = I.normalizeTransaction(Object.assign({}, values, { id: "new_" + (plugin.store.transactions.length + 1), createdAt: Date.now() }));
      plugin.store.transactions.push(tx);
      return tx;
    },
  };
  plugin.todoStore = {
    items: initialTodo || [],
    error: null,
    filePath: "记账/to-buy.json",
    async load() {},
    async add(values) {
      const item = I.normalizeToBuyItem(
        Object.assign({}, values, {
          id: "todo_" + (plugin.todoStore.items.length + 1),
          createdAt: Date.now(),
          done: false,
          doneAt: null,
        })
      );
      plugin.todoStore.items.push(item);
      return item;
    },
    async update(id, patch) {
      const index = plugin.todoStore.items.findIndex((item) => item.id === id);
      const merged = I.normalizeToBuyItem(Object.assign({}, plugin.todoStore.items[index], patch, { id }));
      plugin.todoStore.items[index] = merged;
      return merged;
    },
    async setDone(id, done) {
      return plugin.todoStore.update(id, { done: Boolean(done), doneAt: done ? Date.now() : null });
    },
    async remove(id) {
      plugin.todoStore.items = plugin.todoStore.items.filter((item) => item.id !== id);
      return true;
    },
  };
  return plugin;
}

(async () => {
  await test("EntryForm 渲染与提交", async () => {
    const plugin = makePlugin();
    const container = new FakeEl("div");
    const captured = [];
    const form = new I.EntryForm(plugin, {
      onSubmit: async (values) => {
        captured.push(values);
      },
    });
    const formEl = form.render(container);
    assert.ok(formEl);
    assert.strictEqual(form.amountEl.getAttribute("inputmode"), "decimal");
    assert.strictEqual(form.categoryEl.value, "餐饮");
    assert.strictEqual(form.accountEl.value, "现金");
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(form.dateEl.value));

    form.amountEl.value = "25.50";
    form.dateEl.value = "2026-12-17";
    form.timeEl.value = "14:30";
    form.locationEl.value = "青岛市市南区";
    form.noteEl.value = "午饭";
    await form.handleSubmit();
    assert.strictEqual(captured.length, 1);
    assert.deepStrictEqual(captured[0], {
      type: "expense",
      amount: 25.5,
      category: "餐饮",
      account: "现金",
      date: "2026-12-17",
      time: "14:30",
      location: "青岛市市南区",
      lat: null,
      lon: null,
      images: [],
      note: "午饭",
    });

    form.amountEl.value = "abc";
    await form.handleSubmit();
    assert.strictEqual(captured.length, 1);
    assert.strictEqual(Notice.messages[Notice.messages.length - 1], "请输入大于 0 的金额");

    form.amountEl.value = "10";
    form.noteEl.value = "饮料";
    form.typeButtons.income.dispatch("click");
    assert.strictEqual(form.type, "income");
    assert.strictEqual(form.categoryEl.value, "工资");
    assert.ok(form.typeButtons.income.hasClass("is-active"));
    assert.ok(!form.typeButtons.expense.hasClass("is-active"));
    await form.handleSubmit();
    assert.strictEqual(captured.length, 2);
    assert.strictEqual(captured[1].type, "income");
    assert.strictEqual(captured[1].category, "工资");

    form.resetEntry();
    assert.strictEqual(form.amountEl.value, "");
    assert.strictEqual(form.noteEl.value, "");
    assert.strictEqual(form.locationEl.value, "");
    assert.deepStrictEqual(form.attachments.getImages(), []);
  });

  await test("EntryForm 导入图片并自动填入 EXIF 时间与地点", async () => {
    const plugin = makePlugin();
    plugin._nextExif = { date: "2026-12-15", time: "12:30", lat: 36.075, lon: 120.32 };
    const container = new FakeEl("div");
    const form = new I.EntryForm(plugin, { onSubmit: async () => {} });
    form.render(container);
    assert.strictEqual(form.dateEl.value, I.todayStr());
    assert.strictEqual(form.locationEl.value, "");
    await form.attachments.handleFiles([
      { name: "小票.jpg", type: "image/jpeg", arrayBuffer: async () => new ArrayBuffer(0) },
    ]);
    assert.deepStrictEqual(form.attachments.getImages(), ["记账/附件/小票.jpg"]);
    assert.strictEqual(form.dateEl.value, "2026-12-15");
    assert.strictEqual(form.timeEl.value, "12:30");
    assert.strictEqual(form.locationEl.value, "36.075000, 120.320000");
    assert.strictEqual(form.lat, 36.075);
    assert.strictEqual(form.lon, 120.32);
    form.amountEl.value = "20";
    const values = form.getValues();
    assert.deepStrictEqual(values.images, ["记账/附件/小票.jpg"]);
    assert.strictEqual(values.location, "36.075000, 120.320000");
    assert.strictEqual(values.time, "12:30");
    assert.ok(container.findAllByClass("ledger-thumb").length >= 1);
    assert.ok(Notice.messages.some((message) => String(message).includes("已从图片读取")));
  });

  await test("EntryForm 提交异常时恢复按钮", async () => {
    const plugin = makePlugin();
    const container = new FakeEl("div");
    const form = new I.EntryForm(plugin, {
      onSubmit: async () => {
        throw new Error("boom");
      },
    });
    form.render(container);
    form.amountEl.value = "5";
    await form.handleSubmit();
    assert.strictEqual(form.submitEl.disabled, false);
    assert.ok(Notice.messages[Notice.messages.length - 1].includes("boom"));
  });

  await test("EntryForm 编辑模式回填与删除按钮", async () => {
    const plugin = makePlugin();
    const container = new FakeEl("div");
    let deleted = false;
    const tx = {
      id: "x",
      type: "income",
      amount: 1000,
      category: "工资",
      account: "银行卡",
      note: "12月",
      date: "2026-12-01",
      time: "09:15",
      location: "青岛市市南区",
      lat: 36.075,
      lon: 120.32,
      images: ["记账/附件/工资条.jpg"],
      createdAt: 1,
    };
    const form = new I.EntryForm(plugin, {
      initial: tx,
      submitLabel: "保存修改",
      onSubmit: async () => {},
      onDelete: () => {
        deleted = true;
      },
    });
    form.render(container);
    assert.strictEqual(form.type, "income");
    assert.strictEqual(form.amountEl.value, "1000");
    assert.strictEqual(form.categoryEl.value, "工资");
    assert.strictEqual(form.accountEl.value, "银行卡");
    assert.strictEqual(form.dateEl.value, "2026-12-01");
    assert.strictEqual(form.timeEl.value, "09:15");
    assert.strictEqual(form.locationEl.value, "青岛市市南区");
    assert.strictEqual(form.noteEl.value, "12月");
    assert.deepStrictEqual(form.attachments.getImages(), ["记账/附件/工资条.jpg"]);
    assert.strictEqual(form.lat, 36.075);
    assert.ok(container.findAllByClass("ledger-thumb").length >= 1);
    const deleteBtn = container.findByClass("ledger-delete");
    assert.ok(deleteBtn);
    deleteBtn.dispatch("click");
    assert.strictEqual(deleted, true);
  });

  await test("ToBuyForm 渲染与提交", async () => {
    const plugin = makePlugin();
    const container = new FakeEl("div");
    const captured = [];
    const form = new I.ToBuyForm(plugin, {
      onSubmit: async (values) => {
        captured.push(values);
      },
    });
    form.render(container);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(form.dateEl.value));
    assert.ok(/^\d{2}:\d{2}$/.test(form.timeEl.value));
    await form.handleSubmit();
    assert.strictEqual(captured.length, 0);
    assert.strictEqual(Notice.messages[Notice.messages.length - 1], "请填写要买的东西");
    form.textEl.value = "牛奶";
    form.priceEl.value = "12.5";
    form.noteEl.value = "两盒";
    form.dateEl.value = "2026-12-17";
    form.timeEl.value = "9:05";
    form.locationEl.value = "超市";
    await form.handleSubmit();
    assert.strictEqual(captured.length, 1);
    assert.deepStrictEqual(captured[0], {
      text: "牛奶",
      price: 12.5,
      note: "两盒",
      date: "2026-12-17",
      time: "09:05",
      location: "超市",
      lat: null,
      lon: null,
      images: [],
    });
    form.resetEntry();
    assert.strictEqual(form.textEl.value, "");
    assert.strictEqual(form.priceEl.value, "");
    assert.strictEqual(form.locationEl.value, "");
    assert.deepStrictEqual(form.attachments.getImages(), []);
  });

  await test("LedgerView 渲染、统计、搜索、添加、切换月份", async () => {
    const initial = [
      I.normalizeTransaction({
        id: "a",
        type: "expense",
        amount: 25,
        category: "餐饮",
        account: "微信",
        note: "午饭",
        date: "2026-12-17",
        time: "14:30",
        location: "青岛市市南区",
        images: ["记账/附件/a.jpg"],
        createdAt: 2,
      }),
      I.normalizeTransaction({ id: "b", type: "income", amount: 1000, category: "工资", account: "银行卡", note: "", date: "2026-12-01", createdAt: 1 }),
    ];
    const todoItems = [
      I.normalizeToBuyItem({
        id: "t1",
        text: "牛奶",
        price: 12.5,
        date: "2026-12-17",
        time: "10:00",
        location: "超市",
        done: false,
        createdAt: 1,
      }),
    ];
    const plugin = makePlugin(initial, todoItems);
    plugin.settings.monthlyBudget = 500;
    const view = new I.LedgerView({ app: {}, plugin }, plugin);
    view.month = "2026-12";
    await view.onOpen();

    const text = view.contentEl.getText();
    assert.ok(text.includes("收入"));
    assert.ok(text.includes("支出"));
    assert.ok(text.includes("结余"));
    assert.ok(text.includes("¥1,000.00"));
    assert.ok(text.includes("¥25.00"));
    assert.ok(text.includes("¥975.00"));
    assert.ok(text.includes("12月17日 周四"));
    assert.ok(text.includes("午饭"));
    assert.ok(text.includes("14:30"));
    assert.ok(text.includes("青岛市市南区"));
    assert.ok(view.listEl.findAllByClass("ledger-thumb").length >= 1);
    assert.ok(text.includes("本月预算"));
    assert.ok(text.includes("剩余 ¥475.00"));

    view.search = "午饭";
    view.searchEl.value = "午饭";
    view.renderList();
    assert.ok(view.listEl.getText().includes("午饭"));
    assert.ok(!view.listEl.getText().includes("工资"));
    assert.ok(view.countEl.getText().includes("匹配 1 笔"));

    view.search = "";
    view.searchEl.value = "";
    view.renderList();

    view.breakdownTabs.income.dispatch("click");
    assert.strictEqual(view.breakdownType, "income");
    assert.ok(view.breakdownEl.getText().includes("工资"));

    await view.handleAdd({ type: "expense", amount: 9.9, category: "交通", account: "现金", note: "地铁", date: "2026-12-18" });
    assert.strictEqual(plugin.store.transactions.length, 3);
    assert.ok(view.contentEl.getText().includes("地铁"));
    assert.ok(view.contentEl.getText().includes("¥34.90"));
    assert.ok(view.contentEl.getText().includes("-¥9.90"));

    view.setMonth("2026-11");
    assert.strictEqual(view.monthInput.value, "2026-11");
    assert.ok(view.listEl.getText().includes("这个月还没有记账"));
    view.setMonth("2026-12");
    assert.strictEqual(view.monthInput.value, "2026-12");

    assert.strictEqual(view.page, "ledger");
    assert.ok(view.rootEl.dataset.page === "ledger");
    assert.ok(view.pageButtons.todo);
    assert.ok(view.pages.todo.hidden);
    assert.ok(view.pages.report.hidden);

    view.setPage("todo");
    assert.strictEqual(view.page, "todo");
    assert.strictEqual(view.pages.todo.hidden, false);
    assert.strictEqual(view.pages.ledger.hidden, true);
    assert.ok(view.pages.todo.getText().includes("待买清单"));
    assert.ok(view.pages.todo.getText().includes("牛奶"));
    assert.ok(view.pages.todo.getText().includes("超市"));
    assert.strictEqual(view.railBadge.getText(), "1");
    assert.ok(view.pageButtons.todo.hasClass("is-active"));

    const checkbox = view.todoActiveEl.findAllByClass("ledger-todo-check")[0];
    assert.ok(checkbox);
    checkbox.checked = true;
    checkbox.dispatch("change");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.strictEqual(plugin.todoStore.items[0].done, true);
    assert.ok(view.pages.todo.getText().includes("已完成 1 件"));
    assert.strictEqual(view.railBadge.getText(), "0");

    await view.handleTodoAdd({
      text: "面包",
      price: 0,
      note: "",
      date: "2026-12-18",
      time: "08:00",
      location: "",
      lat: null,
      lon: null,
      images: [],
    });
    assert.strictEqual(plugin.todoStore.items.length, 2);
    assert.ok(view.pages.todo.getText().includes("面包"));
    assert.strictEqual(view.railBadge.getText(), "1");

    view.setPage("report");
    assert.strictEqual(view.pages.report.hidden, false);
    assert.ok(view.pages.report.getText().includes("分类统计"));
    assert.ok(view.pages.report.getText().includes("生成月报"));

    view.setPage("ledger");
    assert.strictEqual(view.pages.ledger.hidden, false);
    assert.ok(view.pages.todo.hidden);
    assert.ok(view.pages.report.hidden);
    await view.onClose();
  });

  await test("LedgerBlockChild 代码块渲染与刷新", async () => {
    const plugin = makePlugin([
      I.normalizeTransaction({ id: "a", type: "expense", amount: 25, category: "餐饮", account: "微信", note: "午饭", date: "2026-12-17", createdAt: 2 }),
    ]);
    const container = new FakeEl("div");
    const child = new I.LedgerBlockChild(container, plugin, I.parseLedgerBlock("month: 2026-12\nlimit: 5\n"));
    child.onload();
    const text = container.getText();
    assert.ok(text.includes("2026年12月 记账"));
    assert.ok(text.includes("共 1 笔"));
    assert.ok(text.includes("¥25.00"));
    assert.ok(text.includes("午饭"));
    assert.strictEqual(plugin.blockRefreshers.size, 1);
    plugin.store.transactions.push(I.normalizeTransaction({ id: "b", type: "income", amount: 100, category: "工资", account: "现金", date: "2026-12-01", createdAt: 1 }));
    for (const fn of plugin.blockRefreshers) fn();
    assert.ok(container.getText().includes("共 2 笔"));
    child.onunload();
    assert.strictEqual(plugin.blockRefreshers.size, 0);
  });

  await test("LedgerPlugin.onload / onunload 生命周期", async () => {
    const files = new Map();
    const folders = new Map();
    const vault = {
      adapter: {
        async exists(path) {
          return files.has(path) || folders.has(path);
        },
        async read(path) {
          return files.get(path);
        },
        async write(path, data) {
          files.set(path, String(data));
        },
        async mkdir(path) {
          folders.set(path, new TFolder(path));
        },
        async remove(path) {
          files.delete(path);
        },
      },
      getAbstractFileByPath(path) {
        return folders.get(path) || null;
      },
      async createFolder(path) {
        folders.set(path, new TFolder(path));
      },
      on() {
        return {};
      },
    };
    const workspace = {
      onLayoutReady(callback) {
        callback();
      },
      getLeavesOfType() {
        return [];
      },
      getRightLeaf() {
        return null;
      },
      getLeaf() {
        return {
          async setViewState() {},
          async openFile() {},
        };
      },
      revealLeaf() {},
    };
    const app = { vault, workspace, setting: {} };
    const plugin = new LedgerPlugin(app, { id: "ledger-book" });
    await plugin.onload();
    assert.ok(plugin.store);
    assert.strictEqual(plugin.settings.folder, "记账");
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.strictEqual(plugin.store.transactions.length, 0);
    plugin.onunload();
  });

  console.log(`\n${passed} DOM tests passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
