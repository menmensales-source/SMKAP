/**
 * =========================================================================
 * SMK Air Putih Koperasi 2027 — Google Sheets Auto-Finance & Order Sync
 * =========================================================================
 * Setup (2 minutes):
 * 1. Open a new Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs and click Save.
 * 3. Select function `setupSheets` at the top toolbar and click Run (grant permissions).
 *    -> Automatically creates 3 formatted tabs:
 *       - `Orders`          (1 row per order: phone, queue, statuses, totals, items_json)
 *       - `Item_Sales`      (auto-decoded: 1 row per book item, ordered vs packed qty)
 *       - `Finance_Summary` (pure SUMIFS formulas: POS totals + total sold qty for all 53 items!)
 * 4. Click Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL into `.env.local` (or GitHub Secret) as NEXT_PUBLIC_SHEET_WEBHOOK_URL.
 */

// Optional shared secret (must match NEXT_PUBLIC_SHEET_SYNC_SECRET if set)
var SYNC_SECRET = "";

var SHEET_ORDERS = "Orders";
var SHEET_ITEMS = "Item_Sales";
var SHEET_FINANCE = "Finance_Summary";

var CATALOG_SUMMARY_ROWS = [
  ["BT01", "Buku Garis Satu", "单线练习簿 (Single Line)", 1.2],
  ["BT02", "Buku Petak Kecil", "小方格练习簿", 1.2],
  ["BT03", "Buku Panjang Lestari Madani Pahang - MPSM", "长练习簿 (Madani Pahang)", 2.8],
  ["BT04", "Buku Nota Sains", "科学笔记簿", 2.8],
  ["BT05", "Buku Foolscap Logo Sekolah", "校徽大本簿 (Foolscap)", 6.9],
  ["BT06", "Kertas Kajang (Test Pad)", "考试纸 (Test Pad)", 4.5],
  ["ACC01", "Malaysia Name Badge Magnet", "马来西亚磁铁名牌", 3.9],
  ["ACC02", "Calculator 570MS2 (Casio)", "计算器 570MS2 (Casio)", 79.0],
  ["ACC03", "Calculator 570MS2 (Gaintech)", "计算器 570MS2 (Gaintech)", 69.9],
  ["ACC04", "Geometri Set", "几何尺套装", 9.9],
  ["KPBC", "Modul Aktiviti - Bahasa Cina (Peralihan)", "预备班 华文作业", 10.6],
  ["F1BM", "Modul Aktiviti - Bahasa Melayu (T1)", "中一 国文作业", 15.9],
  ["F1BI", "Modul Aktiviti - English (T1)", "中一 英文作业", 12.9],
  ["F1SN", "Modul Aktiviti - Sains (T1)", "中一 科学作业", 15.9],
  ["F1MT", "Modul Aktiviti - Matematik (T1)", "中一 数学作业", 12.9],
  ["F1SJ", "Modul Aktiviti - Sejarah (T1)", "中一 历史作业", 12.9],
  ["F1GEO", "Modul Aktiviti - Geografi (T1)", "中一 地理作业", 11.9],
  ["F1PSV", "Modul Aktiviti - Pendidikan Seni Visual (T1)", "中一 美术作业", 14.9],
  ["F1PJ", "Modul Aktiviti - Pendidikan Jasmani (T1)", "中一 体育作业", 11.9],
  ["F1PM", "Modul Aktiviti - Pendidikan Moral (T1)", "中一 道德教育作业", 11.9],
  ["F1BC", "Modul Aktiviti - Bahasa Cina (T1)", "中一 华文作业", 10.6],
  ["F2BM", "Modul Aktiviti - Bahasa Melayu (T2)", "中二 国文作业", 15.9],
  ["F2BI", "Modul Aktiviti - English (T2)", "中二 英文作业", 11.9],
  ["F2SN", "Modul Aktiviti - Sains (T2)", "中二 科学作业", 15.9],
  ["F2MT", "Modul Aktiviti - Matematik (T2)", "中二 数学作业", 12.9],
  ["F2SJ", "Modul Aktiviti - Sejarah (T2)", "中二 历史作业", 12.9],
  ["F2GEO", "Modul Aktiviti - Geografi (T2)", "中二 地理作业", 10.9],
  ["F2PSV", "Modul Aktiviti - Pendidikan Seni Visual (T2)", "中二 美术作业", 14.9],
  ["F2PJ", "Modul Aktiviti - Pendidikan Jasmani (T2)", "中二 体育作业", 11.9],
  ["F2PM", "Modul Aktiviti - Pendidikan Moral (T2)", "中二 道德教育作业", 10.9],
  ["F2BC", "Modul Aktiviti - Bahasa Cina (T2)", "中二 华文作业", 10.6],
  ["F2RBT", "Modul Aktiviti - Reka Bentuk Teknologi (T2)", "中二 RBT 作业", 11.9],
  ["F3BM", "Modul Aktiviti - Bahasa Melayu (T3)", "中三 国文作业", 15.9],
  ["F3BI", "Modul Aktiviti - English (T3)", "中三 英文作业", 11.9],
  ["F3SN", "Modul Aktiviti - Sains (T3)", "中三 科学作业", 15.9],
  ["F3MT", "Modul Aktiviti - Matematik (T3)", "中三 数学作业", 12.9],
  ["F3SJ", "Modul Aktiviti - Sejarah (T3)", "中三 历史作业", 12.9],
  ["F3GEO", "Modul Aktiviti - Geografi (T3)", "中三 地理作业", 10.9],
  ["F3PSV", "Modul Aktiviti - Pendidikan Seni Visual (T3)", "中三 美术作业", 14.9],
  ["F3PJ", "Modul Aktiviti - Pendidikan Jasmani (T3)", "中三 体育作业", 11.9],
  ["F3PM", "Modul Aktiviti - Pendidikan Moral (T3)", "中三 道德教育作业", 10.9],
  ["F3BC", "Modul Aktiviti - Bahasa Cina (T3)", "中三 华文作业", 10.6],
  ["F3RBT", "Modul Aktiviti - Reka Bentuk Teknologi (T3)", "中三 RBT 作业", 11.9],
  ["F4BM", "Modul Aktiviti - Bahasa Melayu (T4)", "中四 国文作业", 15.9],
  ["F4BI", "Modul Aktiviti - English (T4)", "中四 英文作业", 12.9],
  ["F4MT", "Modul Aktiviti - Matematik (T4)", "中四 数学作业", 14.9],
  ["F4PJ", "Modul Aktiviti - Pendidikan Jasmani (T4)", "中四 体育作业", 11.9],
  ["F4PM", "Modul Aktiviti - Pendidikan Moral (T4)", "中四 道德教育作业", 11.9],
  ["F4SN", "Modul Aktiviti - Sains (T4)", "中四 科学作业", 15.9],
  ["F4SJ", "Modul Aktiviti - Sejarah (T4)", "中四 历史作业", 13.9],
  ["F4PSV", "Modul Aktiviti - P. Seni Visual (T4)", "中四 美术作业", 15.9],
  ["F4BC", "Modul Aktiviti - Bahasa Cina (T4)", "中四 华文作业", 11.3],
  ["F4KIM", "Modul Aktiviti - Kimia (T4)", "中四 化学作业", 16.9],
  ["F4FIZ", "Modul Aktiviti - Fizik (T4)", "中四 物理作业", 13.9],
  ["F4PA", "Modul Aktiviti - Prinsip Perakaunan (T4)", "中四 会计原理作业", 15.5],
  ["F4AM1", "Modul Aktiviti - Matematik Tambahan (1) (T4)", "中四 高数(1)", 13.9],
  ["F4AM2", "Modul Aktiviti - Matematik Tambahan (2) (T4)", "中四 高数(2)", 16.9],
  ["F4PNI", "Modul Aktiviti - Perniagaan (T4)", "中四 商业学作业", 9.9],
  ["F4GEO", "Modul Aktiviti - Geografi (T4)", "中四 地理作业", 7.9],
  ["F5BM", "Modul Aktiviti - Bahasa Melayu (T5)", "中五 国文作业", 15.9],
  ["F5BI", "Modul Aktiviti - English (T5)", "中五 英文作业", 12.9],
  ["F5MT", "Modul Aktiviti - Matematik (T5)", "中五 数学作业", 14.9],
  ["F5PJ", "Modul Aktiviti - Pendidikan Jasmani (T5)", "中五 体育作业", 11.9],
  ["F5PM", "Modul Aktiviti - Pendidikan Moral (T5)", "中五 道德教育作业", 11.9],
  ["F5SN", "Modul Aktiviti - Sains (T5)", "中五 科学作业", 15.9],
  ["F5SJ", "Modul Aktiviti - Sejarah (T5)", "中五 历史作业", 13.9],
  ["F5PSV", "Modul Aktiviti - P. Seni Visual (T5)", "中五 美术作业", 15.9],
  ["F5BC", "Modul Aktiviti - Bahasa Cina (T5)", "中五 华文作业", 11.3],
  ["F5AM1", "Modul Aktiviti - Matematik Tambahan (1) (T5)", "中五 高数(1)", 13.9],
  ["F5AM2", "Modul Aktiviti - Matematik Tambahan (2) (T5)", "中五 高数(2)", 16.9],
  ["F5PA", "Modul Aktiviti - Prinsip Perakaunan (T5)", "中五 会计原理作业", 15.5],
  ["F5PNI", "Modul Aktiviti - Perniagaan (T5)", "中五 商业学作业", 10.9],
  ["F5KIM", "Modul Aktiviti - Kimia (T5)", "中五 化学作业", 16.9],
  ["F5FIZ", "Modul Aktiviti - Fizik (T5)", "中五 物理作业", 11.55],
  ["F5GEO", "Modul Aktiviti - Geografi (T5)", "中五 地理作业", 7.9]
];

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  return sheet;
}

/**
 * Run this ONCE to initialize Orders, Item_Sales, and Finance_Summary with live formulas.
 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Orders sheet
  var sOrders = getOrCreateSheet_(ss, SHEET_ORDERS);
  var orderHeaders = [
    "Order ID",
    "Queue No",
    "Phone",
    "Parent Name",
    "Bags",
    "Customer Status",
    "Packing Status",
    "Ordered RM",
    "Packed RM",
    "Payment",
    "WA Notified",
    "Readable Summary",
    "Updated At",
    "items_json (System)"
  ];
  sOrders.getRange(1, 1, 1, orderHeaders.length).setValues([orderHeaders]).setFontWeight("bold").setBackground("#e2e8f0");
  sOrders.setFrozenRows(1);

  // 2. Item_Sales sheet (auto-decoded 1 row per item)
  var sItems = getOrCreateSheet_(ss, SHEET_ITEMS);
  var itemHeaders = [
    "Order ID",
    "Queue No",
    "Child Name",
    "Form",
    "Item Code",
    "Item Name (BM)",
    "Item Name (ZH)",
    "Unit Price",
    "Ordered Qty",
    "Packed Qty",
    "Packed Subtotal RM",
    "Packing Status",
    "Adjust Reason"
  ];
  sItems.getRange(1, 1, 1, itemHeaders.length).setValues([itemHeaders]).setFontWeight("bold").setBackground("#e2e8f0");
  sItems.setFrozenRows(1);

  // 3. Finance_Summary sheet (zero manual decoding — 100% live SUMIFS formulas!)
  var sFin = getOrCreateSheet_(ss, SHEET_FINANCE);
  sFin.clear();

  sFin.getRange("A1:D1").setValues([["SMK Air Putih Koperasi 2027 — 财务实时总账 (自动排除 Pending 与 Cancelled)", "", "", ""]]).setFontWeight("bold").setFontSize(12);

  var kpiRows = [
    ["指标 / Metric", "数值 (RM / 单)", "说明"],
    ["已收款交货总额 (COMPLETED — 直接对 POS 机)", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED")', "总已收款金额"],
    ["  ├─ 现金 Cash", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CASH")', ""],
    ["  ├─ 转账 DuitNow QR", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "QR")', ""],
    ["  └─ 刷卡 Card", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CARD")', ""],
    ["已包好待取应收 (READY — 在 Pallet 上)", '=SUMIFS(Orders!I:I, Orders!G:G, "READY")', "待家长到校付款"],
    ["实际已打包总值 (ACCEPTED + READY + COMPLETED)", '=SUMIFS(Orders!I:I, Orders!G:G, "ACCEPTED")+SUMIFS(Orders!I:I, Orders!G:G, "READY")+SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED")', "严格只算实际已打包"],
    ["已收款交货单数 (COMPLETED)", '=COUNTIF(Orders!G:G, "COMPLETED")', ""],
    ["待取货单数 (READY)", '=COUNTIF(Orders!G:G, "READY")', ""],
    ["待打包单数 (PENDING)", '=COUNTIF(Orders!G:G, "PENDING")', "不计入上方营收"]
  ];
  sFin.getRange(3, 1, kpiRows.length, 3).setValues(kpiRows);
  sFin.getRange("A3:C3").setFontWeight("bold").setBackground("#0f4c5c").setFontColor("#ffffff");
  sFin.getRange("B4:B9").setNumberFormat("#,##0.00");

  // Per-item packed sales summary table starting at Row 15
  var startRow = 15;
  var tblHeaders = [
    "Item Code",
    "书名 (BM)",
    "书名 (中文)",
    "单价 (RM)",
    "已打包总数 (ACCEPTED+READY+COMPLETED)",
    "已收款总数 (COMPLETED)",
    "已打包实收总金额 (RM)"
  ];
  sFin.getRange(startRow, 1, 1, tblHeaders.length).setValues([tblHeaders]).setFontWeight("bold").setBackground("#0f4c5c").setFontColor("#ffffff");

  var formulaRows = CATALOG_SUMMARY_ROWS.map(function (r, idx) {
    var rowNum = startRow + 1 + idx;
    var codeCell = "A" + rowNum;
    return [
      r[0],
      r[1],
      r[2],
      r[3],
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "ACCEPTED")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "READY")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "ACCEPTED")+SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "READY")+SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + codeCell + ', Item_Sales!L:L, "COMPLETED")'
    ];
  });

  sFin.getRange(startRow + 1, 1, formulaRows.length, 7).setValues(formulaRows);
  sFin.getRange(startRow + 1, 4, formulaRows.length, 1).setNumberFormat("#,##0.00");
  sFin.getRange(startRow + 1, 7, formulaRows.length, 1).setNumberFormat("#,##0.00");
  sFin.autoResizeColumns(1, 7);
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "SMKAP Koperasi Sheet Sync" })
  ).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Receives order upsert payload from GitHub Pages app (Content-Type: text/plain).
 * Idempotent: updates existing order row by Order ID and refreshes its decoded Item_Sales rows.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var data = JSON.parse(raw);

    if (SYNC_SECRET && data.secret !== SYNC_SECRET) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: "UNAUTHORIZED" })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var o = data.order;
    var flatItems = data.flatItems || [];
    if (!o || !o.orderId) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: "MISSING_ORDER" })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sOrders = getOrCreateSheet_(ss, SHEET_ORDERS);
    var sItems = getOrCreateSheet_(ss, SHEET_ITEMS);

    // 1. Upsert row in Orders tab by Order ID (Column A)
    var orderRow = [
      o.orderId,
      o.queueCode,
      "'" + String(o.parentPhone || ""),
      o.parentName || "",
      Number(o.bagCount || 0),
      o.customerStatus || "ACTIVE",
      o.packingStatus || "PENDING",
      Number(o.totalOrdered || 0),
      Number(o.totalPacked || 0),
      o.paymentMethod || "",
      o.whatsappNotified || "NO",
      o.readableSummary || "",
      o.updatedAt || new Date().toISOString(),
      o.itemsJson || "[]"
    ];

    var lastOrderRow = sOrders.getLastRow();
    var foundRowIdx = -1;
    if (lastOrderRow >= 2) {
      var idCol = sOrders.getRange(2, 1, lastOrderRow - 1, 1).getValues();
      for (var i = 0; i < idCol.length; i++) {
        if (String(idCol[i][0]) === String(o.orderId)) {
          foundRowIdx = i + 2;
          break;
        }
      }
    }

    if (foundRowIdx > 0) {
      sOrders.getRange(foundRowIdx, 1, 1, orderRow.length).setValues([orderRow]);
    } else {
      sOrders.appendRow(orderRow);
    }

    // 2. Replace decoded rows for this Order ID in Item_Sales tab
    var lastItemRow = sItems.getLastRow();
    if (lastItemRow >= 2) {
      var itemIds = sItems.getRange(2, 1, lastItemRow - 1, 1).getValues();
      // Delete bottom-up so row indices don't shift
      for (var r = itemIds.length - 1; r >= 0; r--) {
        if (String(itemIds[r][0]) === String(o.orderId)) {
          sItems.deleteRow(r + 2);
        }
      }
    }

    if (flatItems.length > 0) {
      var rowsToAdd = flatItems.map(function (it) {
        return [
          it.orderId,
          it.queueCode,
          it.childName,
          it.formLevel,
          it.skuId,
          it.nameMs,
          it.nameZh,
          Number(it.unitPrice || 0),
          Number(it.orderedQty || 0),
          Number(it.packedQty || 0),
          Number(it.packedSubtotal || 0),
          it.packingStatus,
          it.reasonText || ""
        ];
      });
      var insertAt = Math.max(2, sItems.getLastRow() + 1);
      sItems.getRange(insertAt, 1, rowsToAdd.length, 13).setValues(rowsToAdd);
    }

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, orderId: o.orderId })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
