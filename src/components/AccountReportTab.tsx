"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Download,
  FileSpreadsheet,
  Receipt,
  RefreshCw,
} from "lucide-react";
import {
  fetchAccountReportFromSheet,
  IS_SHEET_WEBHOOK_CONFIGURED,
  type AccountReportResponse,
} from "@/lib/sheetSync";
import { computeSettlement } from "@/lib/catalog";
import type { Order, SkuItem } from "@/lib/types";

interface AccountReportTabProps {
  fallbackOrders: Order[];
  skus: SkuItem[];
}

export function AccountReportTab({
  fallbackOrders,
  skus,
}: AccountReportTabProps) {
  const [selectedDate, setSelectedDate] = useState<string>("TODAY");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<AccountReportResponse | null>(null);
  const [subView, setSubView] = useState<"items" | "orders">("items");
  const [onlySold, setOnlySold] = useState(true);
  const [search, setSearch] = useState("");

  const loadReport = useCallback(async (targetDate: string) => {
    if (!IS_SHEET_WEBHOOK_CONFIGURED) return;
    setLoading(true);
    try {
      const data = await fetchAccountReportFromSheet(targetDate);
      setReport(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(selectedDate);
  }, [selectedDate, loadReport]);

  // Local Demo Mode fallback when Sheet URL is not configured
  const demoFallback = useMemo<AccountReportResponse | null>(() => {
    if (IS_SHEET_WEBHOOK_CONFIGURED) return null;
    const s = computeSettlement(fallbackOrders);
    const today = new Date().toISOString().slice(0, 10);
    const itemTotals = skus.map((sku) => {
      const stat = s.skuPackedCounts.get(sku.id) ?? {
        packed: 0,
        pendingUnpack: 0,
        revenue: 0,
      };
      return {
        skuId: sku.id,
        nameMs: sku.nameMs,
        nameZh: sku.nameZh,
        unitPrice: sku.price,
        packedQty: stat.packed,
        completedQty: stat.packed,
        packedRevenue: stat.revenue,
        completedRevenue: stat.revenue,
      };
    });
    return {
      ok: true,
      availableDates: [today],
      summary: {
        date: today,
        todayMyt: today,
        completedTotal: s.totalCompletedAmount,
        cashTotal: s.cashAmount,
        qrTotal: s.qrAmount,
        cardTotal: s.cardAmount,
        readyTotal: s.totalReadyUnpaidAmount,
        acceptedTotal: Math.max(
          0,
          Math.round(
            (s.totalPackedAmount -
              s.totalCompletedAmount -
              s.totalReadyUnpaidAmount) *
              100
          ) / 100
        ),
        packedTotal: s.totalPackedAmount,
        completedCount: s.completedOrderCount,
        readyCount: s.readyOrderCount,
        acceptedCount: s.acceptedOrderCount,
        pendingCount: s.pendingOrderCount,
        cancelledCount: 0,
        totalBooksPacked: itemTotals.reduce((a, b) => a + b.packedQty, 0),
        totalBooksCompleted: itemTotals.reduce((a, b) => a + b.completedQty, 0),
      },
      itemTotals,
      orders: fallbackOrders.map((o) => ({
        orderId: o.id,
        queueCode: o.queueCode,
        phone: o.parentPhone,
        parentName: o.parentName,
        bagCount: o.parcels.length,
        customerStatus: o.status === "cancelled" ? "CANCELLED" : "ACTIVE",
        packingStatus: o.status.toUpperCase(),
        totalOrdered: o.totalOrdered,
        totalPacked: o.totalPacked,
        paymentMethod: (o.paymentMethod || "").toUpperCase(),
        readableSummary: o.parcels
          .map((p) => `${p.childName}(${p.formLevel})`)
          .join(", "),
        date: today,
      })),
    };
  }, [fallbackOrders, skus]);

  const activeData = IS_SHEET_WEBHOOK_CONFIGURED ? report : demoFallback;
  const sum = activeData?.summary;

  const filteredItems = useMemo(() => {
    if (!activeData) return [];
    const q = search.trim().toLowerCase();
    return activeData.itemTotals.filter((it) => {
      if (onlySold && it.packedQty === 0) return false;
      if (
        q &&
        !it.skuId.toLowerCase().includes(q) &&
        !it.nameMs.toLowerCase().includes(q) &&
        !it.nameZh.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeData, onlySold, search]);

  const filteredOrders = useMemo(() => {
    if (!activeData) return [];
    const q = search.trim().toLowerCase();
    return activeData.orders.filter((o) => {
      if (
        q &&
        !o.queueCode.toLowerCase().includes(q) &&
        !o.parentName.toLowerCase().includes(q) &&
        !o.phone.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeData, search]);

  const handleExportCsv = () => {
    if (!activeData || !sum) return;
    const rows: string[] = [
      `SMK Air Putih Koperasi Account Report (${sum.date})`,
      `POS Completed RM,${sum.completedTotal.toFixed(2)},Cash,${sum.cashTotal.toFixed(2)},QR,${sum.qrTotal.toFixed(2)},Card,${sum.cardTotal.toFixed(2)}`,
      `Ready Unpaid RM,${sum.readyTotal.toFixed(2)},Total Packed RM,${sum.packedTotal.toFixed(2)}`,
      "",
      "=== ITEM SALES (BOOKS SOLD) ===",
      "Item Code,Name (BM),Name (ZH),Unit Price,Packed Qty,Completed Qty,Packed Revenue RM,Completed Revenue RM",
    ];
    for (const it of activeData.itemTotals) {
      if (it.packedQty === 0) continue;
      rows.push(
        [
          it.skuId,
          `"${it.nameMs.replace(/"/g, '""')}"`,
          `"${it.nameZh.replace(/"/g, '""')}"`,
          it.unitPrice.toFixed(2),
          it.packedQty,
          it.completedQty,
          it.packedRevenue.toFixed(2),
          it.completedRevenue.toFixed(2),
        ].join(",")
      );
    }
    rows.push("");
    rows.push("=== ORDER DETAILS ===");
    rows.push(
      "Date,Queue,Parent,Phone,Bags,Status,Payment,Ordered RM,Packed RM,Summary"
    );
    for (const o of activeData.orders) {
      rows.push(
        [
          o.date,
          o.queueCode,
          `"${o.parentName.replace(/"/g, '""')}"`,
          o.phone,
          o.bagCount,
          o.packingStatus,
          o.paymentMethod,
          o.totalOrdered.toFixed(2),
          o.totalPacked.toFixed(2),
          `"${o.readableSummary.replace(/"/g, '""')}"`,
        ].join(",")
      );
    }

    const blob = new Blob(["\uFEFF" + rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smkap-account-report-${sum.date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Top Filter & Date Picker Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-teal-700" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                💰 财务报表 (Account Report)
              </h2>
              <p className="text-xs text-slate-500">
                数据直接拉取自 Google Sheet 财务总账（<strong>0 次 Firebase 读数</strong>，严格排除 Pending 与 Cancelled）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate("TODAY")}
              className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold border ${
                selectedDate === "TODAY"
                  ? "border-teal-700 bg-teal-800 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              今天
            </button>

            <button
              type="button"
              onClick={() => setSelectedDate("ALL")}
              className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold border ${
                selectedDate === "ALL"
                  ? "border-teal-700 bg-teal-800 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              全部累计
            </button>

            <label className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-teal-700" />
              <input
                type="date"
                value={
                  selectedDate !== "TODAY" && selectedDate !== "ALL"
                    ? selectedDate
                    : sum?.todayMyt || ""
                }
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-xs font-bold text-slate-900 focus:outline-none"
              />
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => loadReport(selectedDate)}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </button>

            <button
              type="button"
              disabled={!sum}
              onClick={handleExportCsv}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-teal-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-900 disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出 Excel/CSV</span>
            </button>
          </div>
        </div>

        {/* Quick date pills returned from Sheet */}
        {activeData && activeData.availableDates.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 text-xs">
            <span className="text-slate-500 font-semibold">有记录的日期：</span>
            {activeData.availableDates.slice(0, 10).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                  sum?.date === d
                    ? "bg-teal-100 text-teal-900 ring-1 ring-teal-400"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Upgrade / Error Notice */}
      {activeData && !activeData.ok && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            {activeData.needsScriptUpgrade ? (
              <>
                <div className="font-bold text-sm">
                  请先更新部署新版 Google Apps Script（`Code.gs`），原网址不变！
                </div>
                <p className="mt-1 leading-relaxed">
                  把最新的 <code>google-apps-script/Code.gs</code> 复制粘贴到 Apps Script 保存 → 运行一次{" "}
                  <code>setupSheets</code> → 点右上角 <strong>Deploy → Manage deployments → Edit (铅笔) → Version 选 New version → Deploy</strong>，再回来点「刷新」即可直接在员工台看每日财务明细！
                </p>
              </>
            ) : (
              <div>拉取财务报表失败：{activeData.error}</div>
            )}
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      {sum && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border-2 border-teal-300 bg-teal-50/80 p-4">
            <div className="text-xs font-bold text-teal-800">
              POS 已收款核对总额 ({sum.date === "ALL" ? "累计" : sum.date})
            </div>
            <div className="mt-1 text-2xl font-black text-teal-950">
              RM {sum.completedTotal.toFixed(2)}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-teal-900">
              <span>Cash: RM {sum.cashTotal.toFixed(2)}</span>
              <span>QR: RM {sum.qrTotal.toFixed(2)}</span>
              <span>Card: RM {sum.cardTotal.toFixed(2)}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-teal-700">
              共 {sum.completedCount} 单已收款交货
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="text-xs font-bold text-emerald-800">
              已包好待取应收 (READY)
            </div>
            <div className="mt-1 text-2xl font-black text-emerald-950">
              RM {sum.readyTotal.toFixed(2)}
            </div>
            <div className="mt-1 text-xs font-medium text-emerald-800">
              {sum.readyCount} 单在 Pallet 上等待付款取货
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-bold text-slate-600">
              实际已打包总值 (不含 Pending/取消)
            </div>
            <div className="mt-1 text-2xl font-black text-slate-900">
              RM {sum.packedTotal.toFixed(2)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              已交货 {sum.completedCount} · 待取 {sum.readyCount} · 打包中{" "}
              {sum.acceptedCount}
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
            <div className="text-xs font-bold text-indigo-900">
              卖出书本总本数 ({sum.date === "ALL" ? "累计" : sum.date})
            </div>
            <div className="mt-1 text-2xl font-black text-indigo-950">
              {sum.totalBooksPacked}{" "}
              <span className="text-sm font-bold text-indigo-700">本已打包</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-indigo-800">
              其中 {sum.totalBooksCompleted} 本已收款交货（待包 {sum.pendingCount} 单未计入）
            </div>
          </div>
        </div>
      )}

      {/* Sub-view Switcher: Books Sold Table vs Per-Order Details */}
      {sum && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setSubView("items")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold ${
                  subView === "items"
                    ? "bg-white text-teal-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>按书目看卖出本数 ({filteredItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView("orders")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold ${
                  subView === "orders"
                    ? "bg-white text-teal-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>逐单财务明细 ({filteredOrders.length})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {subView === "items" && (
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlySold}
                    onChange={(e) => setOnlySold(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span>只看有销量的书</span>
                </label>
              )}
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  subView === "items"
                    ? "搜商品码/书名..."
                    : "搜单号(#001)/家长/手机..."
                }
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs w-48"
              />
            </div>
          </div>

          {subView === "items" ? (
            filteredItems.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                该日期暂无已打包/已收款的书本记录（Pending 未打包订单不计入）
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="每日书本销量汇总表"
                className="table-wrapper"
              >
                <table className="responsive-data-table">
                  <thead>
                    <tr>
                      <th>书目 / 商品码</th>
                      <th>单价</th>
                      <th>已打包 (本)</th>
                      <th>已收款交货 (本)</th>
                      <th>已打包总额 (RM)</th>
                      <th>已收款总额 (RM)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((it) => (
                      <tr key={it.skuId}>
                        <th>
                          <div className="text-slate-900">
                            <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {it.skuId}
                            </span>
                            {it.nameZh}
                          </div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {it.nameMs}
                          </div>
                        </th>
                        <td data-label="单价">RM {it.unitPrice.toFixed(2)}</td>
                        <td data-label="已打包">
                          <span className="font-black text-teal-900">
                            {it.packedQty} 本
                          </span>
                        </td>
                        <td data-label="已收款">
                          <span className="font-bold text-emerald-700">
                            {it.completedQty} 本
                          </span>
                        </td>
                        <td data-label="已打包总额">
                          RM {it.packedRevenue.toFixed(2)}
                        </td>
                        <td data-label="已收款总额">
                          <span className="font-bold text-slate-900">
                            RM {it.completedRevenue.toFixed(2)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredOrders.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              该日期暂无订单记录
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="逐单财务明细表"
              className="table-wrapper"
            >
              <table className="responsive-data-table">
                <thead>
                  <tr>
                    <th>提取号 / 日期</th>
                    <th>家长与手机</th>
                    <th>状态</th>
                    <th>付款方式</th>
                    <th>原订 RM</th>
                    <th>实包 RM</th>
                    <th>包裹明细</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o) => (
                    <tr key={o.orderId}>
                      <th>
                        <div className="font-black text-slate-900">
                          {o.queueCode}
                        </div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {o.date}
                        </div>
                      </th>
                      <td data-label="家长">
                        <div className="font-semibold text-slate-900">
                          {o.parentName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {o.phone} ({o.bagCount} 包)
                        </div>
                      </td>
                      <td data-label="状态">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            o.packingStatus === "COMPLETED"
                              ? "bg-teal-100 text-teal-900"
                              : o.packingStatus === "READY"
                                ? "bg-emerald-100 text-emerald-900"
                                : o.packingStatus === "ACCEPTED"
                                  ? "bg-blue-100 text-blue-900"
                                  : o.packingStatus === "CANCELLED"
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {o.packingStatus}
                        </span>
                      </td>
                      <td data-label="付款方式">
                        <span className="font-bold text-slate-700">
                          {o.paymentMethod || "-"}
                        </span>
                      </td>
                      <td data-label="原订">RM {o.totalOrdered.toFixed(2)}</td>
                      <td data-label="实包">
                        <span className="font-black text-teal-900">
                          RM {o.totalPacked.toFixed(2)}
                        </span>
                      </td>
                      <td data-label="明细">
                        <div className="max-w-xs text-[11px] text-slate-600 leading-snug">
                          {o.readableSummary}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
