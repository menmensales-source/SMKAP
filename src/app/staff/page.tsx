"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  BarChart3,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  KeyRound,
  MessageCircle,
  PackageCheck,
  PackageOpen,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  UserPlus,
  XCircle,
} from "lucide-react";
import { AccountReportTab } from "@/components/AccountReportTab";
import { useApp } from "@/components/AppProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OrderBuilder } from "@/components/OrderBuilder";
import { StaffLoginCard } from "@/components/StaffLoginCard";
import { StaffOrderEditor } from "@/components/StaffOrderEditor";
import { ThermalReceipt80mm } from "@/components/ThermalReceipt80mm";
import { computeSettlement } from "@/lib/catalog";
import {
  buildReadyWhatsAppUrl,
  digitsOnly,
  formatPhoneLocal,
} from "@/lib/phone";
import {
  IS_SHEET_WEBHOOK_CONFIGURED,
  syncOrderToGoogleSheet,
} from "@/lib/sheetSync";
import { IS_DEMO_MODE, koperasiStore } from "@/lib/store";
import type { FormLevel, Order, PaymentMethod } from "@/lib/types";

type StaffTab = "packing" | "pickup" | "unpack" | "walkin" | "report" | "admin";

export default function StaffPage() {
  const {
    user,
    authLoading,
    skus,
    catalogItems,
    catalogVersion,
    settings,
    refreshInventoryAndCatalog,
  } = useApp();

  const [activeTab, setActiveTab] = useState<StaffTab>("packing");
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [recentCompleted, setRecentCompleted] = useState<Order[]>([]);
  const [loadingCompleted, setLoadingCompleted] = useState(false);

  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const [pickupQuery, setPickupQuery] = useState("");
  const [paymentChoice, setPaymentChoice] = useState<
    Record<string, PaymentMethod>
  >({});

  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Admin inventory & Google Sheet sync
  const [skuFilter, setSkuFilter] = useState<"ALL" | "SHARED" | FormLevel>(
    "ALL"
  );
  const [skuSearch, setSkuSearch] = useState("");
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncingSheet, setSyncingSheet] = useState(false);

  // Settings draft
  const [bannerZh, setBannerZh] = useState(settings.bannerZh);
  const [bannerMs, setBannerMs] = useState(settings.bannerMs);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setBannerZh(settings.bannerZh);
    setBannerMs(settings.bannerMs);
  }, [settings.bannerZh, settings.bannerMs]);

  // ONLY subscribes to active orders (pending/accepted/ready + needsUnpack) -> saves 90%+ reads!
  useEffect(() => {
    if (!user || (user.role !== "staff" && user.role !== "admin")) return;
    return koperasiStore.subscribeActiveOrders(setActiveOrders);
  }, [user]);

  const loadRecentCompleted = async () => {
    setLoadingCompleted(true);
    try {
      const list = await koperasiStore.getRecentCompletedOrders(30);
      setRecentCompleted(list);
    } finally {
      setLoadingCompleted(false);
    }
  };

  const pendingOrders = useMemo(
    () =>
      activeOrders
        .filter((o) => o.status === "pending")
        .sort((a, b) => a.queueNumber - b.queueNumber),
    [activeOrders]
  );

  const acceptedOrders = useMemo(
    () =>
      activeOrders
        .filter((o) => o.status === "accepted")
        .sort((a, b) => a.queueNumber - b.queueNumber),
    [activeOrders]
  );

  const readyOrders = useMemo(
    () =>
      activeOrders
        .filter((o) => o.status === "ready")
        .sort((a, b) => a.queueNumber - b.queueNumber),
    [activeOrders]
  );

  const unpackOrders = useMemo(
    () =>
      activeOrders
        .filter(
          (o) => o.status === "cancelled" && o.needsUnpack && !o.stockReturned
        )
        .sort((a, b) => (b.cancelledAt ?? 0) - (a.cancelledAt ?? 0)),
    [activeOrders]
  );

  const filteredReadyOrders = useMemo(() => {
    const q = pickupQuery.trim().toLowerCase();
    if (!q) return readyOrders;
    const numericQ = digitsOnly(q);
    return readyOrders.filter((o) => {
      if (numericQ && String(o.queueNumber) === String(Number(numericQ))) {
        return true;
      }
      if (o.queueCode.toLowerCase().includes(q)) return true;
      if (numericQ && o.parentPhone.includes(numericQ)) return true;
      if (o.parentName.toLowerCase().includes(q)) return true;
      if (o.parcels.some((p) => p.childName.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  }, [readyOrders, pickupQuery]);

  // Combine active + loaded recent completed for in-app KPI snapshot
  // (Full historical financial settlement runs in Google Sheet Finance_Summary at 0 Firebase reads!)
  const combinedForReport = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of activeOrders) map.set(o.id, o);
    for (const o of recentCompleted) map.set(o.id, o);
    return Array.from(map.values());
  }, [activeOrders, recentCompleted]);

  const settlement = useMemo(
    () => computeSettlement(combinedForReport),
    [combinedForReport]
  );

  const unsyncedOrders = useMemo(
    () => combinedForReport.filter((o) => !o.sheetSynced),
    [combinedForReport]
  );

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return skus.filter((s) => {
      if (skuFilter === "SHARED" && !s.shared) return false;
      if (
        skuFilter !== "ALL" &&
        skuFilter !== "SHARED" &&
        s.level !== skuFilter
      ) {
        return false;
      }
      if (
        q &&
        !s.nameMs.toLowerCase().includes(q) &&
        !s.nameZh.toLowerCase().includes(q) &&
        !s.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [skus, skuFilter, skuSearch]);

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (!user || (user.role !== "staff" && user.role !== "admin")) {
    return <StaffLoginCard />;
  }

  const trigger80mmPrint = (order: Order) => {
    setPrintOrder(order);
    setTimeout(() => {
      window.print();
      koperasiStore.setOrderLabelPrinted(order.id, true).catch(() => {});
    }, 120);
  };

  const handleAcceptAndPrint = async (order: Order) => {
    setBusyOrderId(order.id);
    try {
      const updated = await koperasiStore.acceptOrder({
        orderId: order.id,
        staffName: user.name,
      });
      setExpandedOrderId(updated.id);
      trigger80mmPrint(updated);
    } catch (err: unknown) {
      alert(
        err instanceof Error && err.message.includes("ACCEPTED")
          ? "该单已被另一位员工接走！"
          : `接单失败：${err instanceof Error ? err.message : ""}`
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleMarkReady = async (order: Order) => {
    setBusyOrderId(order.id);
    try {
      await koperasiStore.markOrderReady(order.id);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSendWhatsApp = async (order: Order) => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "")
        : "";
    const url = buildReadyWhatsAppUrl(order, origin);
    window.open(url, "_blank", "noopener,noreferrer");
    await koperasiStore.markWhatsappNotified(order.id);
  };

  const handleCompleteOrder = async (order: Order) => {
    const method = paymentChoice[order.id] || "cash";
    setBusyOrderId(order.id);
    try {
      const completed = await koperasiStore.completeOrder({
        orderId: order.id,
        paymentMethod: method,
        staffName: user.name,
      });
      if (completed) {
        setRecentCompleted((prev) => [
          completed,
          ...prev.filter((o) => o.id !== completed.id),
        ]);
      }
      setPickupQuery("");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleStaffCancel = async () => {
    if (!cancelTarget) return;
    setBusyOrderId(cancelTarget.id);
    try {
      await koperasiStore.cancelOrder({
        orderId: cancelTarget.id,
        cancelledBy: "staff",
        reason: `Cancelled by ${user.name}`,
      });
      setCancelTarget(null);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleUnpackConfirm = async (orderId: string) => {
    setBusyOrderId(orderId);
    try {
      await koperasiStore.confirmUnpackReturnStock(orderId);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSyncCatalogToFirebase = async () => {
    setSyncMsg(null);
    await refreshInventoryAndCatalog();
    const added = await koperasiStore.syncCatalogToInventory(catalogItems);
    setSyncMsg(
      added > 0
        ? `✅ 已把 items.json (${catalogVersion}) 中新增的 ${added} 项商品补进 Firebase 单文档库存（现有实时库存不受影响）`
        : `✅ Firebase 库存文档已包含全部 ${catalogItems.length} 项商品，无需新增`
    );
  };

  const handleBatchSyncGoogleSheet = async () => {
    if (!IS_SHEET_WEBHOOK_CONFIGURED) {
      setSyncMsg(
        "⚠️ 尚未配置 NEXT_PUBLIC_SHEET_WEBHOOK_URL，请先按指南部署 google-apps-script/Code.gs"
      );
      return;
    }
    setSyncingSheet(true);
    setSyncMsg(null);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const order of unsyncedOrders) {
        const res = await syncOrderToGoogleSheet(order);
        if (res.ok) {
          await koperasiStore.markOrderSheetSynced(order.id);
          okCount += 1;
        } else {
          failCount += 1;
        }
      }
      setSyncMsg(
        `✅ 同步完成：成功 ${okCount} 单${failCount > 0 ? `，失败 ${failCount} 单` : ""}`
      );
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleExportCsv = () => {
    const rows: string[] = [
      "=== PACKED ORDERS (EXCLUDING PENDING & CANCELLED) ===",
      "Queue,Status,Parent Name,Phone,Bags,Ordered RM,Packed RM,Adjusted,Payment,Sheet Synced,Created",
    ];
    for (const o of combinedForReport) {
      if (o.status === "pending" || o.status === "cancelled") continue;
      rows.push(
        [
          o.queueCode,
          o.status,
          `"${o.parentName.replace(/"/g, '""')}"`,
          formatPhoneLocal(o.parentPhone),
          o.parcels.length,
          o.totalOrdered.toFixed(2),
          o.totalPacked.toFixed(2),
          o.hasAdjustments ? "YES" : "NO",
          o.paymentMethod || "",
          o.sheetSynced ? "YES" : "NO",
          new Date(o.createdAt).toISOString(),
        ].join(",")
      );
    }

    rows.push("");
    rows.push("=== SKU INVENTORY & PACKED SNAPSHOT ===");
    rows.push(
      "Item Code,Name (BM),Name (ZH),Unit Price,Packed Qty,Pending Unpack,Available Stock"
    );
    for (const s of skus) {
      const stat = settlement.skuPackedCounts.get(s.id) ?? {
        packed: 0,
        pendingUnpack: 0,
        revenue: 0,
      };
      rows.push(
        [
          s.id,
          `"${s.nameMs.replace(/"/g, '""')}"`,
          `"${s.nameZh.replace(/"/g, '""')}"`,
          s.price.toFixed(2),
          stat.packed,
          stat.pendingUnpack,
          s.stock,
        ].join(",")
      );
    }

    const blob = new Blob(["\uFEFF" + rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smkap-koperasi-snapshot-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="no-print mx-auto max-w-6xl px-3 py-5 sm:px-6">
        {unpackOrders.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-rose-400 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-900 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-5 w-5 shrink-0 text-rose-600" />
              <span>
                有 {unpackOrders.length} 笔已打包订单被取消，请立即从 Pallet 抽回拆包并点击归库！
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("unpack")}
              className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
            >
              立即处理拆包 ({unpackOrders.length})
            </button>
          </div>
        )}

        {/* Active Operations KPI Strip (Low-Read Mode) */}
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="text-xs font-semibold text-amber-800">
              待打包队列 (Pending)
            </div>
            <div className="mt-1 text-2xl font-black text-amber-950">
              {pendingOrders.length}
              <span className="ml-1 text-xs font-semibold text-amber-700">
                单 / 打包中 {acceptedOrders.length}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="text-xs font-semibold text-emerald-800">
              在 Pallet 待取 (Ready)
            </div>
            <div className="mt-1 text-2xl font-black text-emerald-950">
              {readyOrders.length}
              <span className="ml-1 text-xs font-semibold text-emerald-700">
                单 · RM {settlement.totalReadyUnpaidAmount.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5">
            <div className="text-xs font-semibold text-teal-800">
              Google Sheet 财务同步
            </div>
            <div className="mt-1 text-sm font-black text-teal-950">
              {IS_SHEET_WEBHOOK_CONFIGURED
                ? unsyncedOrders.length === 0
                  ? "✅ 活跃单全部已同步"
                  : `⏳ ${unsyncedOrders.length} 单待补同步`
                : "⚙️ 未配置 Sheet 链接"}
            </div>
            <div className="text-[11px] font-medium text-teal-800 mt-0.5">
              完整财务总账看 Sheet Finance_Summary
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs font-semibold text-slate-600">
              活跃打包实算总额 (单文档省额)
            </div>
            <div className="mt-1 text-2xl font-black text-slate-900">
              RM {settlement.totalPackedAmount.toFixed(2)}
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              仅监听未结活跃单 · 省 95% 读数
            </div>
          </div>
        </div>

        {/* Single-row Accessible Tabs */}
        <div
          role="tablist"
          aria-label="员工工作台切换"
          className="koperasi-tablist mb-5 bg-white rounded-t-2xl px-2 border border-b-0 border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "packing"}
            onClick={() => setActiveTab("packing")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <PackageCheck className="h-4 w-4" />
            <span>
              打包队列 ({pendingOrders.length + acceptedOrders.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pickup"}
            onClick={() => setActiveTab("pickup")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <Search className="h-4 w-4" />
            <span>发通知 & 取货收银 ({readyOrders.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "unpack"}
            onClick={() => setActiveTab("unpack")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <PackageOpen className="h-4 w-4" />
            <span>
              待拆包归库
              {unpackOrders.length > 0 && (
                <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unpackOrders.length}
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "walkin"}
            onClick={() => setActiveTab("walkin")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            <span>代客下单</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "report"}
            onClick={() => setActiveTab("report")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>💰 财务报表 (Account)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "admin"}
            onClick={() => setActiveTab("admin")}
            className="koperasi-tab inline-flex items-center gap-1.5"
          >
            <BarChart3 className="h-4 w-4" />
            <span>库存 · Sheet 同步 · 设置</span>
          </button>
        </div>

        {/* ===================== TAB 1: PACKING QUEUE ===================== */}
        {activeTab === "packing" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                1️⃣ 待接单排队 (先到先得 FIFO · {pendingOrders.length})
              </h2>

              {pendingOrders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  目前没有待接单的订单 🎉
                </div>
              ) : (
                pendingOrders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-amber-500 px-3 py-1.5 text-xl font-black text-white">
                          {order.queueCode}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {order.parentName}
                            {order.source === "walk_in" && (
                              <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                                代客下单
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {formatPhoneLocal(order.parentPhone)} ·{" "}
                            {order.parcels.length} 包 · RM{" "}
                            {order.totalPacked.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(order.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <ul className="mt-2.5 space-y-1 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
                      {order.parcels.map((p, idx) => (
                        <li key={p.id} className="flex justify-between gap-2">
                          <span>
                            <strong>
                              Beg {idx + 1}: {p.childName}
                            </strong>{" "}
                            ({p.formLevel}
                            {p.className ? ` ${p.className}` : ""}) ·{" "}
                            {p.items.length} 项
                          </span>
                          <span className="font-semibold">
                            RM{" "}
                            {p.items
                              .reduce(
                                (s, it) => s + it.unitPrice * it.packedQty,
                                0
                              )
                              .toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCancelTarget(order)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>取消订单</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handleAcceptAndPrint(order)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-900 disabled:opacity-50"
                      >
                        <Printer className="h-4 w-4" />
                        <span>Accept 锁定并打印 80mm</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                2️⃣ 正在打包中 ({acceptedOrders.length})
              </h2>

              {acceptedOrders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  点左侧「Accept 锁定并打印」后订单会出现在这里
                </div>
              ) : (
                acceptedOrders.map((order) => {
                  const isOpen = expandedOrderId === order.id;
                  return (
                    <article
                      key={order.id}
                      className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="rounded-xl bg-blue-700 px-3 py-1.5 text-xl font-black text-white">
                            {order.queueCode}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {order.parentName}
                              {order.hasAdjustments && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  已改数
                                </span>
                              )}
                              <span
                                className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  order.labelPrinted
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-sky-100 text-sky-800"
                                }`}
                              >
                                {order.labelPrinted ? "🖨️ 贴纸已印" : "🖨️ 待电脑打印"}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {order.parcels.length} 包 · 实包总额{" "}
                              <strong className="text-teal-900">
                                RM {order.totalPacked.toFixed(2)}
                              </strong>{" "}
                              {order.acceptedBy ? `· ${order.acceptedBy}` : ""}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrderId(isOpen ? null : order.id)
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>{isOpen ? "收起明细" : "展开改数量"}</span>
                        </button>
                      </div>

                      {isOpen && (
                        <StaffOrderEditor
                          order={order}
                          onSaved={() => {}}
                          onPrint={trigger80mmPrint}
                        />
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => trigger80mmPrint(order)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>打印 80mm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelTarget(order)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>取消</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busyOrderId === order.id}
                          onClick={() => handleMarkReady(order)}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>包好放上 Pallet (Ready)</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          </div>
        )}

        {/* ===================== TAB 2: READY & PICKUP COUNTER ===================== */}
        {activeTab === "pickup" && (
          <section className="space-y-4">
            <div className="rounded-2xl border-2 border-teal-300 bg-white p-4 shadow-sm">
              <label
                htmlFor="pickup-search"
                className="block text-sm font-bold text-teal-950"
              >
                🔎 现场取货收银台（先到先取）：输入提取编号 / 手机后4位 / 孩子姓名秒查
              </label>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-teal-700" />
                <input
                  id="pickup-search"
                  type="search"
                  enterKeyHint="search"
                  value={pickupQuery}
                  onChange={(e) => setPickupQuery(e.target.value)}
                  placeholder="例如输入 2 查找 #002，或输入手机号 / 姓名..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-11 pr-4 text-base font-bold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
            </div>

            {filteredReadyOrders.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                {pickupQuery
                  ? `未找到匹配「${pickupQuery}」的待取货订单`
                  : "目前 Pallet 上没有待取货的订单"}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReadyOrders.map((order) => {
                  const isOpen = expandedOrderId === order.id;
                  const chosenPay = paymentChoice[order.id] || "cash";

                  return (
                    <article
                      key={order.id}
                      className="rounded-2xl border border-emerald-300 bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="rounded-xl bg-emerald-700 px-4 py-2 text-center text-white">
                            <div className="text-[10px] text-emerald-100">
                              PALLET 号
                            </div>
                            <div className="text-2xl font-black leading-none">
                              {order.queueCode}
                            </div>
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold text-slate-900">
                                {order.parentName}
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                                共 {order.parcels.length} 包
                              </span>
                              {order.whatsappNotified ? (
                                <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                                  ✅ 已发 WhatsApp
                                </span>
                              ) : (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                  ⏳ 待发通知
                                </span>
                              )}
                              {order.labelPrinted ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                  🖨️ 贴纸已印
                                </span>
                              ) : (
                                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                                  🖨️ 待电脑打印
                                </span>
                              )}
                              {IS_SHEET_WEBHOOK_CONFIGURED && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    order.sheetSynced
                                      ? "bg-slate-100 text-slate-600"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {order.sheetSynced ? "Sheet ✓" : "Sheet 待同步"}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-slate-600">
                              {order.parcels
                                .map(
                                  (p, i) =>
                                    `Beg ${i + 1}: ${p.childName} (${p.formLevel})`
                                )
                                .join("  |  ")}
                            </div>
                            <div className="text-xs text-slate-500">
                              Tel: {formatPhoneLocal(order.parentPhone)}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-right">
                          <div className="text-[11px] font-bold text-teal-800">
                            POS 收银应敲金额
                          </div>
                          <div className="text-2xl font-black text-teal-950">
                            RM {order.totalPacked.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {isOpen && (
                        <StaffOrderEditor
                          order={order}
                          onSaved={() => {}}
                          onPrint={trigger80mmPrint}
                        />
                      )}

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendWhatsApp(order)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-green-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-green-700"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>
                              {order.whatsappNotified
                                ? "重发 WhatsApp"
                                : "发 WhatsApp 通知来拿"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOrderId(isOpen ? null : order.id)
                            }
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>{isOpen ? "收起" : "改数"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => trigger80mmPrint(order)}
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>网页补打</span>
                          </button>

                          {order.labelPrinted && (
                            <button
                              type="button"
                              onClick={() =>
                                koperasiStore.setOrderLabelPrinted(
                                  order.id,
                                  false
                                )
                              }
                              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
                            >
                              <span>重送电脑打印</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setCancelTarget(order)}
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>取消</span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                            {(
                              [
                                ["cash", "现金 Cash"],
                                ["qr", "QR"],
                                ["card", "Card"],
                              ] as const
                            ).map(([m, label]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  setPaymentChoice((prev) => ({
                                    ...prev,
                                    [order.id]: m,
                                  }))
                                }
                                className={`rounded-lg px-2.5 py-1 font-bold ${
                                  chosenPay === m
                                    ? "bg-teal-800 text-white"
                                    : "text-slate-600 hover:bg-slate-200/70"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => handleCompleteOrder(order)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-900 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-black disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>POS 已收款 · 交货核销</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* On-demand Completed Orders Lookup (does not burn continuous reads!) */}
            <div className="pt-3 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-bold text-slate-700">
                  最近已完成交货（按需加载，省 Firebase 额度；历史全量在 Google Sheet）
                </h3>
                <button
                  type="button"
                  disabled={loadingCompleted}
                  onClick={loadRecentCompleted}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingCompleted ? "animate-spin" : ""}`}
                  />
                  <span>加载最近 30 笔已完成单</span>
                </button>
              </div>
              {recentCompleted.length > 0 && (
                <div className="space-y-2">
                  {recentCompleted.map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-black text-slate-700">
                          {o.queueCode}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {o.parentName}
                        </span>
                        <span className="text-slate-500">
                          ({o.parcels.length} 包 ·{" "}
                          {o.paymentMethod?.toUpperCase() || "CASH"})
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-teal-900">
                          RM {o.totalPacked.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => trigger80mmPrint(o)}
                          className="text-teal-700 hover:underline font-semibold"
                        >
                          补打小票
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ===================== TAB 3: UNPACK QUEUE ===================== */}
        {activeTab === "unpack" && (
          <section className="space-y-3">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-900">
              <strong>拆包归库规则：</strong>以下订单在打包中（Accepted）或已包好（Ready）后被取消。
              为防止库存错乱，<strong>系统尚未把这些书加回可售库存</strong>；请员工从 Pallet 找回包裹拆完上架后，点击「已拆包归库」，系统将自动把每一本书精准加回 Firebase 单文档库存。
            </div>

            {unpackOrders.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                目前没有待拆包的取消订单 ✅
              </div>
            ) : (
              unpackOrders.map((order) => (
                <article
                  key={order.id}
                  className="rounded-2xl border-2 border-rose-300 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-rose-600 px-3.5 py-2 text-xl font-black text-white">
                        {order.queueCode}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {order.parentName} · {order.parcels.length} 包
                        </div>
                        <div className="text-xs text-rose-700 font-semibold">
                          取消方：
                          {order.cancelledBy === "parent"
                            ? "家长自助取消"
                            : "员工取消"}{" "}
                          ·{" "}
                          {order.cancelledAt
                            ? new Date(order.cancelledAt).toLocaleString()
                            : ""}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleUnpackConfirm(order.id)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
                    >
                      <PackageOpen className="h-4 w-4" />
                      <span>✅ 已拆包归库（恢复可售库存）</span>
                    </button>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {order.parcels.map((p, idx) => (
                      <div
                        key={p.id}
                        className="rounded-xl bg-slate-50 p-3 text-xs"
                      >
                        <div className="font-bold text-slate-900 mb-1">
                          BEG {idx + 1}: {p.childName} ({p.formLevel})
                        </div>
                        <ul className="space-y-0.5 text-slate-600">
                          {p.items
                            .filter((it) => it.packedQty > 0)
                            .map((it) => (
                              <li key={it.skuId}>
                                • [{it.skuId}] {it.packedQty}x {it.nameZh} (
                                {it.nameMs})
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </article>
              ))
            )}
          </section>
        )}

        {/* ===================== TAB 4: WALK-IN HELPER ===================== */}
        {activeTab === "walkin" && (
          <section className="mx-auto max-w-4xl">
            <OrderBuilder
              walkInMode
              onSuccess={(order) => {
                alert(
                  `✅ 代客下单成功！排队编号：${order.queueCode}，已进入待打包队列。`
                );
                setActiveTab("packing");
              }}
            />
          </section>
        )}

        {/* ===================== TAB 5: ACCOUNT REPORT (0 FIREBASE READS!) ===================== */}
        {activeTab === "report" && (
          <AccountReportTab
            fallbackOrders={combinedForReport}
            skus={skus}
          />
        )}

        {/* ===================== TAB 6: INVENTORY, SHEET SYNC & SETTINGS ===================== */}
        {activeTab === "admin" && (
          <div className="space-y-6">
            {/* Google Sheet Finance & Catalog Sync Hub */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Google Sheet 3 表自动财务汇总 & items.json 库存同步
                    </h2>
                    <p className="text-xs text-slate-500">
                      财务直接打开 Google Sheet 的 <code>Finance_Summary</code> 看每本书卖出总量与 POS 对账（0 Firebase 读数）
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSyncCatalogToFirebase}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>同步 items.json ({catalogVersion}) 到库存</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncingSheet}
                    onClick={handleBatchSyncGoogleSheet}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CloudUpload className="h-4 w-4" />
                    <span>
                      {syncingSheet
                        ? "同步中..."
                        : `补同步订单到 Google Sheet (${unsyncedOrders.length})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-900"
                  >
                    <Download className="h-4 w-4" />
                    <span>导出本地快照 CSV</span>
                  </button>
                </div>
              </div>

              {syncMsg && (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900">
                  {syncMsg}
                </div>
              )}
            </section>

            {/* Single-Document Master Stock Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="inventory-table-title"
                    className="text-base font-bold text-slate-900"
                  >
                    📦 单文档实时库存控制（Firebase `inventory/live` · {filteredSkus.length} 项）
                  </h2>
                  <p className="text-xs text-slate-500">
                    书名与价格由 GitHub <code>public/items.json</code> 管理；这里实时控制每项剩余可售数量与上下架
                  </p>
                </div>
                <input
                  type="search"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="搜索简码(BT01)或书名..."
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs w-52"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["ALL", "全部"],
                    ["SHARED", "全校共享练习簿/名牌"],
                    ["KP", "Peralihan"],
                    ["F1", "F1"],
                    ["F2", "F2"],
                    ["F3", "F3"],
                    ["F4", "F4"],
                    ["F5", "F5"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSkuFilter(key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      skuFilter === key
                        ? "bg-teal-800 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="inventory-table-title"
                className="table-wrapper"
              >
                <table className="responsive-data-table">
                  <thead>
                    <tr>
                      <th>商品简码 & 书名</th>
                      <th>单价 (RM)</th>
                      <th>活跃已打包</th>
                      <th>待拆包</th>
                      <th>当前可售库存</th>
                      <th>快捷调库存 / 状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSkus.map((sku) => {
                      const stat = settlement.skuPackedCounts.get(sku.id) ?? {
                        packed: 0,
                        pendingUnpack: 0,
                        revenue: 0,
                      };
                      return (
                        <tr key={sku.id}>
                          <th>
                            <div className="text-slate-900">
                              <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                                {sku.id}
                              </span>
                              {sku.nameZh}
                            </div>
                            <div className="text-[11px] font-normal text-slate-500">
                              {sku.nameMs}{" "}
                              {sku.shared ? (
                                <span className="rounded bg-teal-100 px-1 text-[10px] font-bold text-teal-800">
                                  全校共享
                                </span>
                              ) : sku.level ? (
                                <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-600">
                                  {sku.level}
                                </span>
                              ) : null}
                            </div>
                          </th>
                          <td data-label="单价">
                            <span className="font-semibold text-slate-700">
                              RM {sku.price.toFixed(2)}
                            </span>
                          </td>
                          <td data-label="活跃已打包">
                            <span className="font-bold text-teal-900">
                              {stat.packed}
                            </span>
                          </td>
                          <td data-label="待拆包">
                            <span
                              className={
                                stat.pendingUnpack > 0
                                  ? "font-bold text-rose-600"
                                  : "text-slate-400"
                              }
                            >
                              {stat.pendingUnpack}
                            </span>
                          </td>
                          <td data-label="当前可售库存">
                            <input
                              type="number"
                              min={0}
                              value={sku.stock}
                              onChange={(e) => {
                                const v = Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                );
                                koperasiStore.updateInventoryStock(sku.id, v);
                              }}
                              className={`w-20 rounded border px-2 py-1 text-xs font-black ${
                                sku.stock === 0
                                  ? "border-rose-400 bg-rose-50 text-rose-700"
                                  : sku.stock <= 15
                                    ? "border-amber-400 bg-amber-50 text-amber-900"
                                    : "border-slate-300 text-slate-900"
                              }`}
                            />
                          </td>
                          <td data-label="快捷操作">
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  koperasiStore.updateInventoryStock(
                                    sku.id,
                                    sku.stock + 50
                                  )
                                }
                                className="rounded bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                              >
                                +50
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  koperasiStore.updateInventoryStock(sku.id, 0)
                                }
                                className="rounded bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                              >
                                清0
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  koperasiStore.toggleSkuActive(
                                    sku.id,
                                    !sku.active
                                  )
                                }
                                className={`rounded px-2 py-1 text-[11px] font-bold ${
                                  sku.active
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {sku.active ? "上架中" : "已下架"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Settings & Zero-Server Forgot Password SOP */}
            <div className="grid gap-5 md:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-teal-700" />
                  <h2 className="text-base font-bold text-slate-900">
                    客服处理「家长忘记密码」SOP（零服务器 3 秒解决）
                  </h2>
                </div>
                <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  <li>
                    家长点击登录页「WhatsApp 联系客服」并报上手机号（如 <code>0123456789</code>）。
                  </li>
                  <li>
                    管理员打开 <strong>Firebase Console → Authentication → Users</strong>，搜索{" "}
                    <code>60123456789@parent.smkap.local</code>，点右侧菜单 <strong>Delete account</strong>。
                  </li>
                  <li>
                    通知家长回到网页，切到「首次注册」用同手机号设置新密码即可登录——<strong>因为系统按标准化手机号归属订单，他之前所有排队单会自动无缝找回，一单不丢！</strong>
                  </li>
                </ol>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-teal-700" />
                  <h2 className="text-base font-bold text-slate-900">
                    营业开关与首页公告
                  </h2>
                </div>

                <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      暂停家长线上提交新订单
                    </div>
                    <div className="text-xs text-slate-500">
                      开启后家长仍可查单，员工仍可代客下单与打包
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.ordersPaused}
                    onChange={(e) =>
                      koperasiStore.updateInventorySettings({
                        ordersPaused: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-rose-600"
                  />
                </label>

                <div>
                  <label
                    htmlFor="banner-zh"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    首页公告（中文）
                  </label>
                  <textarea
                    id="banner-zh"
                    rows={2}
                    value={bannerZh}
                    onChange={(e) => setBannerZh(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor="banner-ms"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Pengumuman Laman Utama (BM)
                  </label>
                  <textarea
                    id="banner-ms"
                    rows={2}
                    value={bannerMs}
                    onChange={(e) => setBannerMs(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await koperasiStore.updateInventorySettings({
                        bannerZh,
                        bannerMs,
                      });
                      setSettingsSaved(true);
                      setTimeout(() => setSettingsSaved(false), 2500);
                    }}
                    className="min-h-10 rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white hover:bg-teal-900"
                  >
                    保存公告
                  </button>
                  {settingsSaved && (
                    <span className="text-xs font-semibold text-emerald-700">
                      ✅ 已保存
                    </span>
                  )}

                  {IS_DEMO_MODE && koperasiStore.resetDemoData && (
                    <button
                      type="button"
                      onClick={() => {
                        koperasiStore.resetDemoData?.();
                        window.location.reload();
                      }}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>重置本地演示数据</span>
                    </button>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`确认取消订单 ${cancelTarget?.queueCode || ""}？`}
        message={
          cancelTarget?.status === "pending"
            ? "该单尚未打包（Pending），取消后库存将立即退回可售池。"
            : "该单已接单/已包好！取消后将自动进入「待拆包归库」清单，需从 Pallet 抽回拆包点击确认后才恢复库存。"
        }
        cancelLabel="暂不取消"
        confirmLabel="确认取消订单"
        destructive
        busy={Boolean(busyOrderId)}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleStaffCancel}
      />

      <ThermalReceipt80mm
        order={printOrder}
        koperasiName={settings.koperasiName}
      />
    </>
  );
}
