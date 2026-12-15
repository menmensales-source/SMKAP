/**
 * =========================================================================
 * SMK Air Putih Koperasi 2027 — Google Sheets Auto-Finance & Order Sync
 * =========================================================================
 * 3 Auto-maintained Tabs for Accounting (Zero manual decoding!):
 *   1. `Orders`          — 1 row per order (queue, phone, statuses, totals, payment, Date MYT)
 *   2. `Item_Sales`      — 1 row per book item (ordered vs packed qty, subtotal, reason, Date MYT)
 *   3. `Finance_Summary` — Live SUMIFS formulas with BOTH "Today / Selected Date" AND "All-Time Cumulative"
 *                          (POS Cash/QR/Card totals + exact copies sold per book for all 75 items!)
 *
 * How to update existing Apps Script without changing your /exec URL:
 *   1. Paste this entire file into Code.gs and Save.
 *   2. Run `setupSheets` once (updates headers & Finance_Summary formulas without deleting Orders/Item_Sales).
 *   3. Click Deploy -> Manage deployments -> Edit (pencil icon) -> Version: New version -> Deploy.
 */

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

function getMalaysiaDateStr_(isoOrNow) {
  var d = isoOrNow ? new Date(isoOrNow) : new Date();
  if (isNaN(d.getTime())) d = new Date();
  return Utilities.formatDate(d, "Asia/Kuala_Lumpur", "yyyy-MM-dd");
}

/**
 * Run this ONCE to set up / upgrade Orders, Item_Sales, and Finance_Summary.
 * Safe to re-run: preserves existing rows in Orders & Item_Sales and backfills missing Date MYT.
 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Orders sheet (Column O = Date MYT for daily accounting filter)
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
    "items_json (System)",
    "Date (MYT)"
  ];
  sOrders.getRange(1, 1, 1, orderHeaders.length).setValues([orderHeaders]).setFontWeight("bold").setBackground("#e2e8f0");
  sOrders.setFrozenRows(1);

  // Backfill Date (MYT) on any existing order rows missing Column O
  var lastOrderRow = sOrders.getLastRow();
  if (lastOrderRow >= 2) {
    var orderDates = sOrders.getRange(2, 13, lastOrderRow - 1, 3).getValues(); // M=Updated At, N=json, O=Date
    for (var i = 0; i < orderDates.length; i++) {
      if (!orderDates[i][2]) {
        sOrders.getRange(i + 2, 15).setValue("'" + getMalaysiaDateStr_(orderDates[i][0]));
      }
    }
  }

  // 2. Item_Sales sheet (Column N = Date MYT)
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
    "Adjust Reason",
    "Date (MYT)"
  ];
  sItems.getRange(1, 1, 1, itemHeaders.length).setValues([itemHeaders]).setFontWeight("bold").setBackground("#e2e8f0");
  sItems.setFrozenRows(1);

  var lastItemRow = sItems.getLastRow();
  if (lastItemRow >= 2) {
    var todayStr = getMalaysiaDateStr_(null);
    var itemDates = sItems.getRange(2, 14, lastItemRow - 1, 1).getValues();
    for (var j = 0; j < itemDates.length; j++) {
      if (!itemDates[j][0]) {
        sItems.getRange(j + 2, 14).setValue("'" + todayStr);
      }
    }
  }

  // 3. Finance_Summary sheet (Daily + Cumulative side by side — zero manual decoding!)
  var sFin = getOrCreateSheet_(ss, SHEET_FINANCE);
  sFin.clear();

  sFin.getRange("A1:J1").setValues([["SMK Air Putih Koperasi 2027 — 财务每日 & 累计总账 (自动排除 Pending 与 Cancelled)", "", "", "", "", "", "", "", "", ""]]).setFontWeight("bold").setFontSize(12);

  // Yellow Date Selector Cell B2 (defaults to TODAY in YYYY-MM-DD; edit to check any past day!)
  sFin.getRange("A2:D2").setValues([["📅 查询日期 (改这里查任意一天):", '=TEXT(TODAY(),"yyyy-mm-dd")', "← 默认自动显示今天，可直接手改如 2026-12-21", ""]]);
  sFin.getRange("A2").setFontWeight("bold");
  sFin.getRange("B2").setFontWeight("bold").setBackground("#fef08a").setHorizontalAlignment("center");

  var kpiRows = [
    ["财务指标 / Metric", "今日 / 指定日期 (B2)", "开卖以来累计 (全部)", "说明"],
    ["已收款交货总额 (COMPLETED — 直接对 POS 机)", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED")', "收银机每日核对总账"],
    ["  ├─ 现金 Cash", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CASH", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CASH")', ""],
    ["  ├─ 转账 DuitNow QR", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "QR", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "QR")', ""],
    ["  └─ 刷卡 Card", '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CARD", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!J:J, "CARD")', ""],
    ["已包好待取应收 (READY — 在 Pallet 上)", '=SUMIFS(Orders!I:I, Orders!G:G, "READY", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "READY")', "已包好尚未付款"],
    ["实际已打包总值 (ACCEPTED + READY + COMPLETED)", '=SUMIFS(Orders!I:I, Orders!G:G, "ACCEPTED", Orders!O:O, $B$2)+SUMIFS(Orders!I:I, Orders!G:G, "READY", Orders!O:O, $B$2)+SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED", Orders!O:O, $B$2)', '=SUMIFS(Orders!I:I, Orders!G:G, "ACCEPTED")+SUMIFS(Orders!I:I, Orders!G:G, "READY")+SUMIFS(Orders!I:I, Orders!G:G, "COMPLETED")', "严格只算实际已打包"],
    ["已收款交货单数 (COMPLETED)", '=COUNTIFS(Orders!G:G, "COMPLETED", Orders!O:O, $B$2)', '=COUNTIF(Orders!G:G, "COMPLETED")', ""],
    ["待取货单数 (READY)", '=COUNTIFS(Orders!G:G, "READY", Orders!O:O, $B$2)', '=COUNTIF(Orders!G:G, "READY")', ""],
    ["待打包单数 (PENDING)", '=COUNTIFS(Orders!G:G, "PENDING", Orders!O:O, $B$2)', '=COUNTIF(Orders!G:G, "PENDING")', "不计入上方营收"]
  ];
  sFin.getRange(4, 1, kpiRows.length, 4).setValues(kpiRows);
  sFin.getRange("A4:D4").setFontWeight("bold").setBackground("#0f4c5c").setFontColor("#ffffff");
  sFin.getRange("B5:C10").setNumberFormat("#,##0.00");

  // Per-item Daily & Cumulative Sales Table starting at Row 16
  var startRow = 16;
  var tblHeaders = [
    "Item Code",
    "书名 (BM)",
    "书名 (中文)",
    "单价 (RM)",
    "今日已打包 (本)",
    "今日已收款 (本)",
    "今日实收额 (RM)",
    "累计已打包 (本)",
    "累计已收款 (本)",
    "累计总金额 (RM)"
  ];
  sFin.getRange(startRow, 1, 1, tblHeaders.length).setValues([tblHeaders]).setFontWeight("bold").setBackground("#0f4c5c").setFontColor("#ffffff");

  var formulaRows = CATALOG_SUMMARY_ROWS.map(function (r, idx) {
    var rowNum = startRow + 1 + idx;
    var c = "A" + rowNum;
    return [
      r[0],
      r[1],
      r[2],
      r[3],
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!N:N, $B$2, Item_Sales!L:L, "ACCEPTED")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!N:N, $B$2, Item_Sales!L:L, "READY")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!N:N, $B$2, Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!N:N, $B$2, Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + c + ', Item_Sales!N:N, $B$2, Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "ACCEPTED")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "READY")+SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!J:J, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "COMPLETED")',
      '=SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "ACCEPTED")+SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "READY")+SUMIFS(Item_Sales!K:K, Item_Sales!E:E, ' + c + ', Item_Sales!L:L, "COMPLETED")'
    ];
  });

  sFin.getRange(startRow + 1, 1, formulaRows.length, 10).setValues(formulaRows);
  sFin.getRange(startRow + 1, 4, formulaRows.length, 1).setNumberFormat("#,##0.00");
  sFin.getRange(startRow + 1, 7, formulaRows.length, 1).setNumberFormat("#,##0.00");
  sFin.getRange(startRow + 1, 10, formulaRows.length, 1).setNumberFormat("#,##0.00");
  sFin.getRange(startRow + 1, 5, formulaRows.length, 3).setBackground("#f0fdf4");
  sFin.autoResizeColumns(1, 10);
}

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  if (params.action !== "report") {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, service: "SMKAP Koperasi Sheet Sync (Daily + Report API)" })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  if (SYNC_SECRET && params.secret !== SYNC_SECRET) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: "UNAUTHORIZED" })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sOrders = getOrCreateSheet_(ss, SHEET_ORDERS);
    var sItems = getOrCreateSheet_(ss, SHEET_ITEMS);

    var todayMyt = getMalaysiaDateStr_(null);
    var reqDate = (params.date || "TODAY").trim();
    var filterDate = reqDate === "TODAY" ? todayMyt : reqDate; // "ALL" or "yyyy-mm-dd"

    var summary = {
      date: filterDate,
      todayMyt: todayMyt,
      completedTotal: 0,
      cashTotal: 0,
      qrTotal: 0,
      cardTotal: 0,
      readyTotal: 0,
      acceptedTotal: 0,
      packedTotal: 0,
      completedCount: 0,
      readyCount: 0,
      acceptedCount: 0,
      pendingCount: 0,
      cancelledCount: 0,
      totalBooksPacked: 0,
      totalBooksCompleted: 0
    };

    var dateSet = {};
    dateSet[todayMyt] = true;
    var orderRowsOut = [];

    var lastO = sOrders.getLastRow();
    if (lastO >= 2) {
      var oCols = Math.max(15, sOrders.getLastColumn());
      var oVals = sOrders.getRange(2, 1, lastO - 1, oCols).getValues();
      for (var i = 0; i < oVals.length; i++) {
        var r = oVals[i];
        var orderId = String(r[0] || "");
        if (!orderId) continue;
        var rowDate = String(r[14] || "").replace(/^'/, "").trim();
        if (!rowDate) rowDate = getMalaysiaDateStr_(r[12]);
        dateSet[rowDate] = true;

        if (filterDate !== "ALL" && rowDate !== filterDate) continue;

        var status = String(r[6] || "PENDING").toUpperCase();
        var packedRm = Number(r[8] || 0);
        var orderedRm = Number(r[7] || 0);
        var pay = String(r[9] || "").toUpperCase();

        if (status === "PENDING") {
          summary.pendingCount++;
        } else if (status === "CANCELLED") {
          summary.cancelledCount++;
        } else {
          summary.packedTotal += packedRm;
          if (status === "ACCEPTED") {
            summary.acceptedCount++;
            summary.acceptedTotal += packedRm;
          } else if (status === "READY") {
            summary.readyCount++;
            summary.readyTotal += packedRm;
          } else if (status === "COMPLETED") {
            summary.completedCount++;
            summary.completedTotal += packedRm;
            if (pay === "CASH") summary.cashTotal += packedRm;
            else if (pay === "QR") summary.qrTotal += packedRm;
            else if (pay === "CARD") summary.cardTotal += packedRm;
          }
        }

        orderRowsOut.push({
          orderId: orderId,
          queueCode: String(r[1] || ""),
          phone: String(r[2] || "").replace(/^'/, ""),
          parentName: String(r[3] || ""),
          bagCount: Number(r[4] || 0),
          customerStatus: String(r[5] || ""),
          packingStatus: status,
          totalOrdered: Math.round(orderedRm * 100) / 100,
          totalPacked: Math.round(packedRm * 100) / 100,
          paymentMethod: pay,
          readableSummary: String(r[11] || ""),
          date: rowDate
        });
      }
    }

    // Aggregate Item_Sales per SKU (strictly ACCEPTED + READY + COMPLETED!)
    var itemAgg = {};
    for (var k = 0; k < CATALOG_SUMMARY_ROWS.length; k++) {
      var c = CATALOG_SUMMARY_ROWS[k];
      itemAgg[c[0]] = {
        skuId: c[0],
        nameMs: c[1],
        nameZh: c[2],
        unitPrice: c[3],
        packedQty: 0,
        completedQty: 0,
        packedRevenue: 0,
        completedRevenue: 0
      };
    }

    var lastI = sItems.getLastRow();
    if (lastI >= 2) {
      var iCols = Math.max(14, sItems.getLastColumn());
      var iVals = sItems.getRange(2, 1, lastI - 1, iCols).getValues();
      for (var j = 0; j < iVals.length; j++) {
        var ir = iVals[j];
        var st = String(ir[11] || "").toUpperCase();
        if (st !== "ACCEPTED" && st !== "READY" && st !== "COMPLETED") continue;

        var iDate = String(ir[13] || "").replace(/^'/, "").trim();
        if (!iDate) iDate = todayMyt;
        if (filterDate !== "ALL" && iDate !== filterDate) continue;

        var code = String(ir[4] || "");
        var qty = Number(ir[9] || 0);
        var sub = Number(ir[10] || 0);
        if (qty <= 0) continue;

        if (!itemAgg[code]) {
          itemAgg[code] = {
            skuId: code,
            nameMs: String(ir[5] || code),
            nameZh: String(ir[6] || code),
            unitPrice: Number(ir[7] || 0),
            packedQty: 0,
            completedQty: 0,
            packedRevenue: 0,
            completedRevenue: 0
          };
        }
        itemAgg[code].packedQty += qty;
        itemAgg[code].packedRevenue += sub;
        summary.totalBooksPacked += qty;

        if (st === "COMPLETED") {
          itemAgg[code].completedQty += qty;
          itemAgg[code].completedRevenue += sub;
          summary.totalBooksCompleted += qty;
        }
      }
    }

    var itemTotals = [];
    for (var key in itemAgg) {
      if (itemAgg.hasOwnProperty(key)) {
        var entry = itemAgg[key];
        entry.packedRevenue = Math.round(entry.packedRevenue * 100) / 100;
        entry.completedRevenue = Math.round(entry.completedRevenue * 100) / 100;
        itemTotals.push(entry);
      }
    }

    var round2 = function (v) { return Math.round(v * 100) / 100; };
    summary.completedTotal = round2(summary.completedTotal);
    summary.cashTotal = round2(summary.cashTotal);
    summary.qrTotal = round2(summary.qrTotal);
    summary.cardTotal = round2(summary.cardTotal);
    summary.readyTotal = round2(summary.readyTotal);
    summary.acceptedTotal = round2(summary.acceptedTotal);
    summary.packedTotal = round2(summary.packedTotal);

    var availableDates = Object.keys(dateSet).sort().reverse();
    orderRowsOut.reverse();

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        availableDates: availableDates,
        summary: summary,
        itemTotals: itemTotals,
        orders: orderRowsOut
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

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
    var actionDate = getMalaysiaDateStr_(o.updatedAt || null);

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
      o.itemsJson || "[]",
      "'" + actionDate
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

    // Replace decoded rows for this Order ID in Item_Sales tab
    var lastItemRow = sItems.getLastRow();
    if (lastItemRow >= 2) {
      var itemIds = sItems.getRange(2, 1, lastItemRow - 1, 1).getValues();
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
          it.reasonText || "",
          "'" + actionDate
        ];
      });
      var insertAt = Math.max(2, sItems.getLastRow() + 1);
      sItems.getRange(insertAt, 1, rowsToAdd.length, 14).setValues(rowsToAdd);
    }

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, orderId: o.orderId, date: actionDate })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
