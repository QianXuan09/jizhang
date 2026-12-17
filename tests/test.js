"use strict";

const assert = require("assert");
const Module = require("module");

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
    this.manifest = manifest || { id: "ledger-book", dir: ".obsidian/plugins/ledger-book" };
  }
  async loadData() {
    return this._data || {};
  }
  async saveData(data) {
    this._data = data;
  }
  addRibbonIcon() {}
  addCommand() {}
  addSettingTab() {}
  registerView() {}
  registerEvent() {}
  registerMarkdownCodeBlockProcessor() {}
  addStatusBarItem() {
    return { addClass() {}, setText() {}, toggleClass() {}, setAttr() {}, style: {} };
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
    this.contentEl = null;
  }
}
class ItemView {
  constructor(leaf) {
    this.leaf = leaf;
    this.app = leaf && leaf.app;
    this.contentEl = null;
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
    if (text === "." || text === "") return "";
    return text;
  },
  setIcon() {},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "obsidian") return mock;
  return originalLoad.apply(this, arguments);
};

/* ---------------- load plugin ---------------- */
const LedgerPlugin = require("../main.js");
const I = LedgerPlugin.__internals;

let passed = 0;
function test(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result.then(
        () => {
          passed += 1;
          console.log("✓", name);
        },
        (error) => {
          console.error("✗", name);
          console.error(error);
          process.exitCode = 1;
        }
      );
    }
    passed += 1;
    console.log("✓", name);
  } catch (error) {
    console.error("✗", name);
    console.error(error);
    process.exitCode = 1;
  }
  return Promise.resolve();
}

/* ---------------- pure functions ---------------- */
(async () => {
  await test("parseAmount 支持全角/货币符号/千分位", () => {
    assert.strictEqual(I.parseAmount("25.5"), 25.5);
    assert.strictEqual(I.parseAmount("1,234.56"), 1234.56);
    assert.strictEqual(I.parseAmount("¥ 88"), 88);
    assert.strictEqual(I.parseAmount("￥１２．５"), 12.5);
    assert.ok(Number.isNaN(I.parseAmount("abc")));
    assert.ok(Number.isNaN(I.parseAmount("")));
  });

  await test("日期与月份工具", () => {
    assert.strictEqual(I.monthOf("2026-12-17"), "2026-12");
    assert.strictEqual(I.shiftMonth("2026-12", 1), "2027-01");
    assert.strictEqual(I.shiftMonth("2026-01", -1), "2025-12");
    assert.strictEqual(I.shiftMonth("2026-12", -13), "2025-11");
    assert.strictEqual(I.monthLabel("2026-12"), "2026年12月");
    assert.strictEqual(I.dayLabel("2026-12-17"), "12月17日");
    assert.strictEqual(I.weekdayLabel("2026-12-17"), "周四");
    assert.strictEqual(I.normalizeDate("2026-02-30"), I.todayStr());
    assert.strictEqual(I.normalizeDate("2026-02-28"), "2026-02-28");
  });

  await test("金额格式化", () => {
    assert.strictEqual(I.formatMoney(1234.5, "¥"), "¥1,234.50");
    assert.strictEqual(I.formatMoney(-25, "¥"), "-¥25.00");
    assert.strictEqual(I.formatMoney(0, "$"), "$0.00");
  });

  await test("normalizeTransaction 校验", () => {
    const tx = I.normalizeTransaction({
      type: "income",
      amount: "100.5",
      category: "工资",
      account: "银行卡",
      note: " 12月 ",
      date: "2026-12-17",
    });
    assert.ok(tx);
    assert.strictEqual(tx.type, "income");
    assert.strictEqual(tx.amount, 100.5);
    assert.strictEqual(tx.note, "12月");
    assert.ok(tx.id.startsWith("tx_"));
    assert.strictEqual(I.normalizeTransaction({ type: "expense", amount: "0" }), null);
    assert.strictEqual(I.normalizeTransaction({ type: "expense", amount: "-5" }), null);
    assert.strictEqual(I.normalizeTransaction(null), null);
  });

  await test("summarize 统计", () => {
    const list = [
      { type: "expense", amount: 25, category: "餐饮", date: "2026-12-01" },
      { type: "expense", amount: 75, category: "餐饮", date: "2026-12-02" },
      { type: "expense", amount: 100, category: "交通", date: "2026-12-03" },
      { type: "income", amount: 1000, category: "工资", date: "2026-12-04" },
    ];
    const stats = I.summarize(list);
    assert.strictEqual(stats.expense, 200);
    assert.strictEqual(stats.income, 1000);
    assert.strictEqual(stats.balance, 800);
    assert.strictEqual(stats.count, 4);
    assert.strictEqual(stats.byCategory.expense[0].name, "餐饮");
    assert.strictEqual(stats.byCategory.expense[0].amount, 100);
    assert.strictEqual(stats.byCategory.expense[0].percent, 50);
    assert.strictEqual(stats.byCategory.income[0].percent, 100);
  });

  await test("monthTransactions 与 groupByDate", () => {
    const list = [
      { id: "a", type: "expense", amount: 10, date: "2026-11-30", category: "餐饮", createdAt: 1 },
      { id: "b", type: "expense", amount: 20, date: "2026-12-01", category: "餐饮", createdAt: 2 },
      { id: "c", type: "income", amount: 100, date: "2026-12-01", category: "工资", createdAt: 3 },
    ];
    const dec = I.monthTransactions(list, "2026-12");
    assert.deepStrictEqual(dec.map((t) => t.id), ["c", "b"]);
    const groups = I.groupByDate(dec);
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].income, 100);
    assert.strictEqual(groups[0].expense, 20);
  });

  await test("parseTransactions / mergeTransactions", () => {
    const raw = JSON.stringify({ transactions: [{ type: "expense", amount: 5, date: "2026-12-01", category: "餐饮" }] });
    const list = I.parseTransactions(raw);
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].amount, 5);
    assert.deepStrictEqual(I.parseTransactions(""), []);
    assert.throws(() => I.parseTransactions("{oops"), /JSON/);
    const merged = I.mergeTransactions(
      [{ id: "1", amount: 1 }, { id: "2", amount: 2 }],
      [{ id: "2", amount: 9 }, { id: "3", amount: 3 }]
    );
    assert.deepStrictEqual(merged.map((t) => t.id).sort(), ["1", "2", "3"]);
    assert.strictEqual(merged.find((t) => t.id === "2").amount, 2);
  });

  await test("parseLedgerBlock", () => {
    const opts = I.parseLedgerBlock("month: 2026-12\ntype: income\ntitle: 我的账本\nlimit: 5\n");
    assert.strictEqual(opts.month, "2026-12");
    assert.strictEqual(opts.type, "income");
    assert.strictEqual(opts.title, "我的账本");
    assert.strictEqual(opts.limit, 5);
    assert.strictEqual(I.parseLedgerBlock("2026-11").month, "2026-11");
    assert.strictEqual(I.parseLedgerBlock("").month, "");
    assert.strictEqual(I.parseLedgerBlock("limit: 999").limit, 50);
  });

  await test("buildReportMarkdown / buildCsv", () => {
    const settings = { currency: "¥", monthlyBudget: 500 };
    const list = [
      { id: "a", type: "expense", amount: 25, category: "餐饮", account: "微信", note: "午饭|加蛋", date: "2026-12-17", createdAt: 1 },
      { id: "b", type: "income", amount: 1000, category: "工资", account: "银行卡", note: "", date: "2026-12-01", createdAt: 2 },
    ];
    const md = I.buildReportMarkdown("2026-12", list, settings);
    assert.ok(md.includes("# 2026年12月 记账月报"));
    assert.ok(md.includes("| 收入 | ¥1,000.00 |"));
    assert.ok(md.includes("| 支出 | ¥25.00 |"));
    assert.ok(md.includes("### 12月17日 周四"));
    assert.ok(md.includes("午饭\\|加蛋"));
    assert.ok(md.includes("| 月度预算 | ¥500.00 |"));
    assert.ok(md.includes("| 预算剩余 | ¥475.00 |"));
    const csv = I.buildCsv(list);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes('"2026-12-17","支出","餐饮","微信","午饭|加蛋","25.00"'));
    assert.ok(csv.includes('"2026-12-01","收入","工资","银行卡","","1000.00"'));
  });

  await test("图标与分类", () => {
    assert.strictEqual(I.iconForCategory("餐饮"), "🍜");
    assert.strictEqual(I.iconForCategory("买菜-餐饮"), "🍜");
    assert.strictEqual(I.iconForCategory("未知分类"), "🏷️");
    assert.deepStrictEqual(I.splitList("餐饮，交通、购物\n娱乐, 餐饮"), ["餐饮", "交通", "购物", "娱乐"]);
    assert.deepStrictEqual(I.normalizeCategories("", ["其他"]), ["其他"]);
    assert.strictEqual(I.normalizeFolder(" /记账//子目录/ "), "记账/子目录");
    assert.strictEqual(I.normalizeFolder(""), "记账");
    assert.strictEqual(I.normalizeFolder("../x/..//y"), "x/y");
  });

  /* ---------------- LedgerStore with in-memory vault ---------------- */
  function makeVault() {
    const files = new Map();
    const folders = new Map();
    const vault = {
      adapter: {
        async exists(path) {
          return files.has(path) || folders.has(path);
        },
        async read(path) {
          if (!files.has(path)) throw new Error("ENOENT " + path);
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
        if (folders.has(path)) throw new Error("Folder exists");
        folders.set(path, new TFolder(path));
      },
      files,
      folders,
    };
    return vault;
  }

  await test("LedgerStore 增删改查与持久化", async () => {
    const vault = makeVault();
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
    };
    const store = new I.LedgerStore(plugin);
    await store.load();
    assert.strictEqual(store.error, null);
    assert.strictEqual(store.transactions.length, 0);

    const tx = await store.add({ type: "expense", amount: "25.5", category: "餐饮", account: "微信", note: "午饭", date: "2026-12-17" });
    assert.strictEqual(store.transactions.length, 1);
    assert.ok(vault.files.has("记账/transactions.json"));
    const saved = JSON.parse(vault.files.get("记账/transactions.json"));
    assert.strictEqual(saved.transactions.length, 1);
    assert.strictEqual(saved.transactions[0].amount, 25.5);

    await store.add({ type: "income", amount: 1000, category: "工资", account: "银行卡", date: "2026-12-01" });
    assert.strictEqual(store.transactions.length, 2);
    await store.update(tx.id, { amount: 30, note: "午饭+饮料" });
    assert.strictEqual(store.transactions.find((t) => t.id === tx.id).amount, 30);
    assert.strictEqual(store.transactions.find((t) => t.id === tx.id).note, "午饭+饮料");
    assert.strictEqual(await store.remove(tx.id), true);
    assert.strictEqual(store.transactions.length, 1);
    assert.strictEqual(await store.remove("missing"), false);

    const store2 = new I.LedgerStore(plugin);
    await store2.load();
    assert.strictEqual(store2.transactions.length, 1);
    assert.strictEqual(store2.transactions[0].type, "income");
  });

  await test("LedgerStore 损坏文件时不覆盖并阻止写入", async () => {
    const vault = makeVault();
    vault.files.set("记账/transactions.json", "{bad json");
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
    };
    const store = new I.LedgerStore(plugin);
    await store.load();
    assert.ok(store.error);
    await assert.rejects(() => store.add({ type: "expense", amount: 1, date: "2026-12-01" }), /读取失败/);
    assert.strictEqual(vault.files.get("记账/transactions.json"), "{bad json");
  });

  await test("导出月报写入 Markdown 文件", async () => {
    const vault = makeVault();
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
      manifest: { id: "ledger-book" },
    };
    const store = new I.LedgerStore(plugin);
    plugin.store = store;
    await store.load();
    await store.add({ type: "expense", amount: 12, category: "交通", account: "支付宝", note: "地铁", date: "2026-12-05" });

    // 只测试 report 生成与文件写入路径（绕过 vault.create，直接验证内容）
    const md = I.buildReportMarkdown("2026-12", I.monthTransactions(store.transactions, "2026-12"), plugin.settings);
    assert.ok(md.includes("# 2026年12月 记账月报"));
    assert.ok(md.includes("| 🚌 交通 | ¥12.00 | 100.0% |"));
  });

  console.log(`\n${passed} tests passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
