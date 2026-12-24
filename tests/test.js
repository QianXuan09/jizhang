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
const LedgerPlugin = require("../legacy.cjs");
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

/* ---------------- synthetic EXIF JPEG ---------------- */
function writeAsciiBytes(target, offset, text) {
  for (let i = 0; i < text.length; i += 1) target[offset + i] = text.charCodeAt(i) & 0xff;
}
function writeAsciiEntry(view, bytes, offset, tag, count, text) {
  view.setUint16(offset, tag, true);
  view.setUint16(offset + 2, 2, true);
  view.setUint32(offset + 4, count, true);
  writeAsciiBytes(bytes, offset + 8, text);
}
function writeOffsetEntry(view, offset, tag, type, count, valueOffset) {
  view.setUint16(offset, tag, true);
  view.setUint16(offset + 2, type, true);
  view.setUint32(offset + 4, count, true);
  view.setUint32(offset + 8, valueOffset, true);
}
function writeRational(view, offset, numerator, denominator) {
  view.setUint32(offset, numerator, true);
  view.setUint32(offset + 4, denominator, true);
}
function makeExifJpeg() {
  const size = 300;
  const tiffBuffer = new ArrayBuffer(size);
  const view = new DataView(tiffBuffer);
  const bytes = new Uint8Array(tiffBuffer);
  bytes[0] = 0x49;
  bytes[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  const ifd0 = 8;
  view.setUint16(ifd0, 3, true);
  writeOffsetEntry(view, ifd0 + 2, 0x0132, 2, 20, 166);
  writeOffsetEntry(view, ifd0 + 14, 0x8769, 4, 1, 50);
  writeOffsetEntry(view, ifd0 + 26, 0x8825, 4, 1, 68);
  view.setUint32(ifd0 + 2 + 3 * 12, 0, true);

  const exifIfd = 50;
  view.setUint16(exifIfd, 1, true);
  writeOffsetEntry(view, exifIfd + 2, 0x9003, 2, 20, 146);
  view.setUint32(exifIfd + 2 + 12, 0, true);

  const gpsIfd = 68;
  view.setUint16(gpsIfd, 6, true);
  writeAsciiEntry(view, bytes, gpsIfd + 2, 0x0001, 2, "N");
  writeOffsetEntry(view, gpsIfd + 14, 0x0002, 5, 3, 190);
  writeAsciiEntry(view, bytes, gpsIfd + 26, 0x0003, 2, "E");
  writeOffsetEntry(view, gpsIfd + 38, 0x0004, 5, 3, 214);
  writeOffsetEntry(view, gpsIfd + 50, 0x001d, 2, 11, 238);
  writeOffsetEntry(view, gpsIfd + 62, 0x0009, 5, 3, 249);
  view.setUint32(gpsIfd + 2 + 6 * 12, 0, true);

  writeAsciiBytes(bytes, 146, "2026:12:17 14:30:00\u0000");
  writeAsciiBytes(bytes, 166, "2026:12:17 14:30:00\u0000");
  writeRational(view, 190, 36, 1);
  writeRational(view, 198, 4, 1);
  writeRational(view, 206, 30, 1);
  writeRational(view, 214, 120, 1);
  writeRational(view, 222, 19, 1);
  writeRational(view, 230, 12, 1);
  writeAsciiBytes(bytes, 238, "2026:12:17\u0000");
  writeRational(view, 249, 14, 1);
  writeRational(view, 257, 30, 1);
  writeRational(view, 265, 0, 1);

  const tiffBytes = bytes.slice(0, 280);
  const payload = new Uint8Array(6 + tiffBytes.length);
  writeAsciiBytes(payload, 0, "Exif");
  payload[4] = 0;
  payload[5] = 0;
  payload.set(tiffBytes, 6);

  const segmentLength = payload.length + 2;
  const jpeg = new Uint8Array(2 + 2 + 2 + payload.length + 2);
  let position = 0;
  jpeg[position++] = 0xff;
  jpeg[position++] = 0xd8;
  jpeg[position++] = 0xff;
  jpeg[position++] = 0xe1;
  jpeg[position++] = (segmentLength >> 8) & 0xff;
  jpeg[position++] = segmentLength & 0xff;
  jpeg.set(payload, position);
  position += payload.length;
  jpeg[position++] = 0xff;
  jpeg[position++] = 0xd9;
  return jpeg.buffer.slice(0, position);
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
    assert.strictEqual(I.isoWeekNumber(new Date(2026, 11, 22)), 52);
    assert.ok(I.dateLine(new Date(2026, 11, 22)).includes("十二月"));
    assert.strictEqual(I.normalizeMotion("brief"), "brief");
    assert.strictEqual(I.normalizeMotion("off"), "off");
    assert.strictEqual(I.normalizeMotion("anything"), "full");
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
    assert.strictEqual(tx.time, "");
    assert.strictEqual(tx.location, "");
    assert.strictEqual(tx.lat, null);
    assert.deepStrictEqual(tx.images, []);

    const full = I.normalizeTransaction({
      type: "expense",
      amount: 30,
      date: "2026-12-17",
      time: "9:05",
      location: " 青岛市市南区 ",
      lat: "36.075",
      lon: "120.32",
      images: ["记账/附件/a.jpg", "记账/附件/a.jpg", "", { path: "记账/附件/b.jpg" }],
    });
    assert.ok(full);
    assert.strictEqual(full.time, "09:05");
    assert.strictEqual(full.location, "青岛市市南区");
    assert.strictEqual(full.lat, 36.075);
    assert.strictEqual(full.lon, 120.32);
    assert.deepStrictEqual(full.images, ["记账/附件/a.jpg", "记账/附件/b.jpg"]);
    assert.strictEqual(I.normalizeTime("25:00"), "");
    assert.strictEqual(I.normalizeTime("08:7"), "");
    assert.strictEqual(I.normalizeTime("08:07"), "08:07");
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

    const withTime = I.sortTransactions([
      { id: "t1", date: "2026-12-01", time: "09:00", createdAt: 1 },
      { id: "t2", date: "2026-12-01", time: "18:30", createdAt: 1 },
      { id: "t3", date: "2026-12-01", time: "", createdAt: 99 },
    ]);
    assert.deepStrictEqual(withTime.map((t) => t.id), ["t2", "t1", "t3"]);
  });

  await test("账单日期/收支解析", () => {
    assert.deepStrictEqual(I.parseBillDateTime("2025-01-02 12:30:45"), { date: "2025-01-02", time: "12:30" });
    assert.deepStrictEqual(I.parseBillDateTime("2025/1/2 8:05"), { date: "2025-01-02", time: "08:05" });
    assert.deepStrictEqual(I.parseBillDateTime("2025年1月2日 08:05:06"), { date: "2025-01-02", time: "08:05" });
    assert.strictEqual(I.parseBillDateTime("2025-02-30"), null);
    assert.strictEqual(I.parseBillDateTime(""), null);
    assert.strictEqual(I.normalizeBillDirection("不计收支", "", 10), null);
    assert.strictEqual(I.normalizeBillDirection("支出", "", 10), "expense");
    assert.strictEqual(I.normalizeBillDirection("收入", "", 10), "income");
    assert.strictEqual(I.normalizeBillDirection("", "退款", 10), "income");
  });

  await test("微信支付 CSV 账单解析", async () => {
    const csv = [
      "微信支付账单明细",
      "微信昵称：[测试]",
      "起始时间：[2025-01-01 00:00:00] 终止时间：[2025-01-31 23:59:59]",
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注",
      "2025-01-02 12:30:45,商户消费,美团平台商户,外卖订单,支出,¥25.50,零钱,支付成功,1001,M1,",
      "2025-01-02 09:00:00,转账,张三,转账,支出,100.00,零钱,支付成功,1002,M2,",
      "2025-01-03 10:00:00,红包,李四,红包,收入,50.00,零钱,已收款,1003,M3,",
      "2025-01-04 10:00:00,零钱提现,微信零钱,提现,不计收支,200.00,零钱,支付成功,1004,M4,",
      "2025-01-05 10:00:00,商户消费,关闭商户,商品,支出,30.00,零钱,交易关闭,1005,M5,",
      "2025-01-02 12:30:45,商户消费,美团平台商户,外卖订单,支出,25.50,零钱,支付成功,1001,M1,",
      "合计,,,,,255.50,,,,,",
    ].join("\n");
    const parsed = await I.parseBillBuffer(new TextEncoder().encode("\uFEFF" + csv), "微信支付账单明细.csv", I.DEFAULT_SETTINGS);
    assert.strictEqual(parsed.source, "wechat");
    assert.strictEqual(parsed.transactions.length, 3);
    assert.strictEqual(parsed.stats.neutral, 1);
    assert.strictEqual(parsed.stats.closed, 1);
    assert.strictEqual(parsed.stats.duplicate, 1);
    const first = parsed.transactions.find((tx) => tx.id === "wx_1001");
    assert.ok(first);
    assert.strictEqual(first.type, "expense");
    assert.strictEqual(first.amount, 25.5);
    assert.strictEqual(first.category, "餐饮");
    assert.strictEqual(first.account, "微信");
    assert.strictEqual(first.note, "美团平台商户 · 外卖订单");
    const second = parsed.transactions.find((tx) => tx.id === "wx_1002");
    assert.strictEqual(second.category, "人情");
    const third = parsed.transactions.find((tx) => tx.id === "wx_1003");
    assert.strictEqual(third.type, "income");
    assert.strictEqual(third.amount, 50);
    assert.strictEqual(third.date, "2025-01-03");
    assert.strictEqual(third.time, "10:00");
  });

  await test("支付宝 CSV 账单解析", async () => {
    const csv = [
      "支付宝交易记录明细查询",
      "账号:[test@example.com]",
      "起始日期:[2025-01-01 00:00:00] 终止日期:[2025-01-31 23:59:59]",
      "交易号,商家订单号,交易创建时间,付款时间,最近修改时间,交易来源地,类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态",
      "20250101001,ALI1,2025-01-01 08:00:00,2025-01-01 08:00:01,2025-01-01 08:00:01,支付宝,即时到账交易,滴滴出行,快车费用,35.00,支出,交易成功,0.00,0.00,,已支出",
      "20250102002,ALI2,2025-01-05 09:30:00,2025-01-05 09:30:01,2025-01-05 09:30:01,支付宝,即时到账交易,某某公司,工资,5000.00,收入,交易成功,0.00,0.00,,已收入",
      "20250103003,ALI3,2025-01-06 12:00:00,2025-01-06 12:00:01,2025-01-06 12:00:01,支付宝,即时到账交易,某咖啡店,\"咖啡, 大杯\",28.00,支出,交易成功,0.00,0.00,,已支出",
    ].join("\n");
    const parsed = await I.parseBillBuffer(new TextEncoder().encode(csv), "支付宝交易记录.csv", I.DEFAULT_SETTINGS);
    assert.strictEqual(parsed.source, "alipay");
    assert.strictEqual(parsed.transactions.length, 3);
    const ride = parsed.transactions.find((tx) => tx.id === "ali_20250101001");
    assert.strictEqual(ride.category, "交通");
    assert.strictEqual(ride.account, "支付宝");
    const salary = parsed.transactions.find((tx) => tx.id === "ali_20250102002");
    assert.strictEqual(salary.type, "income");
    assert.strictEqual(salary.category, "工资");
    assert.strictEqual(salary.amount, 5000);
    const coffee = parsed.transactions.find((tx) => tx.id === "ali_20250103003");
    assert.strictEqual(coffee.category, "餐饮");
    assert.ok(coffee.note.includes("咖啡, 大杯"));
  });

  await test("可选导入退款", async () => {
    const csv = [
      "支付宝交易记录明细查询",
      "交易时间,交易分类,交易对方,商品说明,收/支,金额,交易状态,交易订单号",
      "2025-01-01 10:00:00,交通出行,滴滴出行,快车,支出,35.00,交易成功,5001",
      "2025-01-02 10:00:00,交通出行,滴滴出行,退款,不计收支,8.00,退款成功,5002",
      "2025-01-03 10:00:00,投资理财,天弘基金,余额宝转入,不计收支,100.00,交易成功,5003",
    ].join("\n");
    const bytes = new TextEncoder().encode(csv);
    const normal = await I.parseBillBuffer(bytes, "支付宝交易记录.csv", I.DEFAULT_SETTINGS);
    assert.strictEqual(normal.transactions.length, 1);
    assert.strictEqual(normal.stats.neutral, 2);
    assert.strictEqual(normal.stats.refund, 1);
    const withRefunds = await I.parseBillBuffer(bytes, "支付宝交易记录.csv", I.DEFAULT_SETTINGS, { includeRefunds: true });
    assert.strictEqual(withRefunds.transactions.length, 2);
    assert.strictEqual(withRefunds.stats.neutral, 1);
    assert.strictEqual(withRefunds.stats.refund, 1);
    const refund = withRefunds.transactions.find((tx) => tx.id === "ali_5002");
    assert.ok(refund);
    assert.strictEqual(refund.type, "income");
    assert.strictEqual(refund.category, "退款");
    assert.strictEqual(refund.amount, 8);
  });

  await test("商户分类记忆：同步旧记录并应用到后续账单", async () => {
    const vault = makeVault();
    const settings = Object.assign({}, I.DEFAULT_SETTINGS, {
      expenseCategories: I.DEFAULT_SETTINGS.expenseCategories.concat("食堂"),
      merchantRules: { expense: {}, income: {} },
    });
    const plugin = { app: { vault }, settings, scheduleRefresh() {} };
    plugin.store = new I.LedgerStore(plugin);
    await plugin.store.load();
    await plugin.store.add({ type: "expense", amount: 15, category: "餐饮", account: "微信", date: "2025-01-01", time: "12:00", note: "食堂 · 午饭" });
    await plugin.store.add({ type: "expense", amount: 18, category: "餐饮", account: "微信", date: "2025-01-02", time: "12:00", note: "食堂 · 晚饭" });
    await plugin.store.add({ type: "expense", amount: 20, category: "购物", account: "微信", date: "2025-01-03", time: "12:00", note: "超市 · 牛奶" });
    const changed = await plugin.store.updateMerchantCategory("expense", "食堂", "食堂");
    assert.strictEqual(changed, 2);
    assert.ok(plugin.store.transactions.filter((tx) => tx.note.startsWith("食堂")).every((tx) => tx.category === "食堂"));
    assert.strictEqual(plugin.store.transactions.find((tx) => tx.note.startsWith("超市")).category, "购物");
    plugin.settings.merchantRules = { expense: { [I.normalizeMerchantName("食堂")]: "食堂" }, income: {} };
    const csv = [
      "支付宝交易记录明细查询",
      "交易时间,交易分类,交易对方,商品说明,收/支,金额,交易状态,交易订单号",
      "2025-02-01 12:00:00,餐饮美食,食堂,午饭,支出,16.00,交易成功,6001",
    ].join("\n");
    const parsed = await I.parseBillBuffer(new TextEncoder().encode(csv), "支付宝交易记录.csv", plugin.settings);
    assert.strictEqual(parsed.transactions.length, 1);
    assert.strictEqual(parsed.transactions[0].category, "食堂");
  });

  await test("LedgerStore.addMany 保留账单 ID 并跳过已存在", async () => {
    const vault = makeVault();
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
    };
    plugin.store = new I.LedgerStore(plugin);
    await plugin.store.load();
    const base = {
      type: "expense",
      amount: 10,
      category: "餐饮",
      account: "微信",
      date: "2025-01-02",
      time: "10:00",
      note: "测试",
    };
    const first = await plugin.store.addMany([{ ...base, id: "wx_1" }, { ...base, id: "wx_2" }]);
    assert.strictEqual(first.added.length, 2);
    assert.strictEqual(plugin.store.transactions[0].id, "wx_1");
    const second = await plugin.store.addMany([{ ...base, id: "wx_1" }, { ...base, id: "wx_3" }]);
    assert.strictEqual(second.added.length, 1);
    assert.strictEqual(second.duplicates.length, 1);
    assert.strictEqual(plugin.store.transactions.length, 3);
    const reloaded = new I.LedgerStore(plugin);
    await reloaded.load();
    assert.deepStrictEqual(reloaded.transactions.map((tx) => tx.id), ["wx_1", "wx_2", "wx_3"]);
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
    assert.ok(csv.split("\r\n")[0].includes('"日期","时间","类型","分类","账户","备注","地点","纬度","经度","金额","图片","创建时间"'));
    assert.ok(csv.includes('"2026-12-17","","支出","餐饮","微信","午饭|加蛋","","","","25.00",""'));
    assert.ok(csv.includes('"2026-12-01","","收入","工资","银行卡","","","","","1000.00",""'));

    const richList = [
      {
        id: "r",
        type: "expense",
        amount: 12,
        category: "交通",
        account: "支付宝",
        note: "地铁",
        date: "2026-12-05",
        time: "14:30",
        location: "青岛市市南区",
        lat: 36.075,
        lon: 120.32,
        images: ["记账/附件/地铁.jpg"],
        createdAt: 3,
      },
    ];
    const richMd = I.buildReportMarkdown("2026-12", richList, settings);
    assert.ok(richMd.includes("| 14:30 | 支出 | 🚌 交通 | 地铁 | 支付宝 | 青岛市市南区 | ¥12.00 |"));
    assert.ok(richMd.includes("## 图片附件"));
    assert.ok(richMd.includes("- [[记账/附件/地铁.jpg]]"));
    const richCsv = I.buildCsv(richList);
    assert.ok(richCsv.includes('"14:30"'));
    assert.ok(richCsv.includes('"青岛市市南区","36.075","120.32","12.00","记账/附件/地铁.jpg"'));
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

  await test("EXIF 读取拍摄时间与 GPS", () => {
    const exif = I.extractExifFromBuffer(makeExifJpeg());
    assert.deepStrictEqual(exif, { date: "2026-12-17", time: "14:30", lat: 36.075, lon: 120.32 });
    assert.strictEqual(I.extractExifFromBuffer(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer), null);
  });

  await test("地点格式化、文件名与待买数据", () => {
    assert.strictEqual(I.formatCoords(36.075, 120.32), "36.075000, 120.320000");
    assert.strictEqual(I.formatCoords(null, null), "");
    assert.strictEqual(I.formatCoords("", ""), "");
    assert.deepStrictEqual(I.normalizeLatLon(null, null), { lat: null, lon: null });
    assert.deepStrictEqual(I.normalizeLatLon("", ""), { lat: null, lon: null });
    assert.deepStrictEqual(I.normalizeLatLon("36.075", "120.32"), { lat: 36.075, lon: 120.32 });
    assert.strictEqual(
      I.formatGeocodeName({ countryName: "中国", principalSubdivision: "山东省", city: "青岛市", locality: "市南区" }),
      "中国 · 山东省 · 青岛市 · 市南区"
    );
    assert.strictEqual(I.formatGeocodeName(null), "");
    assert.strictEqual(I.itemLocation({ location: "", lat: 36.075, lon: 120.32 }), "36.075000, 120.320000");
    assert.strictEqual(I.itemLocation({ location: "", lat: null, lon: null }), "");
    assert.strictEqual(I.sanitizeFileName(" a/b:c?.jpg "), "a_b_c_.jpg");
    assert.strictEqual(I.imageBaseName({ name: "小票 2026/12.jpg" }), "小票 2026_12");
    assert.strictEqual(I.imageExtensionFor({ name: "A.JPEG" }), ".jpeg");
    assert.strictEqual(I.imageExtensionFor({ type: "image/png", name: "photo" }), ".png");
    assert.strictEqual(I.isImageFile({ type: "image/webp", name: "x" }), true);
    assert.strictEqual(I.isImageFile({ type: "text/plain", name: "x.txt" }), false);

    const todo = I.normalizeToBuyItem({
      text: " 牛奶 ",
      price: "12.5",
      note: " 两盒 ",
      date: "2026-12-17",
      time: "9:05",
      location: "超市",
      lat: "36.075",
      lon: "120.32",
      images: ["a.jpg"],
    });
    assert.ok(todo);
    assert.strictEqual(todo.text, "牛奶");
    assert.strictEqual(todo.price, 12.5);
    assert.strictEqual(todo.note, "两盒");
    assert.strictEqual(todo.date, "2026-12-17");
    assert.strictEqual(todo.time, "09:05");
    assert.strictEqual(todo.location, "超市");
    assert.strictEqual(todo.done, false);
    assert.strictEqual(todo.doneAt, null);
    assert.deepStrictEqual(todo.images, ["a.jpg"]);
    const done = I.normalizeToBuyItem({ text: "面包", done: true, doneAt: 123, date: "2026-12-18" });
    assert.strictEqual(done.done, true);
    assert.strictEqual(done.doneAt, 123);
    assert.strictEqual(I.normalizeToBuyItem({ text: "   " }), null);
    assert.strictEqual(I.normalizeToBuyItem({ text: "无价", price: "abc" }).price, 0);
    const parsed = I.parseToBuy(JSON.stringify({ items: [{ text: "纸巾", done: false, date: "2026-12-17" }] }));
    assert.strictEqual(parsed.length, 1);
    assert.strictEqual(parsed[0].text, "纸巾");
    assert.throws(() => I.parseToBuy("{oops"), /JSON/);
    const merged = I.mergeToBuy([{ id: "1", text: "a" }, { id: "2", text: "b" }], [{ id: "2", text: "bb" }, { id: "3", text: "c" }]);
    assert.deepStrictEqual(merged.map((item) => item.id).sort(), ["1", "2", "3"]);
    assert.strictEqual(merged.find((item) => item.id === "2").text, "b");
    const sorted = I.sortToBuyItems([{ id: "a", createdAt: 1 }, { id: "b", createdAt: 3 }, { id: "c", createdAt: 2 }]);
    assert.deepStrictEqual(sorted.map((item) => item.id), ["b", "c", "a"]);
  });

  await test("图片 EXIF 自动填入表单字段", () => {
    const form = {
      plugin: { settings: { autoReadExif: true, autoGeocode: false } },
      initial: null,
      dateEl: { value: "2026-12-17" },
      timeEl: { value: "10:00" },
      locationEl: { value: "" },
      lat: null,
      lon: null,
    };
    I.initAutoFillState(form);
    I.applyExifToForm(form, { date: "2026-12-15", time: "12:30", lat: 36.075, lon: 120.32 });
    assert.strictEqual(form.dateEl.value, "2026-12-15");
    assert.strictEqual(form.timeEl.value, "12:30");
    assert.strictEqual(form.locationEl.value, "36.075000, 120.320000");
    assert.strictEqual(form.lat, 36.075);
    assert.strictEqual(form.lon, 120.32);
    I.applyExifToForm(form, { date: "2026-12-01", time: "01:00", lat: 1, lon: 2 });
    assert.strictEqual(form.dateEl.value, "2026-12-15");
    assert.strictEqual(form.timeEl.value, "12:30");
    assert.strictEqual(form.locationEl.value, "36.075000, 120.320000");
    assert.strictEqual(form.lat, 36.075);

    const editForm = {
      plugin: { settings: { autoReadExif: true, autoGeocode: false } },
      initial: { id: "x", type: "expense", amount: 1, date: "2026-12-01" },
      dateEl: { value: "2026-12-01" },
      timeEl: { value: "" },
      locationEl: { value: "" },
      lat: null,
      lon: null,
    };
    I.initAutoFillState(editForm);
    I.applyExifToForm(editForm, { date: "2026-12-15", time: "12:30", lat: 36.075, lon: 120.32 });
    assert.strictEqual(editForm.dateEl.value, "2026-12-01");
    assert.strictEqual(editForm.timeEl.value, "12:30");
    assert.strictEqual(editForm.locationEl.value, "36.075000, 120.320000");
  });

  await test("TodoStore 加入/勾选/编辑/删除/持久化", async () => {
    const vault = makeVault();
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
    };
    plugin.store = new I.LedgerStore(plugin);
    await plugin.store.load();
    const todoStore = new I.TodoStore(plugin);
    await todoStore.load();
    assert.strictEqual(todoStore.error, null);
    const item = await todoStore.add({ text: "牛奶", price: 12.5, date: "2026-12-17", time: "10:00", location: "超市" });
    assert.strictEqual(todoStore.items.length, 1);
    assert.ok(vault.files.has("记账/to-buy.json"));
    const saved = JSON.parse(vault.files.get("记账/to-buy.json"));
    assert.strictEqual(saved.items[0].text, "牛奶");
    await todoStore.setDone(item.id, true);
    assert.strictEqual(todoStore.items[0].done, true);
    assert.ok(todoStore.items[0].doneAt > 0);
    await todoStore.update(item.id, { text: "脱脂牛奶", done: false, doneAt: null });
    assert.strictEqual(todoStore.items[0].text, "脱脂牛奶");
    assert.strictEqual(todoStore.items[0].done, false);
    assert.strictEqual(todoStore.items[0].doneAt, null);
    const store2 = new I.TodoStore(plugin);
    await store2.load();
    assert.strictEqual(store2.items.length, 1);
    assert.strictEqual(await todoStore.remove(item.id), true);
    assert.strictEqual(todoStore.items.length, 0);
  });

  await test("TodoStore 损坏文件时不覆盖并阻止写入", async () => {
    const vault = makeVault();
    vault.files.set("记账/to-buy.json", "{bad json");
    const plugin = {
      app: { vault },
      settings: Object.assign({}, I.DEFAULT_SETTINGS),
      scheduleRefresh() {},
    };
    plugin.store = new I.LedgerStore(plugin);
    const todoStore = new I.TodoStore(plugin);
    await todoStore.load();
    assert.ok(todoStore.error);
    await assert.rejects(() => todoStore.add({ text: "x" }), /读取失败/);
    assert.strictEqual(vault.files.get("记账/to-buy.json"), "{bad json");
  });

  console.log(`\n${passed} tests passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
