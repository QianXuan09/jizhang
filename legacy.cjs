"use strict";

/*
 * 潮线记账（Tideline Ledger）
 * 适用于 Obsidian 1.4+，无需构建：直接加载 main.js。
 * 界面气质参考 Tideline（潮线），代码与插画为原创实现，并把功能精简为记账 / 待买 / 月报三页。
 * 数据保存在库内 JSON 文件（默认 记账/transactions.json、记账/to-buy.json），随库同步。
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
  motion: "full",
  autoReadExif: true,
  autoGeocode: true,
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
  merchantRules: { expense: {}, income: {} },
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
/* 潮线风格：纸本 / 夜航配色与手绘素材（原创实现，参考 Tideline 气质）    */
/* ------------------------------------------------------------------ */

const TL_MONTHS = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
const TL_WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const TL_ICON_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const TL_ICONS = {
  ledger:
    TL_ICON_OPEN +
    '<path d="M3.5 5.5c2.7-.7 5.3-.3 8.5 1.5 3.2-1.8 5.8-2.2 8.5-1.5v12c-2.7-.6-5.3-.2-8.5 1.6-3.2-1.8-5.8-2.2-8.5-1.6z"/><path d="M12 7v12"/><path d="M6 9.5c1.6-.2 2.8 0 4 .7M6 13c1.6-.2 2.8 0 4 .7M14 10.2c1.2-.7 2.4-.9 4-.7M14 13.7c1.2-.7 2.4-.9 4-.7"/></svg>',
  todo:
    TL_ICON_OPEN +
    '<path d="M4.5 9.5h15l-1.7 9.2c-.1.6-.6 1-1.2 1H7.4c-.6 0-1.1-.4-1.2-1z"/><path d="M8.5 9.5c0-2.4 1.4-4.5 3.5-4.5s3.5 2.1 3.5 4.5"/><path d="M8.5 13.5c1.1.6 2.3.9 3.5.9s2.4-.3 3.5-.9"/></svg>',
  report:
    TL_ICON_OPEN +
    '<path d="M4 19.5c4.5-.7 9.5-.7 16 0"/><path d="M7 16.5v-5M12 16.5V7M17 16.5v-8"/><path d="M5 7.5c2.5-.7 5-.7 7.5 0M13 5.5c2-.4 4-.3 6 .2" opacity=".45"/></svg>',
  settings:
    TL_ICON_OPEN +
    '<circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.6"/><path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M18.4 5.6l-2.5 2.5M8.1 15.9l-2.5 2.5"/></svg>',
  quill:
    TL_ICON_OPEN +
    '<path d="M19.5 4.5c-6.8.6-11.7 4-14.5 11.5 4.7-.7 8.4-2.6 11.2-6"/><path d="M5 19c3.2-4.7 7-8.3 11.5-10.8"/><path d="M15.5 8.5l2.5 2.5"/></svg>',
};

const TL_PAGE_LABELS = { ledger: "记账", todo: "待买", report: "月报" };
const TL_PAGE_ORDER = ["ledger", "todo", "report"];
const TL_PAGE_ANGLE = { ledger: 0, todo: 112, report: 224 };

function buildCompassSvg() {
  let ticks = "";
  for (let i = 0; i < 16; i += 1) {
    const angle = (i * Math.PI) / 8;
    const inner = i % 4 === 0 ? 22 : 24;
    const x1 = (32 + Math.sin(angle) * inner).toFixed(1);
    const y1 = (32 - Math.cos(angle) * inner).toFixed(1);
    const x2 = (32 + Math.sin(angle) * 27).toFixed(1);
    const y2 = (32 - Math.cos(angle) * 27).toFixed(1);
    ticks += `<line class="${i % 4 === 0 ? "tl-compass-tick tl-compass-tick-major" : "tl-compass-tick"}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><circle class="tl-compass-ring" cx="32" cy="32" r="27"/><g class="tl-compass-ticks">${ticks}</g><g class="tl-compass-needle"><path d="M32 13 L28 35 L32 32 L36 35 Z"/><path d="M32 32 L32 49"/></g><circle class="tl-compass-dot" cx="32" cy="32" r="2"/></svg>`;
}
const TL_COMPASS_SVG = buildCompassSvg();

const TL_SCENE_SVG = `
<svg class="tl-scene" viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <g class="tl-scene-ink">
    <circle class="tl-scene-sun tl-draw" pathLength="1" cx="936" cy="56" r="22" style="animation-delay:.05s"/>
    <path class="tl-draw" pathLength="1" d="M780 84 q 6 -7 12 0 q 6 -7 12 0" style="animation-delay:.35s"/>
    <path class="tl-draw" pathLength="1" d="M820 64 q 5 -6 10 0 q 5 -6 10 0" style="animation-delay:.45s"/>
    <path class="tl-horizon" d="M14 178 C 120 172 220 174 310 176 S 520 171 640 175 S 860 180 980 174 S 1120 172 1188 176" stroke-dasharray="4 5"/>
    <path class="tl-draw" pathLength="1" d="M34 178 C 36 169 52 164 70 164 C 90 158 112 158 130 164 C 148 164 164 168 172 178" style="animation-delay:.2s"/>
    <path class="tl-draw" pathLength="1" d="M94 162 L 98 121 L 119 121 L 124 162" style="animation-delay:.3s"/>
    <path class="tl-draw" pathLength="1" d="M95 121 L 96 108 L 120 108 L 121 121" style="animation-delay:.36s"/>
    <path class="tl-draw" pathLength="1" d="M108 108 L 108 95" style="animation-delay:.4s"/>
    <path class="tl-draw tl-fill-paper" pathLength="1" d="M100 95 L 116 95 L 112 85 L 104 85 Z" style="animation-delay:.42s"/>
    <path class="tl-draw" pathLength="1" d="M99 133 L 120 133 M 98 147 L 122 147" opacity=".65" style="animation-delay:.38s"/>
    <circle class="tl-lighthouse-lamp" cx="108" cy="113" r="3.6"/>
    <path class="tl-beam" d="M114 96 L 296 54 L 316 82 L 122 105 Z"/>
    <g class="tl-boat" data-ambient="bob">
      <path class="tl-draw" pathLength="1" d="M556 168 C 598 180 662 180 704 168" style="animation-delay:.5s"/>
      <path class="tl-draw" pathLength="1" d="M574 165 C 600 169 650 169 682 164" opacity=".6" style="animation-delay:.55s"/>
      <path class="tl-draw" pathLength="1" d="M628 164 L 628 86" style="animation-delay:.58s"/>
      <path class="tl-fill-now tl-sail" d="M634 96 C 666 108 692 130 702 154 C 678 156 654 156 634 154 Z"/>
      <path class="tl-draw" pathLength="1" d="M622 96 C 592 112 576 132 572 152 C 592 154 608 154 622 153" style="animation-delay:.62s"/>
      <path class="tl-draw tl-fill-paper" pathLength="1" d="M628 86 L 660 96 L 628 99 Z" style="animation-delay:.66s"/>
    </g>
    <g class="tl-waves" data-ambient="lap">
      <path class="tl-draw" pathLength="1" d="M420 172 q 9 -5 18 0 t 18 0 t 18 0" opacity=".55"/>
      <path class="tl-draw" pathLength="1" d="M742 174 q 9 -5 18 0 t 18 0 t 18 0" opacity=".5"/>
      <path class="tl-draw" pathLength="1" d="M836 166 q 8 -4 16 0 t 16 0" opacity=".4"/>
      <path class="tl-draw" pathLength="1" d="M250 180 q 10 -5 20 0 t 20 0" opacity=".45"/>
      <path class="tl-draw" pathLength="1" d="M1030 180 q 9 -5 18 0 t 18 0" opacity=".4"/>
    </g>
    <g class="tl-twinkles" data-ambient="glow">
      <circle cx="690" cy="48" r="1.4"/><circle cx="740" cy="82" r="1"/><circle cx="1014" cy="96" r="1.3"/>
      <circle cx="310" cy="64" r="1.1"/><circle cx="886" cy="116" r="1"/>
    </g>
  </g>
</svg>`;

const TL_EMPTY_SVG = `
<svg class="tl-empty-svg" viewBox="0 0 220 80" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10 58 C 60 50 90 52 130 56 S 190 60 210 56" opacity=".35" stroke-dasharray="4 5"/>
    <path d="M88 54 C 100 62 128 62 140 54"/>
    <path d="M112 54 L 112 20"/>
    <path d="M115 26 C 132 32 142 42 146 50 C 132 51 122 51 115 50 Z" fill="currentColor" fill-opacity=".16"/>
    <path d="M109 26 C 96 34 88 44 86 50 C 96 51 104 51 110 50"/>
    <path d="M112 20 L 128 26 L 112 28 Z"/>
  </g>
</svg>`;

function isoWeekNumber(date) {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
}

function dateLine(date) {
  const value = date instanceof Date ? date : new Date();
  return `${TL_MONTHS[value.getMonth()]} · ${TL_WEEKDAYS[value.getDay()]} · 第 ${isoWeekNumber(value)} 周 · `;
}

function normalizeMotion(value) {
  return value === "brief" || value === "off" ? value : "full";
}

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

function nowTimeStr(date) {
  const value = date instanceof Date && !isNaN(date.getTime()) ? date : new Date();
  return `${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
}

function normalizeTime(value) {
  if (typeof value !== "string") return "";
  const matched = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!matched) return "";
  const hours = Number(matched[1]);
  const minutes = Number(matched[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return "";
  return `${pad2(hours)}:${pad2(minutes)}`;
}

function formatCoords(lat, lon) {
  const valid = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  if (!valid(lat) || !valid(lon)) return "";
  const latitude = Number(lat);
  const longitude = Number(lon);
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

function normalizeMerchantName(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeMerchantRules(value) {
  const out = { expense: {}, income: {} };
  if (!value || typeof value !== "object") return out;
  for (const type of ["expense", "income"]) {
    const source = value[type];
    if (!source || typeof source !== "object") continue;
    for (const [merchant, category] of Object.entries(source)) {
      const key = normalizeMerchantName(merchant);
      const label = String(category == null ? "" : category).trim();
      if (key && label) out[type][key] = label;
    }
  }
  return out;
}

function transactionMerchant(tx) {
  const note = String(tx && tx.note != null ? tx.note : "").trim();
  if (!note) return "";
  const parts = note.split(" · ");
  return parts[0] ? parts[0].trim() : "";
}

function merchantRuleFor(settings, type, merchant) {
  if (!settings || !settings.merchantRules) return "";
  const map = settings.merchantRules[type] || {};
  return map[normalizeMerchantName(merchant)] || "";
}

/* ------------------------------------------------------------------ */
/* 账单导入（微信支付 / 支付宝 CSV、XLSX、未加密 ZIP）                 */
/* ------------------------------------------------------------------ */

let _billXlsx = null;
let _billFflate = null;
let _billAliasCache = null;

function billXlsx() {
  if (_billXlsx === null) {
    try { _billXlsx = require("xlsx/dist/xlsx.core.min.js"); }
    catch (error) { _billXlsx = null; }
  }
  return _billXlsx;
}

function billFflate() {
  if (_billFflate === null) {
    try { _billFflate = require("fflate/browser"); }
    catch (error) { _billFflate = null; }
  }
  return _billFflate;
}

function billText(value) {
  return String(value == null ? "" : value).replace(/\uFEFF/g, "").trim();
}

function decodeBillBytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(data.subarray(3));
  }
  if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(data.subarray(2));
  }
  if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(data.subarray(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch (error) {
    /* 支付宝账单常见 GBK / GB18030 */
  }
  try {
    return new TextDecoder("gb18030").decode(data);
  } catch (error) {
    try { return new TextDecoder("gbk").decode(data); }
    catch (error2) { return new TextDecoder("utf-8").decode(data); }
  }
}

function isZipBytes(bytes) {
  return bytes && bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5 || bytes[2] === 7);
}

function isOleBytes(bytes) {
  return bytes && bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
}

function normalizeBillHeaderKey(value) {
  return billText(value)
    .replace(/\s+/g, "")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/：/g, ":")
    .replace(/[:]+$/g, "")
    .toLowerCase();
}

const BILL_HEADER_GROUPS = {
  time: ["交易时间", "交易创建时间", "付款时间", "创建时间", "交易发生时间", "交易日期", "日期", "datetime", "date", "time"],
  direction: ["收/支", "收支", "收支类型", "资金流向", "资金方向", "收付方向", "借贷标志", "交易方向", "in/out", "direction"],
  amount: ["金额(元)", "金额", "交易金额", "订单金额", "金额(人民币)", "金额(rmb)", "金额(¥)", "amount", "amount(cny)", "amount(rmb)"],
  counterparty: ["交易对方", "对方", "商家", "商户", "交易对象", "收款方", "付款方", "交易场所", "商户名称", "商家名称", "counterparty", "merchant"],
  goods: ["商品", "商品说明", "商品名称", "交易说明", "交易内容", "商品信息", "摘要", "说明", "description", "memo"],
  payment: ["支付方式", "收/付款方式", "付款方式", "收付款方式", "资金来源", "交易方式", "收付款渠道", "payment"],
  status: ["当前状态", "交易状态", "状态", "status"],
  order: ["交易单号", "交易号", "交易订单号", "订单号", "支付订单号", "transactionid", "transactionno", "orderid"],
  merchantOrder: ["商户单号", "商家订单号", "商户订单号", "merchantorderid"],
  type: ["交易类型", "类型", "交易分类", "分类", "type"],
  remark: ["备注", "remark", "note"],
};

function billHeaderAliases() {
  if (_billAliasCache) return _billAliasCache;
  const out = {};
  for (const [field, aliases] of Object.entries(BILL_HEADER_GROUPS)) {
    out[field] = new Set(aliases.map(normalizeBillHeaderKey));
  }
  _billAliasCache = out;
  return out;
}

function mapBillHeader(row) {
  const aliases = billHeaderAliases();
  const map = {};
  for (let index = 0; index < row.length; index += 1) {
    const key = normalizeBillHeaderKey(row[index]);
    if (!key) continue;
    for (const [field, set] of Object.entries(aliases)) {
      if (map[field] === undefined && set.has(key)) { map[field] = index; break; }
    }
  }
  return map;
}

function findBillHeader(rows) {
  let best = null;
  const limit = Math.min(rows.length, 160);
  for (let index = 0; index < limit; index += 1) {
    const map = mapBillHeader(rows[index]);
    if (map.time === undefined || map.amount === undefined) continue;
    let score = Object.keys(map).length;
    if (map.direction !== undefined) score += 2;
    if (map.counterparty !== undefined) score += 1;
    if (map.goods !== undefined) score += 1;
    if (!best || score > best.score) best = { index, map, score };
  }
  return best;
}

function detectBillSource(text, fileName) {
  const sample = `${fileName || ""}\n${String(text == null ? "" : text).slice(0, 6000)}`;
  const wx = (sample.match(/微信|wechat|weixin/gi) || []).length;
  const ali = (sample.match(/支付宝|alipay|蚂蚁/gi) || []).length;
  if (wx > ali) return "wechat";
  if (ali > wx) return "alipay";
  return "unknown";
}

function billSourceLabel(source) {
  return source === "wechat" ? "微信支付" : source === "alipay" ? "支付宝" : "未知来源";
}

function normalizeBillDirection(value, typeText, amount) {
  const text = billText(value).replace(/\s+/g, "");
  if (/不计收支|不计入|中性/.test(text)) return null;
  if (/收入|收款|资金流入|入账|贷/.test(text)) return "income";
  if (/支出|付款|资金流出|出账|借/.test(text)) return "expense";
  const type = billText(typeText);
  if (amount < 0) return "expense";
  if (/收入|退款|收款/.test(type)) return "income";
  if (/支出|付款/.test(type)) return "expense";
  return null;
}

function padBillTime(hours, minutes) {
  const h = Number(hours);
  const m = Number(minutes);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return "";
  return `${pad2(h)}:${pad2(m)}`;
}

function parseBillDateTime(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return { date: dateToStr(value), time: `${pad2(value.getHours())}:${pad2(value.getMinutes())}` };
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value >= 20000 && value <= 80000) {
      const ms = Math.round((value - 25569) * 86400000);
      const d = new Date(ms);
      return { date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`, time: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` };
    }
    return null;
  }
  const text = billText(value).replace(/^['"]|['"]$/g, "");
  if (!text) return null;
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial >= 20000 && serial <= 80000) {
      const ms = Math.round((serial - 25569) * 86400000);
      const d = new Date(ms);
      return { date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`, time: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` };
    }
  }
  let match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (!match) match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (!match) return null;
  let year;
  let month;
  let day;
  if (/^\d{4}/.test(match[1])) { year = Number(match[1]); month = Number(match[2]); day = Number(match[3]); }
  else { month = Number(match[1]); day = Number(match[2]); year = Number(match[3]); }
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
  const time = match[4] == null ? "" : padBillTime(match[4], match[5]);
  if (match[4] != null && !time) return null;
  return { date: `${year}-${pad2(month)}-${pad2(day)}`, time };
}

function parseBillCsvRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quoted) {
      if (ch === '"') {
        if (text[index + 1] === '"') { field += '"'; index += 1; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }
  return rows;
}

function detectBillDelimiter(text) {
  const lines = text.split(/\r?\n/).slice(0, 120).filter((line) => line.trim());
  let best = ",";
  let bestScore = -1;
  for (const delimiter of [",", "\t", ";"]) {
    let score = 0;
    for (const line of lines) {
      const row = parseBillCsvRows(line, delimiter)[0] || [];
      score += Object.keys(mapBillHeader(row)).length;
    }
    if (score > bestScore) { bestScore = score; best = delimiter; }
  }
  return best;
}

function billCategory(type, haystack, settings) {
  const text = String(haystack == null ? "" : haystack).toLowerCase();
  const list = categoriesFor(settings || DEFAULT_SETTINGS, type);
  const hints = type === "income"
    ? [
        ["退款", ["退款", "退回", "退费", "返还"]],
        ["工资", ["工资", "薪资", "代发工资", "薪酬"]],
        ["奖金", ["奖金", "绩效", "年终", "提成"]],
        ["理财", ["理财", "基金", "收益", "利息", "分红", "余额宝"]],
        ["兼职", ["兼职", "稿费", "劳务", "外快"]],
        ["人情", ["红包", "礼金", "转账", "收款"]],
      ]
    : [
        ["医疗", ["医院", "药房", "药店", "挂号", "诊所", "体检", "医保", "买药"]],
        ["餐饮", ["餐饮", "餐厅", "饭店", "外卖", "美团", "饿了么", "麦当劳", "肯德基", "星巴克", "咖啡", "奶茶", "食堂", "火锅", "烧烤", "小吃", "面馆", "午饭", "早餐", "晚餐"]],
        ["交通", ["交通", "打车", "滴滴", "地铁", "公交", "高德", "顺风车", "加油", "停车", "高速", "火车票", "铁路", "机票", "航空", "哈啰", "青桔"]],
        ["通讯", ["话费", "流量", "宽带", "中国移动", "中国联通", "中国电信", "通信"]],
        ["水电", ["水费", "电费", "燃气", "天然气", "水电", "供暖"]],
        ["居住", ["房租", "租房", "物业", "居住", "住房", "自如", "链家", "贝壳"]],
        ["学习", ["学费", "课程", "教育", "培训", "书店", "书籍", "得到", "考试", "文具"]],
        ["娱乐", ["电影", "游戏", "会员", "视频", "音乐", "ktv", "网吧", "爱奇艺", "腾讯视频", "网易云", "steam", "演出", "门票", "景区"]],
        ["购物", ["淘宝", "天猫", "京东", "拼多多", "超市", "便利店", "沃尔玛", "永辉", "盒马", "美团优选", "商场", "服饰", "数码", "日用百货", "百货"]],
        ["人情", ["红包", "转账", "礼金", "礼物", "份子", "人情", "礼品"]],
      ];
  for (const [category, words] of hints) {
    if (!list.includes(category)) continue;
    if (words.some((word) => text.includes(word))) return category;
  }
  if (list.includes("其他")) return "其他";
  return list[0] || "其他";
}

function billAccount(source, payment, settings) {
  const accounts = (settings && Array.isArray(settings.accounts) && settings.accounts.length ? settings.accounts : DEFAULT_SETTINGS.accounts).map((item) => String(item));
  const sourceName = source === "wechat" ? "微信" : source === "alipay" ? "支付宝" : "";
  if (sourceName && accounts.includes(sourceName)) return sourceName;
  const text = billText(payment);
  let guessed = "";
  if (/支付宝|花呗|余额宝|芝麻/.test(text)) guessed = "支付宝";
  else if (/微信|零钱/.test(text)) guessed = "微信";
  else if (/信用卡|花呗|白条/.test(text)) guessed = "信用卡";
  else if (/银行|储蓄卡|借记卡/.test(text)) guessed = "银行卡";
  else if (text) { const exact = accounts.find((item) => item.toLowerCase() === text.toLowerCase()); if (exact) guessed = exact; }
  if (guessed && accounts.includes(guessed)) return guessed;
  if (sourceName) { const partial = accounts.find((item) => item.includes(sourceName) || sourceName.includes(item)); if (partial) return partial; }
  if (text) { const partial = accounts.find((item) => item && (text.toLowerCase().includes(item.toLowerCase()) || item.toLowerCase().includes(text.toLowerCase()))); if (partial) return partial; }
  return accounts[0] || sourceName || "现金";
}

function billNote(counterparty, goods, typeText, payment, status, account) {
  const parts = [];
  const seen = new Set();
  const add = (value) => {
    const text = billText(value);
    if (!text || seen.has(text)) return;
    seen.add(text);
    parts.push(text);
  };
  add(counterparty);
  add(goods);
  const type = billText(typeText);
  if (!parts.length) add(type);
  else if (type && !/商户消费|即时到账交易|交易付款|消费|其它|其他/.test(type) && !parts.some((part) => part.includes(type))) add(type);
  const paid = billText(payment);
  if (paid && /银行|信用卡|花呗|白条|储蓄卡|借记卡/.test(paid) && paid !== account && !parts.some((part) => part.includes(paid))) add(paid);
  const st = billText(status);
  if (st && !/支付成功|交易成功|交易完成|已收款|收款成功|已存入零钱|资金到账/.test(st)) add(st);
  return parts.join(" · ").slice(0, 220);
}

function billHash(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function parseBillTable(rows, options) {
  const opts = options || {};
  const header = findBillHeader(rows);
  if (!header) return null;
  const prefixText = rows.slice(0, header.index).map((row) => row.join(" ")).join("\n");
  const source = opts.sourceHint && opts.sourceHint !== "unknown" ? opts.sourceHint : detectBillSource(prefixText, opts.fileName);
  const settings = opts.settings || DEFAULT_SETTINGS;
  const usedIds = opts.usedIds || new Set();
  const usedOrders = opts.usedOrders || new Set();
  const map = header.map;
  const cell = (row, field) => (map[field] === undefined ? "" : row[map[field]]);
  const stats = { rows: 0, valid: 0, neutral: 0, refund: 0, closed: 0, invalid: 0, duplicate: 0 };
  const transactions = [];
  const sourcePrefix = source === "wechat" ? "wx" : source === "alipay" ? "ali" : "bill";

  for (let index = header.index + 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (!row || !row.length) continue;
    const joined = row.map((value) => billText(value)).join("");
    if (!joined) continue;
    stats.rows += 1;
    const parsedTime = parseBillDateTime(cell(row, "time"));
    const amount = parseAmount(cell(row, "amount"));
    if (!parsedTime || !Number.isFinite(amount) || amount === 0) {
      if (/合计|总计|共\d+笔|收入[:：]|支出[:：]|退款[:：]/.test(joined)) continue;
      stats.invalid += 1;
      continue;
    }
    const typeText = billText(cell(row, "type"));
    const status = billText(cell(row, "status"));
    let direction = normalizeBillDirection(cell(row, "direction"), typeText, amount);
    const isRefund = !direction && (/退款/.test(status) || /退款/.test(typeText));
    if (!direction) {
      if (isRefund) {
        stats.refund += 1;
        if (opts.includeRefunds) direction = "income";
        else { stats.neutral += 1; continue; }
      } else {
        stats.neutral += 1;
        continue;
      }
    }
    if (/交易关闭|已关闭|关闭|支付失败|交易失败|失败|撤销|已撤销|取消|等待付款|未支付/.test(status)) { stats.closed += 1; continue; }
    const counterparty = billText(cell(row, "counterparty"));
    const goods = billText(cell(row, "goods"));
    const payment = billText(cell(row, "payment"));
    const order = billText(cell(row, "order"));
    const remark = billText(cell(row, "remark"));
    const account = billAccount(source, payment, settings);
    const note = billNote(counterparty, goods, typeText, payment, status, account) || remark || typeText || "账单导入";
    const merchant = counterparty || goods || typeText;
    const incomeRefund = isRefund && direction === "income" && categoriesFor(settings, "income").includes("退款");
    const ruleCategory = merchantRuleFor(settings, direction, merchant);
    const category = incomeRefund
      ? "退款"
      : ruleCategory && categoriesFor(settings, direction).includes(ruleCategory)
        ? ruleCategory
        : billCategory(direction, [counterparty, goods, typeText, remark, payment, status].join(" "), settings);
    const transaction = normalizeTransaction({
      id: "",
      type: direction,
      amount: Math.abs(amount),
      category,
      account,
      note,
      date: parsedTime.date,
      time: parsedTime.time,
      location: "",
      lat: null,
      lon: null,
      images: [],
      createdAt: Date.now() + index,
    });
    if (!transaction) { stats.invalid += 1; continue; }
    const cleanOrder = order.replace(/[^0-9A-Za-z_-]/g, "");
    let id = "";
    if (cleanOrder) {
      const orderKey = `${sourcePrefix}:${cleanOrder}`;
      if (usedOrders.has(orderKey)) { stats.duplicate += 1; continue; }
      usedOrders.add(orderKey);
      id = `${sourcePrefix}_${cleanOrder}`;
    } else {
      const fingerprint = [sourcePrefix, parsedTime.date, parsedTime.time, transaction.amount, direction, counterparty, goods, typeText].join("|");
      const base = `${sourcePrefix}_${billHash(fingerprint)}`;
      let suffix = 1;
      id = base;
      while (usedIds.has(id)) { suffix += 1; id = `${base}_${suffix}`; }
      usedIds.add(id);
    }
    if (usedIds.has(id)) { stats.duplicate += 1; continue; }
    usedIds.add(id);
    transaction.id = id;
    transactions.push(transaction);
    stats.valid += 1;
  }
  return { source, format: opts.format || "CSV", transactions, stats, headerRow: header.index };
}

function mergeBillResults(results, fileName) {
  const out = { source: "unknown", format: "", transactions: [], stats: { rows: 0, valid: 0, neutral: 0, refund: 0, closed: 0, invalid: 0, duplicate: 0 }, fileName: fileName || "", files: [] };
  for (const result of results) {
    if (!result) continue;
    if (out.source === "unknown" && result.source && result.source !== "unknown") out.source = result.source;
    out.transactions.push(...result.transactions);
    for (const key of Object.keys(out.stats)) out.stats[key] += result.stats?.[key] || 0;
    out.files.push(result.fileName || result.format);
  }
  out.format = Array.from(new Set(results.map((item) => item && item.format).filter(Boolean))).join("+") || "";
  return out;
}

async function parseBillBuffer(input, fileName, settings, options) {
  const opts = options || {};
  const name = billText(fileName);
  const lower = name.toLowerCase();
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const fileFormat = /\.zip$/i.test(lower) ? "ZIP" : /\.(xlsx|xls)$/i.test(lower) || isZipBytes(bytes) || isOleBytes(bytes) ? "XLSX" : "CSV";
  const settingsValue = settings || DEFAULT_SETTINGS;
  const shared = { usedIds: new Set(), usedOrders: new Set(), sourceHint: detectBillSource("", name) };

  if (fileFormat === "ZIP") {
    const fflate = billFflate();
    if (!fflate) throw new Error("缺少 ZIP 解析组件，无法导入压缩包");
    let files;
    try { files = fflate.unzipSync(bytes); }
    catch (error) { throw new Error("无法解压这个压缩包。如果它是微信/支付宝的加密账单包，请先用密码解压，再导入里面的 CSV / XLSX 文件"); }
    const results = [];
    for (const entry of Object.keys(files)) {
      if (/(^|\/)(__MACOSX|\._)/.test(entry)) continue;
      if (!/\.(csv|xlsx|xls|txt)$/i.test(entry)) continue;
      try {
        const result = await parseBillBuffer(files[entry], entry.split("/").pop(), settingsValue, { ...opts, usedIds: shared.usedIds, usedOrders: shared.usedOrders, sourceHint: detectBillSource("", entry) });
        if (result) results.push(result);
      } catch (error) {
        console.warn("[ledger-book] 压缩包内账单读取失败", entry, error);
      }
    }
    if (!results.length) throw new Error("压缩包里没有找到可读取的 CSV / XLSX 账单文件");
    const merged = mergeBillResults(results, name);
    merged.format = "ZIP";
    return merged;
  }

  if (fileFormat === "XLSX") {
    const xlsx = billXlsx();
    if (!xlsx) throw new Error("缺少 XLSX 解析组件，无法读取 .xlsx / .xls 账单");
    let workbook;
    try { workbook = xlsx.read(bytes, { type: "array", cellDates: true }); }
    catch (error) { throw new Error("无法读取这个表格文件；请确认文件没有加密损坏，或直接导出 CSV 再导入"); }
    const results = [];
    for (const sheetName of workbook.SheetNames || []) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      let rows;
      try { rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "", blankrows: false }); }
      catch (error) { continue; }
      const sample = `${sheetName}\n${rows.slice(0, 12).map((row) => row.join(" ")).join("\n")}`;
      const sheetSource = detectBillSource(sample, name);
      const result = parseBillTable(rows, { format: "XLSX", sourceHint: sheetSource, fileName: name, settings: settingsValue, usedIds: shared.usedIds, usedOrders: shared.usedOrders, includeRefunds: Boolean(opts.includeRefunds) });
      if (result) { result.fileName = sheetName; results.push(result); }
    }
    if (!results.length) throw new Error("没有在这个表格里识别到微信支付或支付宝账单表头");
    return mergeBillResults(results, name);
  }

  const text = decodeBillBytes(bytes);
  const delimiter = detectBillDelimiter(text);
  const rows = parseBillCsvRows(text, delimiter);
  const result = parseBillTable(rows, {
    format: "CSV",
    sourceHint: detectBillSource(text.slice(0, 3000), name),
    fileName: name,
    settings: settingsValue,
    usedIds: shared.usedIds,
    usedOrders: shared.usedOrders,
    includeRefunds: Boolean(opts.includeRefunds),
  });
  if (!result) throw new Error("没有识别到微信支付或支付宝账单表头");
  result.fileName = name;
  return result;
}


function formatGeocodeName(data) {
  if (!data || typeof data !== "object") return "";
  const parts = [];
  const candidates = [
    data.countryName || data.country,
    data.principalSubdivision,
    data.city,
    data.locality,
    data.postcode,
  ];
  for (const candidate of candidates) {
    const text = String(candidate == null ? "" : candidate).trim();
    if (text && !parts.includes(text)) parts.push(text);
  }
  return parts.join(" · ");
}

function itemLocation(item) {
  if (!item) return "";
  const location = String(item.location == null ? "" : item.location).trim();
  if (location) return location;
  return formatCoords(item.lat, item.lon);
}

/* ------------------------------------------------------------------ */
/* EXIF（JPEG / PNG eXIf / HEIC 中的 Exif 块）                          */
/* ------------------------------------------------------------------ */

const EXIF_TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function bytesToAscii(bytes, start, length) {
  let text = "";
  const end = Math.min(bytes.length, start + Math.max(0, length));
  for (let i = Math.max(0, start); i < end; i += 1) {
    const code = bytes[i];
    if (code === 0) break;
    text += String.fromCharCode(code);
  }
  return text;
}

function readIfdEntries(view, bytes, ifdOffset, little) {
  const entries = new Map();
  if (ifdOffset < 0 || ifdOffset + 2 > bytes.length) return entries;
  const count = view.getUint16(ifdOffset, little);
  const max = Math.min(count, 512);
  for (let i = 0; i < max; i += 1) {
    const offset = ifdOffset + 2 + i * 12;
    if (offset + 12 > bytes.length) break;
    const tag = view.getUint16(offset, little);
    const type = view.getUint16(offset + 2, little);
    const num = view.getUint32(offset + 4, little);
    entries.set(tag, { tag, type, num, valueOffset: offset + 8 });
  }
  return entries;
}

function exifValueOffset(view, entry, little, bytesLength, tiffOffset) {
  if (!entry) return -1;
  const size = (EXIF_TYPE_SIZES[entry.type] || 1) * entry.num;
  if (size <= 4) return entry.valueOffset;
  if (entry.valueOffset + 4 > bytesLength) return -1;
  return tiffOffset + view.getUint32(entry.valueOffset, little);
}

function exifReadAscii(view, bytes, entry, little, tiffOffset) {
  const offset = exifValueOffset(view, entry, little, bytes.length, tiffOffset);
  if (offset < 0) return "";
  return bytesToAscii(bytes, offset, entry.num);
}

function exifReadUint(view, bytes, entry, little, tiffOffset) {
  const offset = exifValueOffset(view, entry, little, bytes.length, tiffOffset);
  if (offset < 0 || offset + 4 > bytes.length) return null;
  if (entry.type === 3) return view.getUint16(offset, little);
  if (entry.type === 4) return view.getUint32(offset, little);
  if (entry.type === 1) return bytes[offset];
  return null;
}

function exifReadRationals(view, bytes, entry, little, tiffOffset) {
  const offset = exifValueOffset(view, entry, little, bytes.length, tiffOffset);
  if (offset < 0) return [];
  const count = Math.min(entry.num, 8);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const pos = offset + i * 8;
    if (pos + 8 > bytes.length) break;
    const numerator = entry.type === 10 ? view.getInt32(pos, little) : view.getUint32(pos, little);
    const denominator = entry.type === 10 ? view.getInt32(pos + 4, little) : view.getUint32(pos + 4, little);
    if (!denominator) continue;
    list.push(numerator / denominator);
  }
  return list;
}

function formatExifDateTime(text) {
  const matched = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(text == null ? "" : text).trim());
  if (!matched) return null;
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const hours = Number(matched[4]);
  const minutes = Number(matched[5]);
  if (hours > 23 || minutes > 59) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { date: `${year}-${pad2(month)}-${pad2(day)}`, time: `${pad2(hours)}:${pad2(minutes)}` };
}

function parseTiffExif(bytes, tiffOffset) {
  if (!bytes || tiffOffset < 0 || tiffOffset + 8 > bytes.length) return null;
  const order = bytesToAscii(bytes, tiffOffset, 2);
  const little = order === "II";
  if (!little && order !== "MM") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(tiffOffset + 2, little) !== 42) return null;
  const ifd0Offset = tiffOffset + view.getUint32(tiffOffset + 4, little);
  const ifd0 = readIfdEntries(view, bytes, ifd0Offset, little);
  if (!ifd0.size) return null;

  let exifIfd = null;
  const exifPointerEntry = ifd0.get(0x8769);
  if (exifPointerEntry) {
    const pointer = exifReadUint(view, bytes, exifPointerEntry, little, tiffOffset);
    if (pointer != null) exifIfd = readIfdEntries(view, bytes, tiffOffset + pointer, little);
  }
  let dateTimeEntry = exifIfd ? exifIfd.get(0x9003) || exifIfd.get(0x9004) : null;
  let dateTimeText = dateTimeEntry ? exifReadAscii(view, bytes, dateTimeEntry, little, tiffOffset) : "";
  if (!dateTimeText) {
    const fallback = ifd0.get(0x0132);
    if (fallback) dateTimeText = exifReadAscii(view, bytes, fallback, little, tiffOffset);
  }
  let parsedDateTime = formatExifDateTime(dateTimeText);

  let gpsIfd = null;
  const gpsPointerEntry = ifd0.get(0x8825);
  if (gpsPointerEntry) {
    const pointer = exifReadUint(view, bytes, gpsPointerEntry, little, tiffOffset);
    if (pointer != null) gpsIfd = readIfdEntries(view, bytes, tiffOffset + pointer, little);
  }
  let latitude = null;
  let longitude = null;
  let altitude = null;
  if (gpsIfd) {
    const latEntry = gpsIfd.get(0x0002);
    const lonEntry = gpsIfd.get(0x0004);
    if (latEntry) {
      const values = exifReadRationals(view, bytes, latEntry, little, tiffOffset);
      const refEntry = gpsIfd.get(0x0001);
      const ref = (refEntry ? exifReadAscii(view, bytes, refEntry, little, tiffOffset) : "").toUpperCase();
      if (values.length >= 3) {
        let value = values[0] + values[1] / 60 + values[2] / 3600;
        if (ref.startsWith("S")) value = -value;
        if (Number.isFinite(value) && Math.abs(value) <= 90) latitude = value;
      }
    }
    if (lonEntry) {
      const values = exifReadRationals(view, bytes, lonEntry, little, tiffOffset);
      const refEntry = gpsIfd.get(0x0003);
      const ref = (refEntry ? exifReadAscii(view, bytes, refEntry, little, tiffOffset) : "").toUpperCase();
      if (values.length >= 3) {
        let value = values[0] + values[1] / 60 + values[2] / 3600;
        if (ref.startsWith("W")) value = -value;
        if (Number.isFinite(value) && Math.abs(value) <= 180) longitude = value;
      }
    }
    const altitudeEntry = gpsIfd.get(0x0006);
    if (altitudeEntry) {
      const values = exifReadRationals(view, bytes, altitudeEntry, little, tiffOffset);
      if (values.length) {
        const refEntry = gpsIfd.get(0x0005);
        const ref = refEntry ? exifReadUint(view, bytes, refEntry, little, tiffOffset) : 0;
        altitude = ref === 1 ? -values[0] : values[0];
      }
    }
    if (!parsedDateTime) {
      const dateStampEntry = gpsIfd.get(0x001D);
      const timeStampEntry = gpsIfd.get(0x0009);
      if (dateStampEntry && timeStampEntry) {
        const dateText = exifReadAscii(view, bytes, dateStampEntry, little, tiffOffset);
        const timeParts = exifReadRationals(view, bytes, timeStampEntry, little, tiffOffset);
        const dm = /^(\d{4})[:\-](\d{2})[:\-](\d{2})/.exec(dateText);
        if (dm && timeParts.length >= 3) {
          const utc = new Date(
            Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Math.floor(timeParts[0]), Math.floor(timeParts[1]), Math.floor(timeParts[2]))
          );
          if (!isNaN(utc.getTime())) parsedDateTime = { date: dateToStr(utc), time: nowTimeStr(utc) };
        }
      }
    }
  }

  const result = {};
  if (parsedDateTime) {
    result.date = parsedDateTime.date;
    result.time = parsedDateTime.time;
  }
  if (latitude != null && longitude != null) {
    result.lat = Math.round(latitude * 1e6) / 1e6;
    result.lon = Math.round(longitude * 1e6) / 1e6;
  }
  if (altitude != null) result.altitude = Math.round(altitude * 10) / 10;
  return Object.keys(result).length ? result : null;
}

function parseJpegExif(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let index = 2;
  while (index + 1 < bytes.length) {
    if (bytes[index] !== 0xff) {
      index += 1;
      continue;
    }
    let marker = bytes[index + 1];
    while (marker === 0xff) {
      index += 1;
      marker = bytes[index + 1];
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      index += 2;
      continue;
    }
    if (marker === 0xd9) break;
    if (index + 4 > bytes.length) break;
    const segmentLength = view.getUint16(index + 2, false);
    if (segmentLength < 2) break;
    const dataStart = index + 4;
    if (marker === 0xe1 && dataStart + 6 <= bytes.length) {
      if (
        bytesToAscii(bytes, dataStart, 4) === "Exif" &&
        bytes[dataStart + 4] === 0 &&
        bytes[dataStart + 5] === 0
      ) {
        const parsed = parseTiffExif(bytes, dataStart + 6);
        if (parsed) return parsed;
      }
    }
    if (marker === 0xda) break;
    index += 2 + segmentLength;
  }
  return null;
}

function parsePngExif(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = bytesToAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    if (type === "eXIf" && dataStart + length <= bytes.length) {
      const parsed = parseTiffExif(bytes, dataStart);
      if (parsed) return parsed;
    }
    if (type === "IEND") break;
    offset = dataStart + length + 4;
  }
  return null;
}

function sanitizeFileName(value) {
  const text = String(value == null ? "" : value)
    .replace(/[\\/:*?"<>|#^\[\]\n\r\t]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 80) || "图片";
}

function isImageFile(file) {
  if (!file) return false;
  if (String(file.type || "").toLowerCase().startsWith("image/")) return true;
  return /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif|tiff?)$/i.test(String(file.name || ""));
}

function imageExtensionFor(file) {
  const name = String(file && file.name ? file.name : "");
  const matched = /\.([A-Za-z0-9]+)$/.exec(name);
  if (matched) return `.${matched[1].toLowerCase()}`;
  const type = String(file && file.type ? file.type : "").toLowerCase();
  const map = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/heic": ".heic",
    "image/heif": ".heif",
    "image/bmp": ".bmp",
    "image/avif": ".avif",
    "image/svg+xml": ".svg",
  };
  return map[type] || ".jpg";
}

function imageBaseName(file) {
  const name = String(file && file.name ? file.name : "图片");
  return sanitizeFileName(name.replace(/\.[^.]+$/, "")) || "图片";
}

async function readFileBuffer(file) {
  if (file && typeof file.arrayBuffer === "function") return file.arrayBuffer();
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
      reader.readAsArrayBuffer(file);
    });
  }
  throw new Error("无法读取图片文件");
}

function extractExifFromBuffer(input) {
  let bytes;
  if (input instanceof Uint8Array) bytes = input;
  else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else return null;
  if (bytes.length < 8) return null;
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      const parsed = parseJpegExif(bytes);
      if (parsed) return parsed;
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      const parsed = parsePngExif(bytes);
      if (parsed) return parsed;
    }
    if ((bytes[0] === 0x49 && bytes[1] === 0x49) || (bytes[0] === 0x4d && bytes[1] === 0x4d)) {
      const parsed = parseTiffExif(bytes, 0);
      if (parsed) return parsed;
    }
    /* HEIC / 其他容器：查找 Exif\0\0 头并解析后面的 TIFF 数据 */
    const limit = Math.min(bytes.length - 6, 4 * 1024 * 1024);
    for (let i = 0; i < limit; i += 1) {
      if (
        bytes[i] === 0x45 &&
        bytes[i + 1] === 0x78 &&
        bytes[i + 2] === 0x69 &&
        bytes[i + 3] === 0x66 &&
        bytes[i + 4] === 0 &&
        bytes[i + 5] === 0
      ) {
        const parsed = parseTiffExif(bytes, i + 6);
        if (parsed) return parsed;
      }
    }
  } catch (error) {
    console.warn("[ledger-book] EXIF 解析失败", error);
  }
  return null;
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

function normalizeImages(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const list = [];
  for (const entry of value) {
    let imagePath = "";
    if (typeof entry === "string") imagePath = entry.trim();
    else if (entry && typeof entry === "object" && typeof entry.path === "string") imagePath = entry.path.trim();
    if (!imagePath || seen.has(imagePath)) continue;
    seen.add(imagePath);
    list.push(imagePath);
  }
  return list;
}

function normalizeLatLon(latValue, lonValue) {
  const valid = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  if (!valid(latValue) || !valid(lonValue)) return { lat: null, lon: null };
  const latitude = Number(latValue);
  const longitude = Number(lonValue);
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return { lat: null, lon: null };
  return { lat: Math.round(latitude * 1e6) / 1e6, lon: Math.round(longitude * 1e6) / 1e6 };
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
  const coords = normalizeLatLon(input.lat, input.lon);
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
    time: normalizeTime(input.time),
    location: String(input.location == null ? "" : input.location).trim(),
    lat: coords.lat,
    lon: coords.lon,
    images: normalizeImages(input.images),
    createdAt,
  };
}

function normalizeToBuyItem(input) {
  if (!input || typeof input !== "object") return null;
  const text = String(input.text == null ? input.name == null ? "" : input.name : input.text).trim();
  if (!text) return null;
  const price = parseAmount(input.price);
  const coords = normalizeLatLon(input.lat, input.lon);
  const created = Number(input.createdAt);
  const createdAt = Number.isFinite(created) && created > 0 ? created : Date.now();
  const done = Boolean(input.done);
  const doneAtValue = Number(input.doneAt);
  const doneAt = done ? (Number.isFinite(doneAtValue) && doneAtValue > 0 ? doneAtValue : Date.now()) : null;
  return {
    id: String(input.id || generateId()),
    text,
    note: String(input.note == null ? "" : input.note).trim(),
    price: Number.isFinite(price) && price > 0 ? round2(price) : 0,
    date: normalizeDate(input.date),
    time: normalizeTime(input.time),
    location: String(input.location == null ? "" : input.location).trim(),
    lat: coords.lat,
    lon: coords.lon,
    images: normalizeImages(input.images),
    done,
    doneAt,
    createdAt,
  };
}

function parseToBuy(raw) {
  if (raw == null || !String(raw).trim()) return [];
  const parsed = JSON.parse(String(raw));
  let list;
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && Array.isArray(parsed.items)) list = parsed.items;
  else throw new Error("待买文件格式不正确");
  return list.map(normalizeToBuyItem).filter(Boolean);
}

function mergeToBuy(primary, secondary) {
  const map = new Map();
  for (const item of [...(primary || []), ...(secondary || [])]) {
    if (!item || !item.id) continue;
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

function sortToBuyItems(list) {
  return (list || []).slice().sort((a, b) => {
    const ca = Number(a.createdAt) || 0;
    const cb = Number(b.createdAt) || 0;
    if (ca !== cb) return cb - ca;
    return String(b.id).localeCompare(String(a.id));
  });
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
    const ta = a.time || "";
    const tb = b.time || "";
    if (ta !== tb) return ta < tb ? 1 : -1;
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
      lines.push("| 时间 | 类型 | 分类 | 备注 | 账户 | 地点 | 金额 |");
      lines.push("| :--- | :--- | :--- | :--- | :--- | :--- | ---: |");
      for (const tx of day.items) {
        lines.push(
          `| ${tx.time || ""} | ${tx.type === "income" ? "收入" : "支出"} | ${escapeMdCell(`${iconForCategory(tx.category)} ${tx.category}`)} | ${escapeMdCell(tx.note || "")} | ${escapeMdCell(tx.account)} | ${escapeMdCell(itemLocation(tx))} | ${formatMoney(tx.amount, currency)} |`
        );
      }
      lines.push("");
    }
  }
  const withImages = txList.filter((tx) => Array.isArray(tx.images) && tx.images.length);
  if (withImages.length) {
    lines.push("## 图片附件");
    lines.push("");
    for (const tx of withImages) {
      const label = `${tx.date}${tx.time ? ` ${tx.time}` : ""} · ${tx.category}${tx.note ? ` · ${tx.note}` : ""}`;
      for (const imagePath of tx.images) {
        lines.push(`- [[${imagePath}]] — ${escapeMdCell(label)}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}

function buildCsv(list) {
  const rows = [["日期", "时间", "类型", "分类", "账户", "备注", "地点", "纬度", "经度", "金额", "图片", "创建时间"]];
  for (const tx of sortTransactions(list || [])) {
    rows.push([
      tx.date,
      tx.time || "",
      tx.type === "income" ? "收入" : "支出",
      tx.category,
      tx.account,
      tx.note || "",
      itemLocation(tx),
      tx.lat == null ? "" : tx.lat,
      tx.lon == null ? "" : tx.lon,
      Number(tx.amount).toFixed(2),
      (tx.images || []).join(" | "),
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

function initAutoFillState(form) {
  form._autoDate = form.dateEl ? form.dateEl.value : "";
  form._autoTime = form.timeEl ? form.timeEl.value : "";
  form._autoLocation = form.locationEl ? form.locationEl.value : "";
  form._autoFilledDate = false;
  form._autoFilledTime = false;
  form._autoFilledLocation = false;
}

function shouldExifReplace(form, current, lastAuto, kind, isDate) {
  if (form.initial) {
    if (isDate) return false;
    return !current;
  }
  if (form["_autoFilled" + kind]) return false;
  return !current || current === lastAuto;
}

function applyExifToForm(form, exif) {
  if (!form || !exif || !form.plugin || form.plugin.settings.autoReadExif === false) return;
  const applied = [];
  if (exif.date && form.dateEl && shouldExifReplace(form, form.dateEl.value, form._autoDate, "Date", true)) {
    form.dateEl.value = exif.date;
    form._autoDate = exif.date;
    form._autoFilledDate = true;
    applied.push("日期");
  }
  if (exif.time && form.timeEl && shouldExifReplace(form, form.timeEl.value, form._autoTime, "Time", false)) {
    form.timeEl.value = exif.time;
    form._autoTime = exif.time;
    form._autoFilledTime = true;
    applied.push("时间");
  }
  if (exif.lat != null && exif.lon != null && form.locationEl) {
    const coords = formatCoords(exif.lat, exif.lon);
    if (shouldExifReplace(form, form.locationEl.value, form._autoLocation, "Location", false)) {
      form.lat = exif.lat;
      form.lon = exif.lon;
      form.locationEl.value = coords;
      form._autoLocation = coords;
      form._autoFilledLocation = true;
      applied.push("位置");
      if (form.plugin.settings.autoGeocode !== false && typeof form.plugin.reverseGeocode === "function") {
        form.plugin
          .reverseGeocode(exif.lat, exif.lon)
          .then((name) => {
            if (name && form.locationEl && form.locationEl.value === coords) {
              form.locationEl.value = name;
              form._autoLocation = name;
            }
          })
          .catch(() => {});
      }
    }
  }
  if (applied.length) new Notice(`已从图片读取：${applied.join("、")}`);
}

class ImageAttachments {
  constructor(plugin, opts) {
    const options = opts || {};
    this.plugin = plugin;
    this.images = Array.isArray(options.initial) ? options.initial.slice() : [];
    this.onExif = typeof options.onExif === "function" ? options.onExif : null;
    this.onChange = typeof options.onChange === "function" ? options.onChange : null;
    this.containerEl = null;
    this.thumbsEl = null;
    this.statusEl = null;
    this.fileInput = null;
    this._importing = false;
  }

  render(container) {
    this.containerEl = container;
    const head = container.createDiv({ cls: "ledger-images-head" });
    head.createSpan({ cls: "ledger-images-label", text: "图片" });
    const addButton = head.createEl("button", {
      cls: "ledger-attach-btn",
      text: "添加图片",
      attr: { type: "button" },
    });
    this.fileInput = container.createEl("input", {
      cls: "ledger-file-input is-hidden",
      attr: { type: "file", accept: "image/*", multiple: "" },
    });
    addButton.addEventListener("click", (event) => {
      if (event && event.preventDefault) event.preventDefault();
      if (this.fileInput) this.fileInput.click();
    });
    this.fileInput.addEventListener("change", () => {
      const files = this.fileInput.files ? Array.from(this.fileInput.files) : [];
      this.fileInput.value = "";
      if (files.length) void this.handleFiles(files);
    });
    this.statusEl = container.createDiv({ cls: "ledger-images-status" });
    this.thumbsEl = container.createDiv({ cls: "ledger-thumbs" });
    this.renderThumbs();
    return container;
  }

  setImages(paths) {
    this.images = Array.isArray(paths) ? paths.slice() : [];
    this.renderThumbs();
  }

  getImages() {
    return this.images.slice();
  }

  clear() {
    this.images = [];
    if (this.statusEl) this.statusEl.setText("");
    this.renderThumbs();
    if (this.onChange) this.onChange([]);
  }

  setStatus(text) {
    if (this.statusEl) this.statusEl.setText(text || "");
  }

  async handleFiles(files) {
    if (this._importing) return;
    this._importing = true;
    const list = Array.from(files || []);
    if (list.length) this.setStatus(`正在导入 ${list.length} 张图片…`);
    try {
      for (const file of list) {
        if (!file) continue;
        const result = await this.plugin.importImageFile(file);
        if (!result) continue;
        this.images.push(result.path);
        this.renderThumbs();
        if (this.onChange) this.onChange(this.getImages());
        if (result.exif && this.onExif) this.onExif(result.exif, result.path);
      }
      if (list.length) {
        this.setStatus("已导入图片");
        window.setTimeout(() => this.setStatus(""), 2500);
      }
    } catch (error) {
      console.error("[ledger-book] 导入图片失败", error);
      this.setStatus(`导入失败：${errMsg(error)}`);
      new Notice(`导入图片失败：${errMsg(error)}`);
    } finally {
      this._importing = false;
    }
  }

  renderThumbs() {
    if (!this.thumbsEl) return;
    this.thumbsEl.empty();
    if (!this.images.length) {
      this.thumbsEl.createSpan({ cls: "ledger-thumbs-empty", text: "可添加小票/商品图，自动读取拍摄时间与位置" });
      return;
    }
    for (const imagePath of this.images) {
      const wrap = this.thumbsEl.createDiv({ cls: "ledger-thumb" });
      const url = typeof this.plugin.getImageUrl === "function" ? this.plugin.getImageUrl(imagePath) : "";
      if (url) {
        const img = wrap.createEl("img", { attr: { src: url, alt: "图片", loading: "lazy" } });
        img.addEventListener("click", (event) => {
          if (event) {
            if (event.preventDefault) event.preventDefault();
            if (event.stopPropagation) event.stopPropagation();
          }
          new ImagePreviewModal(this.plugin.app, imagePath, url).open();
        });
        img.addEventListener("error", () => {
          wrap.addClass("is-missing");
          wrap.setAttr("title", `无法预览：${imagePath}`);
        });
      } else {
        wrap.addClass("is-missing");
        wrap.createSpan({ cls: "ledger-thumb-missing", text: "图" });
        wrap.setAttr("title", imagePath);
      }
      const remove = wrap.createEl("button", {
        cls: "ledger-thumb-remove",
        text: "×",
        attr: { type: "button", "aria-label": "移除图片", title: "移除图片" },
      });
      remove.addEventListener("click", (event) => {
        if (event) {
          if (event.preventDefault) event.preventDefault();
          if (event.stopPropagation) event.stopPropagation();
        }
        this.images = this.images.filter((path) => path !== imagePath);
        this.renderThumbs();
        if (this.onChange) this.onChange(this.getImages());
      });
    }
  }
}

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

  async addMany(inputs) {
    this.assertWritable();
    const list = Array.isArray(inputs) ? inputs : [];
    const existing = new Set(this.transactions.map((item) => item.id));
    const added = [];
    const duplicates = [];
    const invalid = [];
    for (const input of list) {
      const tx = normalizeTransaction(input);
      if (!tx) {
        invalid.push(input);
        continue;
      }
      if (existing.has(tx.id)) {
        duplicates.push(input);
        continue;
      }
      existing.add(tx.id);
      added.push(tx);
    }
    if (!added.length) return { added, duplicates, invalid };
    this.transactions.push(...added);
    try {
      await this.save();
    } catch (error) {
      const ids = new Set(added.map((item) => item.id));
      this.transactions = this.transactions.filter((item) => !ids.has(item.id));
      throw error;
    }
    this.plugin.scheduleRefresh();
    return { added, duplicates, invalid };
  }

  async updateMerchantCategory(type, merchant, category) {
    this.assertWritable();
    const key = normalizeMerchantName(merchant);
    const label = String(category == null ? "" : category).trim();
    if (!key || !label) return 0;
    const changed = [];
    for (const tx of this.transactions) {
      if (tx.type !== type) continue;
      if (normalizeMerchantName(transactionMerchant(tx)) !== key) continue;
      if (tx.category === label) continue;
      changed.push({ tx, previous: tx.category });
      tx.category = label;
    }
    if (!changed.length) return 0;
    try {
      await this.save();
    } catch (error) {
      for (const item of changed) item.tx.category = item.previous;
      throw error;
    }
    this.plugin.scheduleRefresh();
    return changed.length;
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

class TodoStore {
  constructor(plugin) {
    this.plugin = plugin;
    this.items = [];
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
    return normalizePath(`${this.folder}/to-buy.json`);
  }

  async load() {
    const adapter = this.app.vault.adapter;
    try {
      if (await adapter.exists(this.filePath)) {
        const raw = await adapter.read(this.filePath);
        this.items = parseToBuy(raw);
      } else {
        this.items = [];
      }
      this.error = null;
    } catch (error) {
      this.error = error;
      console.error("[ledger-book] 读取待买清单失败", error);
    }
    return this.items;
  }

  assertWritable() {
    if (this.error) throw new Error("待买文件读取失败，请先修复或检查数据文件");
  }

  async save() {
    const run = async () => {
      await this.plugin.store.ensureFolder(this.folder);
      const payload = JSON.stringify(
        {
          version: DATA_VERSION,
          updatedAt: new Date().toISOString(),
          items: this.items,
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
    const item = normalizeToBuyItem({ ...input, id: generateId(), createdAt: Date.now(), done: false, doneAt: null });
    if (!item) throw new Error("无效的待买数据");
    this.items.push(item);
    try {
      await this.save();
    } catch (error) {
      this.items = this.items.filter((entry) => entry.id !== item.id);
      throw error;
    }
    this.plugin.scheduleRefresh();
    return item;
  }

  async update(id, patch) {
    this.assertWritable();
    const index = this.items.findIndex((entry) => entry.id === id);
    if (index < 0) throw new Error("未找到这条待买");
    const previous = this.items[index];
    const merged = normalizeToBuyItem({ ...previous, ...patch, id, createdAt: previous.createdAt });
    if (!merged) throw new Error("无效的待买数据");
    this.items[index] = merged;
    try {
      await this.save();
    } catch (error) {
      this.items[index] = previous;
      throw error;
    }
    this.plugin.scheduleRefresh();
    return merged;
  }

  async setDone(id, done) {
    const flag = Boolean(done);
    return this.update(id, { done: flag, doneAt: flag ? Date.now() : null });
  }

  async remove(id) {
    this.assertWritable();
    const index = this.items.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    const previous = this.items[index];
    this.items.splice(index, 1);
    try {
      await this.save();
    } catch (error) {
      this.items.splice(index, 0, previous);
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
    this.timeEl = null;
    this.locationEl = null;
    this.noteEl = null;
    this.attachments = null;
    this.lat = null;
    this.lon = null;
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

    const timeField = grid.createEl("label", { cls: "ledger-field" });
    timeField.createSpan({ cls: "ledger-field-label", text: "时间" });
    this.timeEl = timeField.createEl("input", { cls: "ledger-time", attr: { type: "time", "aria-label": "时间" } });

    const noteField = grid.createEl("label", { cls: "ledger-field ledger-field-wide" });
    noteField.createSpan({ cls: "ledger-field-label", text: "备注" });
    this.noteEl = noteField.createEl("input", {
      cls: "ledger-note",
      attr: { type: "text", placeholder: "可选", autocomplete: "off", "aria-label": "备注" },
    });

    const locationField = grid.createEl("label", { cls: "ledger-field ledger-field-wide" });
    locationField.createSpan({ cls: "ledger-field-label", text: "地点" });
    this.locationEl = locationField.createEl("input", {
      cls: "ledger-location",
      attr: { type: "text", placeholder: "地点 / 地址（可选，导入图片可自动读取）", autocomplete: "off", "aria-label": "地点" },
    });

    const imagesField = grid.createDiv({ cls: "ledger-field ledger-field-wide ledger-images-field" });
    this.attachments = new ImageAttachments(this.plugin, {
      initial: this.initial && Array.isArray(this.initial.images) ? this.initial.images : [],
      onExif: (exif) => applyExifToForm(this, exif),
    });
    this.attachments.render(imagesField);

    if (this.initial) {
      const merchant = transactionMerchant(this.initial);
      if (merchant) {
        const ruleRow = form.createDiv({ cls: "ledger-merchant-rule-row" });
        ruleRow.createSpan({ cls: "ledger-merchant-rule-label", text: `商户：${merchant}` });
        const ruleButton = ruleRow.createEl("button", {
          cls: "ledger-merchant-rule-button",
          text: "记住这个商户",
          attr: { type: "button", title: "以后这家的记录自动用这个分类，并同步已有记录" },
        });
        ruleButton.addEventListener("click", () => this.openMerchantRule());
      }
    }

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
      this.timeEl.value = normalizeTime(this.initial.time);
      this.noteEl.value = this.initial.note || "";
      this.locationEl.value = this.initial.location || itemLocation(this.initial) || "";
      const coords = normalizeLatLon(this.initial.lat, this.initial.lon);
      this.lat = coords.lat;
      this.lon = coords.lon;
    } else {
      this.dateEl.value = this.opts.date || todayStr();
      this.timeEl.value = this.opts.time || nowTimeStr();
      this.locationEl.value = "";
    }
    initAutoFillState(this);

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

  openMerchantRule() {
    const merchant = transactionMerchant(this.initial);
    if (!merchant) {
      new Notice("这条记录还没有商户名");
      return;
    }
    new MerchantRuleModal(this.plugin.app, this.plugin, {
      type: this.type,
      merchant,
      defaultCategory: this.categoryEl ? this.categoryEl.value : "",
      onApplied: (category) => {
        if (!this.categoryEl) return;
        this.populateCategoryOptions(category, true);
        this.categoryEl.value = category;
      },
    }).open();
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
      this.categoryEl.createEl("option", { value: name, text: name });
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
      time: normalizeTime(this.timeEl ? this.timeEl.value : ""),
      location: this.locationEl ? this.locationEl.value.trim() : "",
      lat: this.lat,
      lon: this.lon,
      images: this.attachments ? this.attachments.getImages() : [],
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
    if (this.locationEl) this.locationEl.value = "";
    this.lat = null;
    this.lon = null;
    if (this.attachments) this.attachments.clear();
    this._autoDate = this.dateEl ? this.dateEl.value : "";
    this._autoTime = this.timeEl ? this.timeEl.value : "";
    this._autoLocation = "";
    this._autoFilledDate = false;
    this._autoFilledTime = false;
    this._autoFilledLocation = false;
    if (this.amountEl) this.amountEl.focus();
  }

  getDate() {
    return this.dateEl ? this.dateEl.value : "";
  }

  setDate(value) {
    if (this.dateEl) this.dateEl.value = value || todayStr();
    this._autoDate = this.dateEl ? this.dateEl.value : "";
  }
}

class ToBuyForm {
  constructor(plugin, opts) {
    const options = opts || {};
    this.plugin = plugin;
    this.opts = options;
    this.initial = options.initial || null;
    this.submitLabel = options.submitLabel || "加入待买";
    this.onSubmit = typeof options.onSubmit === "function" ? options.onSubmit : null;
    this.onDelete = typeof options.onDelete === "function" ? options.onDelete : null;
    this.formEl = null;
    this.textEl = null;
    this.priceEl = null;
    this.noteEl = null;
    this.dateEl = null;
    this.timeEl = null;
    this.locationEl = null;
    this.attachments = null;
    this.submitEl = null;
    this.lat = null;
    this.lon = null;
    this._submitting = false;
  }

  get settings() {
    return this.plugin.settings;
  }

  render(container) {
    const form = container.createEl("form", { cls: "ledger-form ledger-todo-form" });
    this.formEl = form;

    const top = form.createDiv({ cls: "ledger-todo-top" });
    this.textEl = top.createEl("input", {
      cls: "ledger-todo-text-input",
      attr: { type: "text", placeholder: "要买什么？", autocomplete: "off", "aria-label": "要买的东西" },
    });
    this.priceEl = top.createEl("input", {
      cls: "ledger-todo-price-input",
      attr: { type: "text", inputmode: "decimal", placeholder: "预算", autocomplete: "off", "aria-label": "预算" },
    });

    const noteField = form.createEl("label", { cls: "ledger-field ledger-field-wide" });
    noteField.createSpan({ cls: "ledger-field-label", text: "备注" });
    this.noteEl = noteField.createEl("input", {
      cls: "ledger-note",
      attr: { type: "text", placeholder: "可选，如品牌 / 规格 / 在哪买", autocomplete: "off", "aria-label": "备注" },
    });

    const grid = form.createDiv({ cls: "ledger-grid" });
    const dateField = grid.createEl("label", { cls: "ledger-field" });
    dateField.createSpan({ cls: "ledger-field-label", text: "日期" });
    this.dateEl = dateField.createEl("input", { cls: "ledger-date", attr: { type: "date", "aria-label": "日期" } });
    const timeField = grid.createEl("label", { cls: "ledger-field" });
    timeField.createSpan({ cls: "ledger-field-label", text: "时间" });
    this.timeEl = timeField.createEl("input", { cls: "ledger-time", attr: { type: "time", "aria-label": "时间" } });
    const locationField = grid.createEl("label", { cls: "ledger-field ledger-field-wide" });
    locationField.createSpan({ cls: "ledger-field-label", text: "地点" });
    this.locationEl = locationField.createEl("input", {
      cls: "ledger-location",
      attr: { type: "text", placeholder: "在哪买 / 地点（可选，导入图片可自动读取）", autocomplete: "off", "aria-label": "地点" },
    });
    const imagesField = grid.createDiv({ cls: "ledger-field ledger-field-wide ledger-images-field" });
    this.attachments = new ImageAttachments(this.plugin, {
      initial: this.initial && Array.isArray(this.initial.images) ? this.initial.images : [],
      onExif: (exif) => applyExifToForm(this, exif),
    });
    this.attachments.render(imagesField);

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
      this.textEl.value = this.initial.text || "";
      this.priceEl.value = Number(this.initial.price) > 0 ? formatAmountInput(this.initial.price) : "";
      this.noteEl.value = this.initial.note || "";
      this.dateEl.value = this.initial.date || todayStr();
      this.timeEl.value = normalizeTime(this.initial.time);
      this.locationEl.value = this.initial.location || itemLocation(this.initial) || "";
      const coords = normalizeLatLon(this.initial.lat, this.initial.lon);
      this.lat = coords.lat;
      this.lon = coords.lon;
    } else {
      this.dateEl.value = this.opts.date || todayStr();
      this.timeEl.value = this.opts.time || nowTimeStr();
      this.locationEl.value = "";
    }
    initAutoFillState(this);
    return form;
  }

  getValues() {
    const text = this.textEl.value.trim();
    if (!text) return { error: "请填写要买的东西" };
    const price = parseAmount(this.priceEl.value);
    return {
      text,
      price: Number.isFinite(price) && price > 0 ? price : 0,
      note: this.noteEl.value.trim(),
      date: normalizeDate(this.dateEl.value),
      time: normalizeTime(this.timeEl.value),
      location: this.locationEl.value.trim(),
      lat: this.lat,
      lon: this.lon,
      images: this.attachments ? this.attachments.getImages() : [],
    };
  }

  async handleSubmit() {
    if (this._submitting) return;
    const values = this.getValues();
    if (values.error) {
      new Notice(values.error);
      if (this.textEl) this.textEl.focus();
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
    if (this.textEl) this.textEl.value = "";
    if (this.priceEl) this.priceEl.value = "";
    if (this.noteEl) this.noteEl.value = "";
    if (this.locationEl) this.locationEl.value = "";
    this.lat = null;
    this.lon = null;
    if (this.attachments) this.attachments.clear();
    if (this.dateEl) this.dateEl.value = todayStr();
    if (this.timeEl) this.timeEl.value = nowTimeStr();
    initAutoFillState(this);
    if (this.textEl) this.textEl.focus();
  }
}

/* ------------------------------------------------------------------ */
/* 弹窗                                                                */
/* ------------------------------------------------------------------ */

class ImagePreviewModal extends Modal {
  constructor(app, path, url) {
    super(app);
    this.imagePath = path;
    this.imageUrl = url || "";
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.addClass("ledger-image-modal");
    contentEl.createEl("h2", { text: "图片预览" });
    const wrap = contentEl.createDiv({ cls: "ledger-image-preview" });
    if (this.imageUrl) wrap.createEl("img", { attr: { src: this.imageUrl, alt: "图片" } });
    else wrap.createEl("div", { cls: "ledger-empty", text: "无法预览这张图片" });
    contentEl.createEl("p", { cls: "ledger-image-path", text: this.imagePath });
  }

  onClose() {
    this.contentEl.empty();
  }
}

class MerchantRuleModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
    this.type = this.opts.type === "income" ? "income" : "expense";
    this.merchant = String(this.opts.merchant == null ? "" : this.opts.merchant).trim();
    this.defaultCategory = String(this.opts.defaultCategory == null ? "" : this.opts.defaultCategory).trim();
    this.onApplied = typeof this.opts.onApplied === "function" ? this.opts.onApplied : null;
    this.inputEl = null;
    this.updateEl = null;
    this.submitEl = null;
    this.saving = false;
  }

  countRecords() {
    const key = normalizeMerchantName(this.merchant);
    if (!key) return 0;
    return this.plugin.store.transactions.filter((tx) => (
      tx.type === this.type && normalizeMerchantName(transactionMerchant(tx)) === key
    )).length;
  }

  onOpen() {
    const { contentEl } = this;
    const typeLabel = this.type === "income" ? "收入" : "支出";
    const count = this.countRecords();
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.addClass("ledger-merchant-rule-modal");
    contentEl.createEl("h2", { text: "记住这个商户" });
    contentEl.createEl("p", {
      cls: "ledger-merchant-help",
      text: `以后「${this.merchant}」的${typeLabel}记录会自动归到这个分类；需要的话也可以把已有的 ${count} 笔一起改过来。`,
    });
    const field = contentEl.createDiv({ cls: "ledger-field ledger-field-wide ledger-merchant-field" });
    field.createSpan({ cls: "ledger-field-label", text: "分类" });
    const listId = `ledger-merchant-categories-${Date.now()}`;
    const list = categoriesFor(this.plugin.settings, this.type);
    const dataList = contentEl.createEl("datalist", { attr: { id: listId } });
    for (const name of list) dataList.createEl("option", { value: name });
    this.inputEl = field.createEl("input", {
      cls: "ledger-merchant-category",
      attr: { type: "text", placeholder: "例如：食堂", list: listId, autocomplete: "off", "aria-label": "商户分类" },
    });
    this.inputEl.value = this.defaultCategory || list[0] || "其他";
    contentEl.createEl("p", {
      cls: "ledger-merchant-hint",
      text: "如果分类里还没有“食堂”，可以直接输入，保存时会自动加到分类列表。",
    });
    const check = contentEl.createEl("label", { cls: "ledger-merchant-check" });
    this.updateEl = check.createEl("input", { attr: { type: "checkbox" } });
    this.updateEl.checked = count > 0;
    this.updateEl.disabled = count === 0;
    check.createSpan({ text: `同时更新这个商户已有的 ${count} 笔${typeLabel}记录` });
    const actions = contentEl.createDiv({ cls: "ledger-import-actions" });
    const cancel = actions.createEl("button", {
      cls: "ledger-import-cancel",
      text: "取消",
      attr: { type: "button" },
    });
    cancel.addEventListener("click", () => this.close());
    this.submitEl = actions.createEl("button", {
      cls: "ledger-import-confirm mod-cta",
      text: "记住",
      attr: { type: "button" },
    });
    this.submitEl.addEventListener("click", () => void this.saveRule());
  }

  async saveRule() {
    if (this.saving) return;
    const category = String(this.inputEl && this.inputEl.value || "").trim().slice(0, 30);
    if (!category) {
      new Notice("请填写分类");
      if (this.inputEl) this.inputEl.focus();
      return;
    }
    this.saving = true;
    if (this.submitEl) this.submitEl.disabled = true;
    try {
      const settings = this.plugin.settings;
      const listKey = this.type === "income" ? "incomeCategories" : "expenseCategories";
      if (!Array.isArray(settings[listKey]) || !settings[listKey].length) {
        settings[listKey] = categoriesFor(settings, this.type);
      }
      if (!settings[listKey].includes(category)) settings[listKey].push(category);
      settings.merchantRules = normalizeMerchantRules(settings.merchantRules);
      settings.merchantRules[this.type][normalizeMerchantName(this.merchant)] = category;
      await this.plugin.saveSettings();
      let changed = 0;
      if (this.updateEl && this.updateEl.checked && !this.updateEl.disabled) {
        changed = await this.plugin.store.updateMerchantCategory(this.type, this.merchant, category);
      }
      new Notice(changed > 0
        ? `已记住：${this.merchant} → ${category}；同时更新了 ${changed} 笔已有记录`
        : `已记住：${this.merchant} → ${category}`);
      if (this.onApplied) this.onApplied(category, changed);
      this.close();
    } catch (error) {
      console.error("[ledger-book] 保存商户分类失败", error);
      new Notice(`保存失败：${errMsg(error)}`);
      if (this.submitEl) this.submitEl.disabled = false;
    } finally {
      this.saving = false;
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}


class QuickAddModal extends Modal {
  constructor(app, plugin, type, defaultDate, onSaved) {
    super(app);
    this.plugin = plugin;
    this.presetType = type === "income" ? "income" : "expense";
    this.defaultDate = defaultDate || "";
    this.onSaved = typeof onSaved === "function" ? onSaved : null;
    this.form = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: this.presetType === "income" ? "记一笔收入" : "记一笔支出" });
    this.form = new EntryForm(this.plugin, {
      type: this.presetType,
      date: this.defaultDate,
      onSubmit: async (values) => {
        await this.plugin.store.add(values);
        new Notice(`已记${values.type === "income" ? "收入" : "支出"} ${formatMoney(values.amount, this.plugin.settings.currency)}`);
        this.close();
        if (this.onSaved) this.onSaved(values);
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

class TodoQuickAddModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.form = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: "添加待买" });
    this.form = new ToBuyForm(this.plugin, {
      onSubmit: async (values) => {
        await this.plugin.todoStore.add(values);
        new Notice(`已加入待买：${values.text}`);
        this.close();
      },
    });
    this.form.render(contentEl);
    const textEl = this.form.textEl;
    if (textEl) {
      window.setTimeout(() => {
        try {
          textEl.focus();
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

class TodoEditModal extends Modal {
  constructor(app, plugin, item) {
    super(app);
    this.plugin = plugin;
    this.item = item;
    this.form = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.createEl("h2", { text: "编辑待买" });
    this.form = new ToBuyForm(this.plugin, {
      initial: this.item,
      submitLabel: "保存修改",
      onSubmit: async (values) => {
        await this.plugin.todoStore.update(this.item.id, values);
        new Notice("已保存修改");
        this.close();
      },
      onDelete: () => {
        this.close();
        new ConfirmModal(
          this.app,
          "删除这条待买？",
          `${this.item.text}${this.item.price > 0 ? `（预算 ${formatMoney(this.item.price, this.plugin.settings.currency)}）` : ""}，删除后不可恢复。`,
          async () => {
            await this.plugin.todoStore.remove(this.item.id);
            new Notice("已删除");
          }
        ).open();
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

class BillImportModal extends Modal {
  constructor(app, plugin, onImported) {
    super(app);
    this.plugin = plugin;
    this.onImported = typeof onImported === "function" ? onImported : null;
    this.fileInput = null;
    this.includeRefundsEl = null;
    this.summaryEl = null;
    this.previewEl = null;
    this.importBtn = null;
    this.parsed = null;
    this.newRows = [];
    this.loading = false;
    this.importing = false;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledger-modal");
    contentEl.addClass("ledger-import-modal");
    contentEl.createEl("h2", { text: "导入微信 / 支付宝账单" });
    contentEl.createEl("p", {
      cls: "ledger-import-help",
      text: "选择账单 CSV / XLSX；未加密的 ZIP 也可以直接导入。加密压缩包请先用密码解压，再选择里面的文件。",
    });
    const fileRow = contentEl.createDiv({ cls: "ledger-import-file" });
    this.fileInput = fileRow.createEl("input", {
      cls: "ledger-import-input",
      attr: { type: "file", accept: ".csv,.xlsx,.xls,.zip,.txt", "aria-label": "选择微信或支付宝账单文件" },
    });
    this.fileInput.addEventListener("change", () => {
      const files = this.fileInput && this.fileInput.files;
      const file = files && files[0];
      if (file) void this.handleFile(file);
    });
    const refundLabel = contentEl.createEl("label", { cls: "ledger-import-option" });
    this.includeRefundsEl = refundLabel.createEl("input", {
      cls: "ledger-import-checkbox",
      attr: { type: "checkbox" },
    });
    this.includeRefundsEl.checked = false;
    refundLabel.createSpan({ text: "把「退款成功」的不计收支记录作为退款收入导入（余额宝/理财等继续跳过）" });
    this.includeRefundsEl.addEventListener("change", () => {
      const files = this.fileInput && this.fileInput.files;
      const file = files && files[0];
      if (file) void this.handleFile(file);
    });
    this.summaryEl = contentEl.createDiv({ cls: "ledger-import-summary" });
    this.summaryEl.setText("请选择文件。");
    this.previewEl = contentEl.createDiv({ cls: "ledger-import-preview" });
    const actions = contentEl.createDiv({ cls: "ledger-import-actions" });
    const cancel = actions.createEl("button", {
      cls: "ledger-import-cancel",
      text: "取消",
      attr: { type: "button" },
    });
    cancel.addEventListener("click", () => this.close());
    this.importBtn = actions.createEl("button", {
      cls: "ledger-import-confirm mod-cta",
      text: "导入",
      attr: { type: "button" },
    });
    this.importBtn.disabled = true;
    this.importBtn.addEventListener("click", () => void this.importRows());
  }

  async handleFile(file) {
    if (this.loading) return;
    this.loading = true;
    this.parsed = null;
    this.newRows = [];
    if (this.importBtn) this.importBtn.disabled = true;
    if (this.previewEl) this.previewEl.empty();
    if (this.summaryEl) {
      this.summaryEl.empty();
      this.summaryEl.createDiv({ cls: "ledger-import-summary-main", text: `正在读取 ${file.name}…` });
    }
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseBillBuffer(buffer, file.name, this.plugin.settings, {
        includeRefunds: Boolean(this.includeRefundsEl && this.includeRefundsEl.checked),
      });
      this.parsed = parsed;
      const existing = new Set(this.plugin.store.transactions.map((item) => item.id));
      this.newRows = parsed.transactions.filter((item) => !existing.has(item.id));
      this.renderParsed(parsed);
      if (this.importBtn) this.importBtn.disabled = this.newRows.length === 0;
    } catch (error) {
      console.error("[ledger-book] 账单读取失败", error);
      if (this.summaryEl) {
        this.summaryEl.empty();
        this.summaryEl.createDiv({ cls: "ledger-import-summary-main", text: `读取失败：${errMsg(error)}` });
      }
    } finally {
      this.loading = false;
      if (this.importBtn && this.newRows.length === 0) this.importBtn.disabled = true;
    }
  }

  renderParsed(parsed) {
    if (!this.summaryEl) return;
    const source = billSourceLabel(parsed.source);
    const formatText = parsed.format || "账单";
    const duplicateCount = parsed.transactions.length - this.newRows.length;
    const refundCount = parsed.stats.refund || 0;
    const includeRefunds = Boolean(this.includeRefundsEl && this.includeRefundsEl.checked);
    const skipped = [];
    if (parsed.stats.neutral) skipped.push(`${parsed.stats.neutral} 笔不计收支${refundCount && !includeRefunds ? `（其中 ${refundCount} 笔为退款）` : ""}`);
    if (parsed.stats.closed) skipped.push(`${parsed.stats.closed} 笔关闭或失败`);
    if (parsed.stats.invalid) skipped.push(`${parsed.stats.invalid} 笔无效`);
    this.summaryEl.empty();
    const main = this.summaryEl.createDiv({ cls: "ledger-import-summary-main" });
    main.createEl("b", { text: source });
    main.createSpan({ text: ` · ${formatText}；可导入 ` });
    main.createEl("b", { text: String(this.newRows.length) });
    main.createSpan({ text: " 笔" });
    if (duplicateCount > 0) {
      const extra = this.summaryEl.createDiv({ cls: "ledger-import-summary-sub", text: `${duplicateCount} 笔已经在账本里，会自动跳过` });
      extra.setAttr("aria-live", "polite");
    }
    if (skipped.length) {
      this.summaryEl.createDiv({ cls: "ledger-import-summary-sub", text: `另外跳过：${skipped.join("、")}` });
    }
    if (parsed.stats.duplicate) {
      this.summaryEl.createDiv({ cls: "ledger-import-summary-sub", text: `文件内重复 ${parsed.stats.duplicate} 笔` });
    }
    if (refundCount) {
      this.summaryEl.createDiv({
        cls: "ledger-import-summary-sub",
        text: includeRefunds ? `其中 ${refundCount} 笔退款将作为「退款」收入导入` : `其中 ${refundCount} 笔是退款，可勾选上方选项导入`,
      });
    }
    this.summaryEl.createDiv({
      cls: "ledger-import-hint",
      text: this.newRows.length
        ? "导入后点击任意一笔记录，可以修改分类 / 账户，并补充图片。"
        : "这些记录都已经在账本里了。",
    });
    if (!this.previewEl) return;
    this.previewEl.empty();
    if (!this.newRows.length) return;
    const shown = this.newRows.slice(0, 12);
    this.previewEl.createDiv({
      cls: "ledger-import-preview-head",
      text: this.newRows.length > shown.length ? `导入预览（前 ${shown.length} 笔，共 ${this.newRows.length} 笔）` : `导入预览（${shown.length} 笔）`,
    });
    for (const tx of shown) {
      const row = this.previewEl.createDiv({ cls: "ledger-import-row" });
      const main = row.createDiv({ cls: "ledger-import-row-main" });
      main.createSpan({ cls: "ledger-import-row-date", text: `${tx.date}${tx.time ? ` ${tx.time}` : ""}` });
      main.createSpan({ cls: "ledger-import-row-title", text: tx.note || tx.category });
      main.createSpan({
        cls: "ledger-import-row-amount" + (tx.type === "income" ? " is-income" : ""),
        text: `${tx.type === "income" ? "+" : "-"}${formatMoney(tx.amount, this.plugin.settings.currency)}`,
      });
      row.createDiv({ cls: "ledger-import-row-sub", text: `${tx.category} · ${tx.account}` });
    }
  }

  async importRows() {
    if (this.importing || !this.parsed || !this.newRows.length) return;
    this.importing = true;
    if (this.importBtn) this.importBtn.disabled = true;
    try {
      const result = await this.plugin.store.addMany(this.newRows);
      const count = result.added.length;
      const skipped = result.duplicates.length;
      if (count > 0) {
        new Notice(`已导入 ${count} 笔账单${skipped ? `，跳过 ${skipped} 笔已存在` : ""}。点击记录可以补充图片。`);
      } else {
        new Notice(skipped ? `没有新增记录（${skipped} 笔已存在）` : "没有可导入的账单");
      }
      if (this.onImported) this.onImported(result.added);
      this.close();
    } catch (error) {
      console.error("[ledger-book] 账单导入失败", error);
      new Notice(`导入失败：${errMsg(error)}`);
      if (this.importBtn) this.importBtn.disabled = false;
    } finally {
      this.importing = false;
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}


class LedgerView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.month = currentMonth();
    this.breakdownType = "expense";
    this.search = "";
    this.page = "ledger";
    this.pageButtons = {};
    this.pages = {};
    this.railBadge = null;
    this.todoForm = null;
    this.todoActiveEl = null;
    this.todoDoneEl = null;
    this.todoDoneWrap = null;
    this.todoDoneDetails = null;
    this.todoDoneSummaryEl = null;
    this.todoCountEl = null;
    this.currentList = [];
    this.currentStats = null;
    this.monthInput = null;
    this.incomeValue = null;
    this.expenseValue = null;
    this.balanceValue = null;
    this.budgetEl = null;
    this.budgetTitleEl = null;
    this.budgetTextEl = null;
    this.budgetFillEl = null;
    this.breakdownEl = null;
    this.breakdownTabs = {};
    this.listEl = null;
    this.countEl = null;
    this.searchEl = null;
    this.errorEl = null;
    this.dayEl = null;
    this.dateLabelEl = null;
    this.clockEl = null;
    this.compassEl = null;
    this.reportTitleEl = null;
    this.rootEl = null;
    this.mainEl = null;
    this.pagesWrap = null;
    this._clockTimer = null;
    this._pageAnim = null;
    this._pageToken = 0;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return "潮线记账";
  }

  getIcon() {
    return "compass";
  }

  async onOpen() {
    this.contentEl.addClass("ledger-view");
    this.contentEl.addClass("tl-root");
    this.rootEl = this.contentEl;
    this.build();
    this.updateClock();
    this.refresh();
    if (this.mainEl) this.mainEl.scrollTop = 0;
    const tick = () => this.updateClock();
    if (typeof window !== "undefined" && typeof window.setInterval === "function") {
      const timer = window.setInterval(tick, 30000);
      if (typeof this.registerInterval === "function") {
        this.registerInterval(timer);
      } else {
        this._clockTimer = timer;
      }
    }
    this.contentEl.addClass("is-arriving");
    window.setTimeout(() => {
      if (this.contentEl) this.contentEl.removeClass("is-arriving");
    }, 1400);
  }

  async onClose() {
    if (this._clockTimer) {
      window.clearInterval(this._clockTimer);
      this._clockTimer = null;
    }
    if (this._pageAnim) {
      for (const animation of this._pageAnim) {
        try {
          animation.cancel();
        } catch (error) {
          /* ignore */
        }
      }
      this._pageAnim = null;
    }
    this.contentEl.empty();
  }

  motionMode() {
    const mode = normalizeMotion(this.plugin.settings.motion);
    if (mode === "off") return "off";
    try {
      if (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return "off";
      }
    } catch (error) {
      /* ignore */
    }
    return mode;
  }

  iconEl(parent, name, cls) {
    const span = parent.createSpan({ cls: cls || "tl-icon" });
    span.innerHTML = TL_ICONS[name] || "";
    return span;
  }

  updateClock() {
    const now = new Date();
    if (this.dayEl) this.dayEl.setText(String(now.getDate()));
    if (this.dateLabelEl) this.dateLabelEl.setText(dateLine(now));
    if (this.clockEl) this.clockEl.setText(nowTimeStr(now));
  }

  makeTotal(parent, label, kind) {
    const block = parent.createDiv({ cls: `tl-total tl-total-${kind}` });
    block.createSpan({ cls: "tl-total-label", text: label });
    return block.createEl("b", { cls: `tl-total-value tl-value-${kind}` });
  }

  build() {
    const root = this.contentEl;
    root.empty();
    this.rootEl = root;
    root.dataset.page = "ledger";
    root.dataset.motion = normalizeMotion(this.plugin.settings.motion);
    this.page = "ledger";
    this.pageButtons = {};
    this.pages = {};
    this.breakdownTabs = {};

    const rail = root.createEl("nav", { cls: "tl-rail", attr: { "aria-label": "潮线记账" } });
    const modules = rail.createDiv({ cls: "tl-modules" });
    for (const page of TL_PAGE_ORDER) {
      const button = modules.createEl("button", {
        cls: "tl-module",
        attr: { type: "button", "aria-label": TL_PAGE_LABELS[page], title: TL_PAGE_LABELS[page] },
      });
      this.iconEl(button, page);
      button.createSpan({ cls: "tl-module-label", text: TL_PAGE_LABELS[page] });
      if (page === "todo") this.railBadge = button.createSpan({ cls: "tl-badge is-hidden" });
      button.addEventListener("click", () => this.setPage(page));
      this.pageButtons[page] = button;
    }
    const settingsButton = rail.createEl("button", {
      cls: "tl-module tl-module-settings",
      attr: { type: "button", "aria-label": "设置", title: "设置" },
    });
    this.iconEl(settingsButton, "settings");
    settingsButton.createSpan({ cls: "tl-module-label", text: "设置" });
    settingsButton.addEventListener("click", () => this.plugin.openSettings());

    const main = (this.mainEl = root.createDiv({ cls: "tl-main" }));

    const head = main.createEl("header", { cls: "tl-head" });
    const dateBlock = head.createDiv({ cls: "tl-date" });
    this.dayEl = dateBlock.createSpan({ cls: "tl-date-day" });
    const dateCopy = dateBlock.createDiv({ cls: "tl-date-copy" });
    this.dateLabelEl = dateCopy.createSpan({ cls: "tl-date-label" });
    this.clockEl = dateCopy.createEl("time", { cls: "tl-clock" });

    const headActions = head.createDiv({ cls: "tl-head-actions" });
    const quill = headActions.createEl("button", {
      cls: "tl-quill",
      attr: { type: "button", "aria-label": "记一笔", title: "记一笔" },
    });
    this.iconEl(quill, "quill", "tl-icon tl-quill-icon");
    quill.createSpan({ cls: "tl-quill-label", text: "记一笔" });
    quill.addEventListener("click", () => this.openQuickAdd());

    this.compassEl = headActions.createEl("button", {
      cls: "tl-compass",
      attr: { type: "button", "aria-label": "罗盘", title: "下一站" },
    });
    this.compassEl.innerHTML = TL_COMPASS_SVG;
    this.compassEl.addEventListener("click", () => {
      const index = TL_PAGE_ORDER.indexOf(this.page);
      this.setPage(TL_PAGE_ORDER[(index + 1) % TL_PAGE_ORDER.length]);
    });

    const hero = main.createDiv({ cls: "tl-hero" });
    hero.innerHTML = TL_SCENE_SVG;

    this.errorEl = main.createDiv({ cls: "ledger-error-banner tl-error-banner is-hidden" });

    const monthBar = main.createDiv({ cls: "ledger-monthbar tl-monthbar" });
    const previous = monthBar.createEl("button", {
      cls: "tl-month-nav",
      text: "‹",
      attr: { type: "button", "aria-label": "上个月" },
    });
    previous.addEventListener("click", () => this.setMonth(shiftMonth(this.month, -1)));
    this.monthInput = monthBar.createEl("input", {
      cls: "ledger-month-input tl-month-input",
      attr: { type: "month", "aria-label": "月份" },
    });
    this.monthInput.addEventListener("change", () => {
      if (/^\d{4}-\d{2}$/.test(this.monthInput.value)) this.setMonth(this.monthInput.value);
      else this.monthInput.value = this.month;
    });
    const next = monthBar.createEl("button", {
      cls: "tl-month-nav",
      text: "›",
      attr: { type: "button", "aria-label": "下个月" },
    });
    next.addEventListener("click", () => this.setMonth(shiftMonth(this.month, 1)));
    const todayButton = monthBar.createEl("button", {
      cls: "tl-month-today",
      text: "本月",
      attr: { type: "button" },
    });
    todayButton.addEventListener("click", () => this.setMonth(currentMonth()));

    const totals = main.createDiv({ cls: "ledger-summary tl-totals" });
    this.incomeValue = this.makeTotal(totals, "收入", "income");
    this.expenseValue = this.makeTotal(totals, "支出", "expense");
    this.balanceValue = this.makeTotal(totals, "结余", "balance");

    const pagesWrap = (this.pagesWrap = main.createDiv({ cls: "tl-pages" }));

    /* 记账 */
    const ledgerPage = pagesWrap.createEl("section", {
      cls: "tl-page tl-page-ledger",
      attr: { "data-page": "ledger" },
    });
    this.pages.ledger = ledgerPage;
    const ledgerHead = ledgerPage.createDiv({ cls: "tl-page-head" });
    ledgerHead.createSpan({ cls: "tl-page-title", text: "本月航迹" });
    const ledgerActions = ledgerHead.createDiv({ cls: "tl-page-actions" });
    this.countEl = ledgerActions.createSpan({ cls: "tl-count" });
    const importPageButton = ledgerActions.createEl("button", {
      cls: "tl-import-page",
      text: "导入账单",
      attr: { type: "button", title: "导入微信支付 / 支付宝账单" },
    });
    importPageButton.addEventListener("click", () => this.openBillImport());
    const searchWrap = ledgerPage.createDiv({ cls: "ledger-search-wrap tl-search-wrap" });
    this.searchEl = searchWrap.createEl("input", {
      cls: "ledger-search tl-search",
      attr: { type: "search", placeholder: "搜索备注 / 分类 / 地点…", "aria-label": "搜索记录" },
    });
    this.searchEl.addEventListener("input", () => {
      this.search = this.searchEl.value.trim().toLowerCase();
      this.renderList();
    });
    this.listEl = ledgerPage.createDiv({ cls: "ledger-list tl-list" });

    /* 待买 */
    const todoPage = pagesWrap.createEl("section", {
      cls: "tl-page tl-page-todo",
      attr: { "data-page": "todo" },
    });
    this.pages.todo = todoPage;
    todoPage.hidden = true;
    const todoHead = todoPage.createDiv({ cls: "tl-page-head" });
    todoHead.createSpan({ cls: "tl-page-title", text: "待买清单" });
    this.todoCountEl = todoHead.createSpan({ cls: "tl-count" });
    const todoFormBlock = todoPage.createDiv({ cls: "tl-form-block" });
    this.todoForm = new ToBuyForm(this.plugin, {
      onSubmit: async (values) => this.handleTodoAdd(values),
    });
    this.todoForm.render(todoFormBlock);
    const todoSection = todoPage.createDiv({ cls: "tl-section ledger-todo-section" });
    this.todoActiveEl = todoSection.createDiv({ cls: "ledger-todo-list tl-todo-list" });
    this.todoDoneWrap = todoPage.createDiv({ cls: "ledger-todo-done-wrap tl-todo-done-wrap is-hidden" });
    this.todoDoneDetails = this.todoDoneWrap.createEl("details", { cls: "ledger-todo-done tl-todo-done" });
    this.todoDoneSummaryEl = this.todoDoneDetails.createEl("summary", {
      cls: "ledger-todo-done-summary tl-todo-done-summary",
    });
    this.todoDoneEl = this.todoDoneDetails.createDiv({
      cls: "ledger-todo-list ledger-todo-done-list tl-todo-list",
    });

    /* 月报 */
    const reportPage = pagesWrap.createEl("section", {
      cls: "tl-page tl-page-report",
      attr: { "data-page": "report" },
    });
    this.pages.report = reportPage;
    reportPage.hidden = true;
    const reportHead = reportPage.createDiv({ cls: "tl-page-head" });
    this.reportTitleEl = reportHead.createSpan({ cls: "tl-page-title" });
    reportHead.createSpan({ cls: "tl-count", text: "预算与分类" });
    const breakdownSection = reportPage.createDiv({ cls: "tl-section" });
    const breakdownHead = breakdownSection.createDiv({ cls: "tl-section-head" });
    breakdownHead.createSpan({ cls: "tl-section-title", text: "分类统计" });
    const tabs = breakdownHead.createDiv({ cls: "ledger-mini-tabs tl-mini-tabs" });
    for (const type of ["expense", "income"]) {
      const tab = tabs.createEl("button", {
        cls: "ledger-mini-tab tl-mini-tab",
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
    this.breakdownEl = breakdownSection.createDiv({ cls: "ledger-breakdown tl-breakdown" });

    this.budgetEl = reportPage.createDiv({ cls: "ledger-budget tl-budget" });
    const budgetHead = this.budgetEl.createDiv({ cls: "ledger-budget-head tl-budget-head" });
    this.budgetTitleEl = budgetHead.createSpan({ cls: "ledger-budget-title tl-budget-title" });
    this.budgetTextEl = budgetHead.createSpan({ cls: "ledger-budget-text tl-budget-text" });
    const budgetTrack = this.budgetEl.createDiv({ cls: "ledger-bar-track tl-bar-track" });
    this.budgetFillEl = budgetTrack.createDiv({ cls: "ledger-bar-fill tl-bar-fill" });

    const footer = reportPage.createDiv({ cls: "ledger-footer tl-actions" });
    const reportButton = footer.createEl("button", {
      cls: "tl-action",
      text: "生成月报",
      attr: { type: "button" },
    });
    reportButton.addEventListener("click", () => this.exportReport());
    const csvButton = footer.createEl("button", {
      cls: "tl-action",
      text: "导出 CSV",
      attr: { type: "button" },
    });
    csvButton.addEventListener("click", () => this.exportCsv());
    const dataButton = footer.createEl("button", {
      cls: "tl-action",
      text: "数据文件",
      attr: { type: "button" },
    });
    dataButton.addEventListener("click", () => this.plugin.openDataFile());

    this.updateNav();
    this.updateCompass();
  }

  openBillImport() {
    new BillImportModal(this.app, this.plugin, (added) => {
      if (added && added.length) {
        const latest = added.reduce((max, tx) => (tx.date > max ? tx.date : max), "");
        if (latest) this.month = monthOf(latest);
        this.refresh();
      }
    }).open();
  }

  openQuickAdd() {
    const browserMonth = this.page === "ledger" || this.page === "report";
    const defaultDate = browserMonth && this.month !== currentMonth() ? `${this.month}-01` : todayStr();
    new QuickAddModal(this.app, this.plugin, "expense", defaultDate, (values) => {
      this.month = monthOf(values.date);
      this.refresh();
    }).open();
  }

  setPage(page, options) {
    const next = TL_PAGE_ORDER.includes(page) ? page : "ledger";
    if (!this.pages || !this.pages[next]) return;
    const opts = options || {};
    if (next === this.page && !opts.instant) return;
    const previous = this.page;
    this.page = next;
    if (this.rootEl) this.rootEl.dataset.page = next;
    if (this.mainEl) this.mainEl.scrollTop = 0;
    this.updateNav();
    this.updateCompass();
    const oldPage = this.pages[previous];
    const newPage = this.pages[next];
    const motion = this.motionMode();
    const instant =
      opts.instant ||
      !oldPage ||
      !newPage ||
      oldPage === newPage ||
      motion === "off" ||
      typeof oldPage.animate !== "function" ||
      typeof newPage.animate !== "function";
    if (instant) {
      for (const key of TL_PAGE_ORDER) this.pages[key].hidden = key !== next;
      this.refresh();
      return;
    }
    if (this._pageAnim) {
      for (const animation of this._pageAnim) {
        try {
          animation.cancel();
        } catch (error) {
          /* ignore */
        }
      }
      this._pageAnim = null;
    }
    const direction = TL_PAGE_ORDER.indexOf(next) > TL_PAGE_ORDER.indexOf(previous) ? 1 : -1;
    for (const key of TL_PAGE_ORDER) {
      this.pages[key].hidden = !(key === next || key === previous);
    }
    const duration = motion === "brief" ? 260 : 420;
    const animations = [];
    animations.push(
      oldPage.animate(
        [
          { opacity: 1, transform: "translateX(0)" },
          { opacity: 0, transform: `translateX(${-24 * direction}px)` },
        ],
        { duration, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" }
      )
    );
    animations.push(
      newPage.animate(
        [
          { opacity: 0, transform: `translateX(${24 * direction}px)` },
          { opacity: 1, transform: "translateX(0)" },
        ],
        { duration: duration + 60, delay: 50, easing: "cubic-bezier(.22,.61,.36,1)", fill: "both" }
      )
    );
    if (motion === "full" && this.pagesWrap && typeof this.pagesWrap.animate === "function") {
      animations.push(
        this.pagesWrap.animate(
          [{ transform: "translateY(6px)" }, { transform: "translateY(0)" }],
          { duration: duration + 120, easing: "cubic-bezier(.2,.7,.2,1)", fill: "both" }
        )
      );
    }
    this._pageAnim = animations;
    const token = (this._pageToken += 1);
    Promise.all(animations.map((animation) => animation.finished.catch(() => {}))).then(() => {
      if (this._pageToken !== token) return;
      for (const key of TL_PAGE_ORDER) this.pages[key].hidden = key !== next;
      for (const animation of animations) {
        try {
          animation.cancel();
        } catch (error) {
          /* ignore */
        }
      }
      this._pageAnim = null;
    });
    this.refresh();
  }

  setMode(mode, skipRefresh) {
    this.setPage(mode === "todo" ? "todo" : "ledger", { instant: Boolean(skipRefresh) });
  }

  updateNav() {
    for (const [page, button] of Object.entries(this.pageButtons || {})) {
      button.toggleClass("is-active", page === this.page);
      button.setAttr("aria-current", page === this.page ? "page" : "false");
    }
  }

  updateCompass() {
    if (!this.compassEl) return;
    if (this.compassEl.style && typeof this.compassEl.style.setProperty === "function") {
      this.compassEl.style.setProperty("--needle-angle", `${TL_PAGE_ANGLE[this.page] || 0}deg`);
    }
    this.compassEl.setAttr("aria-label", `罗盘：${TL_PAGE_LABELS[this.page] || ""}`);
  }

  refresh() {
    if (!this.monthInput) return;
    if (this.rootEl) this.rootEl.dataset.motion = normalizeMotion(this.plugin.settings.motion);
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
    if (this.reportTitleEl) this.reportTitleEl.setText(`${monthLabel(this.month)} 月报`);
    this.renderBudget(stats);
    this.updateBreakdownTabs();
    this.renderBreakdown();
    this.renderList();
    this.refreshTodo();
    this.renderError();
    this.plugin.updateStatusBar();
  }

  renderError() {
    if (!this.errorEl) return;
    const messages = [];
    if (this.plugin.store && this.plugin.store.error) messages.push(`账本：${errMsg(this.plugin.store.error)}`);
    if (this.plugin.todoStore && this.plugin.todoStore.error) messages.push(`待买：${errMsg(this.plugin.todoStore.error)}`);
    this.errorEl.toggleClass("is-hidden", !messages.length);
    if (messages.length) this.errorEl.setText(`数据文件读取失败，暂时无法写入：${messages.join("；")}`);
  }

  renderBudget(stats) {
    if (!this.budgetEl) return;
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
        ? `已超支 ${formatMoney(Math.abs(remain), currency)} · 已用 ${((used / budget) * 100).toFixed(0)}%`
        : `剩余 ${formatMoney(remain, currency)} · 已用 ${((used / budget) * 100).toFixed(0)}%`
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
      const row = this.breakdownEl.createDiv({ cls: `ledger-bar-row tl-bar-row is-${this.breakdownType}` });
      const head = row.createDiv({ cls: "ledger-bar-head tl-bar-head" });
      head.createSpan({ cls: "ledger-bar-name tl-bar-name", text: entry.name });
      head.createSpan({
        cls: "ledger-bar-value tl-bar-value",
        text: `${formatMoney(entry.amount, currency)} · ${Number(entry.percent || 0).toFixed(1)}%`,
      });
      const track = row.createDiv({ cls: "ledger-bar-track tl-bar-track" });
      const fill = track.createDiv({ cls: "ledger-bar-fill tl-bar-fill" });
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
        [
          tx.category,
          tx.note,
          tx.account,
          tx.location,
          itemLocation(tx),
          tx.time,
          Number(tx.amount).toFixed(2),
          tx.type === "income" ? "收入" : "支出",
        ].some((value) => String(value == null ? "" : value).toLowerCase().includes(query))
      );
    }
    if (this.countEl) {
      this.countEl.setText(this.search ? `匹配 ${list.length} 笔` : `共 ${list.length} 笔`);
    }
    if (!list.length) {
      const empty = this.listEl.createDiv({ cls: "ledger-empty tl-empty" });
      const art = empty.createDiv({ cls: "tl-empty-art" });
      art.innerHTML = TL_EMPTY_SVG;
      empty.createDiv({
        cls: "tl-empty-text",
        text: this.search ? "没有匹配的记录" : "这个月还没有记账，点右上角「记一笔」开始吧",
      });
      return;
    }
    for (const day of groupByDate(list)) {
      const group = this.listEl.createDiv({ cls: "ledger-day tl-day" });
      const head = group.createDiv({ cls: "ledger-day-head tl-day-head" });
      head.createSpan({ cls: "ledger-day-date tl-day-date", text: `${dayLabel(day.date)} ${weekdayLabel(day.date)}` });
      const parts = [];
      if (day.expense > 0) parts.push(`支出 ${formatMoney(day.expense, currency)}`);
      if (day.income > 0) parts.push(`收入 ${formatMoney(day.income, currency)}`);
      head.createSpan({ cls: "ledger-day-total tl-day-total", text: parts.join(" · ") });
      for (const tx of day.items) {
        const item = group.createDiv({ cls: "ledger-item tl-item" });
        const row = item.createDiv({
          cls: "ledger-row tl-row",
          attr: { tabindex: "0", role: "button", "aria-label": `编辑 ${tx.category} ${formatMoney(tx.amount, currency)}` },
        });
        row.createSpan({ cls: "tl-row-time", text: tx.time || "--:--" });
        const main = row.createDiv({ cls: "ledger-row-main tl-row-main" });
        const title = main.createDiv({ cls: "ledger-row-title tl-row-title" });
        title.createSpan({ cls: "ledger-row-cat tl-row-cat", text: tx.category });
        if (tx.note) title.createSpan({ cls: "ledger-row-note tl-row-note", text: tx.note });
        const metaParts = [tx.account];
        const location = itemLocation(tx);
        if (location) metaParts.push(location);
        main.createDiv({ cls: "ledger-row-sub tl-row-sub", text: metaParts.join(" · ") });
        row.createDiv({
          cls: `ledger-row-amount tl-row-amount ${tx.type}`,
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
        if (Array.isArray(tx.images) && tx.images.length) this.renderItemThumbs(item, tx.images);
      }
    }
  }

  renderItemThumbs(container, images) {
    const wrap = container.createDiv({ cls: "ledger-thumbs ledger-row-thumbs tl-thumbs" });
    for (const imagePath of images) {
      const thumb = wrap.createDiv({ cls: "ledger-thumb ledger-thumb-sm tl-thumb" });
      const url = this.plugin.getImageUrl(imagePath);
      if (url) {
        const img = thumb.createEl("img", { attr: { src: url, alt: "图片", loading: "lazy" } });
        img.addEventListener("click", (event) => {
          if (event) {
            if (event.preventDefault) event.preventDefault();
            if (event.stopPropagation) event.stopPropagation();
          }
          new ImagePreviewModal(this.app, imagePath, url).open();
        });
        img.addEventListener("error", () => {
          thumb.addClass("is-missing");
          thumb.setAttr("title", `无法预览：${imagePath}`);
        });
      } else {
        thumb.addClass("is-missing");
        thumb.createSpan({ cls: "ledger-thumb-missing", text: "图" });
      }
    }
  }

  refreshTodo() {
    if (!this.todoActiveEl || !this.plugin.todoStore) return;
    const items = this.plugin.todoStore.items || [];
    const active = sortToBuyItems(items.filter((item) => !item.done));
    const done = items
      .filter((item) => item.done)
      .sort((a, b) => (Number(b.doneAt) || 0) - (Number(a.doneAt) || 0) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    if (this.railBadge) {
      this.railBadge.setText(String(active.length));
      this.railBadge.toggleClass("is-hidden", active.length === 0);
    }
    if (this.todoCountEl) this.todoCountEl.setText(`未买 ${active.length} 件${done.length ? ` · 已完成 ${done.length} 件` : ""}`);
    this.todoActiveEl.empty();
    if (!active.length) {
      this.todoActiveEl.createDiv({
        cls: "ledger-empty",
        text: items.length ? "没有待买的东西了，全部勾完啦" : "还没有待买，先在上面加一条吧",
      });
    } else {
      for (const item of active) this.renderTodoItem(item, this.todoActiveEl);
    }
    this.todoDoneEl.empty();
    this.todoDoneWrap.toggleClass("is-hidden", done.length === 0);
    if (this.todoDoneSummaryEl) this.todoDoneSummaryEl.setText(`已完成 ${done.length} 件`);
    for (const item of done) this.renderTodoItem(item, this.todoDoneEl);
  }

  renderTodoItem(item, container) {
    const currency = this.plugin.settings.currency || "¥";
    const row = container.createDiv({ cls: `ledger-todo-item tl-todo-item${item.done ? " is-done" : ""}` });
    const checkWrap = row.createEl("label", { cls: "ledger-check tl-check" });
    const checkbox = checkWrap.createEl("input", {
      cls: "ledger-todo-check",
      attr: { type: "checkbox", "aria-label": item.done ? "标记为未买" : "标记为已买" },
    });
    checkbox.checked = Boolean(item.done);
    checkWrap.createDiv({ cls: "ledger-check-mark tl-check-mark" });
    checkbox.addEventListener("change", async () => {
      const checked = checkbox.checked;
      try {
        await this.plugin.todoStore.setDone(item.id, checked);
        this.refresh();
      } catch (error) {
        console.error("[ledger-book]", error);
        new Notice(`更新待买失败：${errMsg(error)}`);
        checkbox.checked = !checked;
      }
    });
    const main = row.createDiv({ cls: "ledger-todo-main tl-todo-main" });
    const title = main.createDiv({ cls: "ledger-todo-title tl-todo-title" });
    title.createSpan({ cls: "ledger-todo-text tl-todo-text", text: item.text });
    if (Number(item.price) > 0) title.createSpan({ cls: "ledger-todo-price tl-todo-price", text: formatMoney(item.price, currency) });
    const metaParts = [];
    if (item.date) metaParts.push(`${dayLabel(item.date)}${item.time ? ` ${item.time}` : ""}`);
    const location = itemLocation(item);
    if (location) metaParts.push(location);
    if (metaParts.length) main.createDiv({ cls: "ledger-todo-meta tl-todo-meta", text: metaParts.join(" · ") });
    if (item.note) main.createDiv({ cls: "ledger-todo-note tl-todo-note", text: item.note });
    if (Array.isArray(item.images) && item.images.length) this.renderItemThumbs(main, item.images);
    const editButton = row.createEl("button", {
      cls: "ledger-todo-edit tl-todo-edit",
      text: "⋯",
      attr: { type: "button", "aria-label": "编辑待买", title: "编辑" },
    });
    editButton.addEventListener("click", (event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      new TodoEditModal(this.app, this.plugin, item).open();
    });
    main.addEventListener("click", () => new TodoEditModal(this.app, this.plugin, item).open());
  }

  async handleTodoAdd(values) {
    await this.plugin.todoStore.add(values);
    this.todoForm.resetEntry();
    this.refresh();
    new Notice(`已加入待买：${values.text}`);
  }

  setMonth(month) {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    this.month = month;
    this.refresh();
  }

  async handleAdd(values) {
    await this.plugin.store.add(values);
    this.month = monthOf(values.date);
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

    containerEl.createEl("h2", { text: "潮线记账设置" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: `当前账本：${this.plugin.store.filePath}（${this.plugin.store.transactions.length} 笔）；待买：${this.plugin.todoStore.filePath}（${this.plugin.todoStore.items.length} 条）；图片：${normalizePath(`${this.plugin.settings.folder}/附件`)}。数据保存在库内，随库同步。`,
    });

    new Setting(containerEl)
      .setName("数据文件夹")
      .setDesc("账本、待买与月报的保存位置，默认“记账”。修改后会把 transactions.json 和 to-buy.json 迁移到新文件夹（按记录 id 合并）；已导入的图片路径保持不变。")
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
      .setName("过场动效")
      .setDesc("完整：纸面滑动 + 罗盘转动 + 海面动态与描线；简洁：保留纸面滑动与罗盘；关闭：直接切换。")
      .addDropdown((dropdown) => {
        dropdown.addOption("full", "完整");
        dropdown.addOption("brief", "简洁");
        dropdown.addOption("off", "关闭");
        dropdown.setValue(normalizeMotion(this.plugin.settings.motion));
        dropdown.onChange(async (value) => {
          this.plugin.settings.motion = normalizeMotion(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("图片读取 EXIF")
      .setDesc("导入图片时自动读取拍摄时间与 GPS 位置，并填入时间 / 地点。")
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.autoReadExif !== false);
        toggle.onChange(async (value) => {
          this.plugin.settings.autoReadExif = Boolean(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("坐标转地名")
      .setDesc("读取到 GPS 后，把坐标发送到 BigDataCloud / OpenStreetMap 获取地名。关闭则只保存坐标。")
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.autoGeocode !== false);
        toggle.onChange(async (value) => {
          this.plugin.settings.autoGeocode = Boolean(value);
          await this.plugin.saveSettings();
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

    containerEl.createEl("h3", { text: "商户分类记忆" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "在一条交易的编辑弹窗里点“记住这个商户”后会出现在这里；以后导入这个商户会自动使用对应分类。移除规则不会改回已有记录。",
    });
    const ruleGroups = this.plugin.settings.merchantRules || { expense: {}, income: {} };
    const ruleEntries = [];
    for (const type of ["expense", "income"]) {
      for (const [merchant, category] of Object.entries(ruleGroups[type] || {})) {
        ruleEntries.push({ type, merchant, category });
      }
    }
    if (!ruleEntries.length) {
      containerEl.createEl("p", { cls: "setting-item-description", text: "还没有商户分类记忆。" });
    }
    for (const entry of ruleEntries) {
      new Setting(containerEl)
        .setName(entry.merchant)
        .setDesc(entry.type === "income" ? `收入 → ${entry.category}` : `支出 → ${entry.category}`)
        .addButton((button) => {
          button.setButtonText("移除").onClick(async () => {
            const rules = normalizeMerchantRules(this.plugin.settings.merchantRules);
            delete rules[entry.type][entry.merchant];
            this.plugin.settings.merchantRules = rules;
            await this.plugin.saveSettings();
            this.display();
          });
        });
    }

    new Setting(containerEl)
      .setName("状态栏")
      .setDesc("在状态栏显示本月支出与未买数量。")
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
    this.todoStore = new TodoStore(this);
    this.blockRefreshers = new Set();
    this._refreshTimer = null;
    this.statusBarEl = null;
    await this.store.load();
    await this.todoStore.load();

    this.registerView(VIEW_TYPE, (leaf) => new LedgerView(leaf, this));

    this.addRibbonIcon("waves", "打开潮线记账", () => this.activateView());

    this.addCommand({
      id: "open-ledger",
      name: "打开潮线记账",
      callback: () => this.activateView("ledger"),
    });
    this.addCommand({
      id: "import-bill",
      name: "导入微信 / 支付宝账单",
      callback: () => new BillImportModal(this.app, this).open(),
    });
    this.addCommand({
      id: "open-todo",
      name: "打开待买清单",
      callback: () => this.activateView("todo"),
    });
    this.addCommand({
      id: "quick-add-todo",
      name: "快速添加待买",
      callback: () => new TodoQuickAddModal(this.app, this).open(),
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
        if (!file) return;
        if (file.path === this.store.filePath) {
          this.store.load().then(() => this.scheduleRefresh());
        } else if (file.path === this.todoStore.filePath) {
          this.todoStore.load().then(() => this.scheduleRefresh());
        }
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (!file) return;
        if (file.path === this.store.filePath) {
          this.store.transactions = [];
          this.store.error = null;
          this.scheduleRefresh();
        } else if (file.path === this.todoStore.filePath) {
          this.todoStore.items = [];
          this.todoStore.error = null;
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
    merged.motion = normalizeMotion(merged.motion);
    merged.autoReadExif = merged.autoReadExif !== false;
    merged.autoGeocode = merged.autoGeocode !== false;
    merged.expenseCategories = normalizeCategories(merged.expenseCategories, DEFAULT_SETTINGS.expenseCategories);
    merged.incomeCategories = normalizeCategories(merged.incomeCategories, DEFAULT_SETTINGS.incomeCategories);
    merged.accounts = normalizeCategories(merged.accounts, DEFAULT_SETTINGS.accounts);
    merged.merchantRules = normalizeMerchantRules(merged.merchantRules);
    this.settings = merged;
  }

  async saveSettings() {
    this.settings.folder = normalizeFolder(this.settings.folder);
    this.settings.currency = normalizeCurrency(this.settings.currency);
    this.settings.monthlyBudget = Math.max(0, Number(this.settings.monthlyBudget) || 0);
    this.settings.showStatusBar = this.settings.showStatusBar !== false;
    this.settings.motion = normalizeMotion(this.settings.motion);
    this.settings.autoReadExif = this.settings.autoReadExif !== false;
    this.settings.autoGeocode = this.settings.autoGeocode !== false;
    this.settings.expenseCategories = normalizeCategories(this.settings.expenseCategories, DEFAULT_SETTINGS.expenseCategories);
    this.settings.incomeCategories = normalizeCategories(this.settings.incomeCategories, DEFAULT_SETTINGS.incomeCategories);
    this.settings.accounts = normalizeCategories(this.settings.accounts, DEFAULT_SETTINGS.accounts);
    this.settings.merchantRules = normalizeMerchantRules(this.settings.merchantRules);
    await this.saveData(this.settings);
    this.scheduleRefresh();
  }

  async activateView(page) {
    if (typeof this.openLedgerPage === "function") return this.openLedgerPage(page);
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    const rootSplit = this.app.workspace.rootSplit;
    const inMainArea = (leaf) => {
      try {
        return !rootSplit || !leaf || typeof leaf.getRoot !== "function" || leaf.getRoot() === rootSplit;
      } catch (error) {
        return true;
      }
    };
    let leaf = leaves.find((item) => inMainArea(item)) || null;
    if (!leaf) {
      leaf = this.app.workspace.getLeaf(true);
      if (!leaf) leaf = this.app.workspace.getLeaf(false);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
      for (const old of leaves) {
        if (old !== leaf && !inMainArea(old)) {
          try {
            old.detach();
          } catch (error) {
            /* ignore */
          }
        }
      }
    }
    try {
      this.app.workspace.setActiveLeaf(leaf, { focus: true });
    } catch (error) {
      /* ignore */
    }
    this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view && typeof view.setPage === "function" && TL_PAGE_ORDER.includes(page)) {
      view.setPage(page);
    }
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
    const activeTodo = this.todoStore ? this.todoStore.items.filter((item) => !item.done).length : 0;
    this.statusBarEl.setText(`本月支出 ${formatMoney(stats.expense, currency)}${activeTodo ? ` · 待买 ${activeTodo}` : ""}`);
    this.statusBarEl.setAttr(
      "aria-label",
      `本月收入 ${formatMoney(stats.income, currency)}，结余 ${formatMoney(stats.balance, currency)}，待买 ${activeTodo} 件`
    );
  }

  async setDataFolder(rawFolder) {
    const next = normalizeFolder(rawFolder);
    const prev = this.settings.folder;
    if (next === prev) return;
    const adapter = this.app.vault.adapter;
    const oldTxPath = normalizePath(`${prev}/transactions.json`);
    const newTxPath = normalizePath(`${next}/transactions.json`);
    const oldTodoPath = normalizePath(`${prev}/to-buy.json`);
    const newTodoPath = normalizePath(`${next}/to-buy.json`);
    try {
      let transactions = this.store.transactions.slice();
      if (await adapter.exists(oldTxPath)) transactions = parseTransactions(await adapter.read(oldTxPath));
      if (oldTxPath !== newTxPath && (await adapter.exists(newTxPath))) {
        transactions = mergeTransactions(parseTransactions(await adapter.read(newTxPath)), transactions);
      }
      let todoItems = this.todoStore.items.slice();
      if (await adapter.exists(oldTodoPath)) todoItems = parseToBuy(await adapter.read(oldTodoPath));
      if (oldTodoPath !== newTodoPath && (await adapter.exists(newTodoPath))) {
        todoItems = mergeToBuy(parseToBuy(await adapter.read(newTodoPath)), todoItems);
      }
      this.store.transactions = transactions;
      this.todoStore.items = todoItems;
      this.settings.folder = next;
      await this.saveSettings();
      await this.store.save();
      await this.todoStore.save();
      for (const [oldPath, newPath] of [
        [oldTxPath, newTxPath],
        [oldTodoPath, newTodoPath],
      ]) {
        if (oldPath !== newPath && (await adapter.exists(oldPath))) {
          try {
            await adapter.remove(oldPath);
          } catch (error) {
            console.warn("[ledger-book] 旧数据文件未能删除", oldPath, error);
          }
        }
      }
      this.scheduleRefresh();
    } catch (error) {
      console.error("[ledger-book] 切换数据文件夹失败", error);
      this.settings.folder = prev;
      try {
        await this.saveData(this.settings);
        await this.store.load();
        await this.todoStore.load();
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

  getImageUrl(imagePath) {
    if (!imagePath) return "";
    try {
      return this.app.vault.adapter.getResourcePath(normalizePath(imagePath));
    } catch (error) {
      console.warn("[ledger-book] 无法获取图片地址", imagePath, error);
      return "";
    }
  }

  async uniqueAttachmentPath(folder, baseName, extension) {
    const adapter = this.app.vault.adapter;
    let index = 0;
    while (index < 10000) {
      const suffix = index === 0 ? "" : `-${index}`;
      const candidate = normalizePath(`${folder}/${baseName}${suffix}${extension}`);
      if (!this.app.vault.getAbstractFileByPath(candidate) && !(await adapter.exists(candidate))) return candidate;
      index += 1;
    }
    throw new Error("无法生成唯一的附件文件名");
  }

  async importImageFile(file) {
    if (!isImageFile(file)) throw new Error("不是图片文件");
    const folder = normalizePath(`${this.settings.folder}/附件`);
    await this.store.ensureFolder(folder);
    const buffer = await readFileBuffer(file);
    const exif = this.settings.autoReadExif !== false ? extractExifFromBuffer(buffer) : null;
    const extension = imageExtensionFor(file);
    const baseName = imageBaseName(file);
    const path = await this.uniqueAttachmentPath(folder, baseName, extension);
    await this.app.vault.createBinary(path, buffer);
    return { path, exif };
  }

  async reverseGeocode(lat, lon) {
    if (this.settings.autoGeocode === false) return "";
    if (typeof fetch !== "function") return "";
    const latitude = Number(lat);
    const longitude = Number(lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return "";
    const run = async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json", "Accept-Language": "zh-CN,zh;q=0.9" },
          signal: controller.signal,
        });
        if (!response.ok) return null;
        return await response.json();
      } catch (error) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };
    const bigData = await run(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=zh`
    );
    const name = formatGeocodeName(bigData);
    if (name) return name;
    const nominatim = await run(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&accept-language=zh-CN&zoom=16`
    );
    if (nominatim && nominatim.display_name) return String(nominatim.display_name);
    return "";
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
  isoWeekNumber,
  dateLine,
  normalizeMotion,
  monthLabel,
  dayLabel,
  weekdayLabel,
  shiftMonth,
  round2,
  parseAmount,
  formatNumber,
  formatMoney,
  formatAmountInput,
  nowTimeStr,
  normalizeTime,
  formatCoords,
  formatGeocodeName,
  itemLocation,
  normalizeDate,
  normalizeFolder,
  normalizeCurrency,
  splitList,
  normalizeCategories,
  normalizeMerchantName,
  normalizeMerchantRules,
  transactionMerchant,
  merchantRuleFor,
  MerchantRuleModal,
  categoriesFor,
  iconForCategory,
  generateId,
  normalizeImages,
  normalizeLatLon,
  normalizeTransaction,
  normalizeToBuyItem,
  parseTransactions,
  parseToBuy,
  parseBillBuffer,
  parseBillTable,
  parseBillCsvRows,
  parseBillDateTime,
  normalizeBillDirection,
  detectBillSource,
  billCategory,
  BillImportModal,
  mergeTransactions,
  mergeToBuy,
  sortTransactions,
  sortToBuyItems,
  monthTransactions,
  summarize,
  groupByDate,
  parseLedgerBlock,
  buildReportMarkdown,
  buildCsv,
  extractExifFromBuffer,
  parseJpegExif,
  parsePngExif,
  parseTiffExif,
  sanitizeFileName,
  isImageFile,
  imageExtensionFor,
  imageBaseName,
  readFileBuffer,
  initAutoFillState,
  applyExifToForm,
  EntryForm,
  ToBuyForm,
  ImageAttachments,
  ImagePreviewModal,
  QuickAddModal,
  ConfirmModal,
  EditTransactionModal,
  TodoQuickAddModal,
  TodoEditModal,
  LedgerStore,
  TodoStore,
  LedgerView,
  LedgerBlockChild,
  LedgerSettingTab,
  LedgerPlugin,
};

module.exports = LedgerPlugin;
