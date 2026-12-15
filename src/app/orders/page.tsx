"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Package,
  RefreshCw,
  ShoppingBag,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PhoneAuthCard } from "@/components/PhoneAuthCard";
import { ADJUST_REASON_LABELS, STATUS_LABELS, t } from "@/lib/i18n";
import { koperasiStore } from "@/lib/store";
import type { Order } from "@/lib/types";

function ParentOrdersContent() {
  const { lang, user, authLoading, queueState, refreshInventoryAndCatalog } =
    useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const text = t(lang);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!user || user.role !== "parent") return;
    setLoadingOrders(true);
    setLoadError(null);
    try {
      const list = await koperasiStore.getParentOrders(user.email);
      setOrders(list);
      refreshInventoryAndCatalog().catch(() => {});
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load orders"
      );
    } finally {
      setLoadingOrders(false);
    }
  }, [user, refreshInventoryAndCatalog]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <PhoneAuthCard />;
  }

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await koperasiStore.cancelOrder({
        orderId: cancelTarget.id,
        cancelledBy: "parent",
        reason: "Parent self-cancelled",
      });
      setCancelTarget(null);
      await loadOrders();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-3 py-5 sm:px-6 sm:py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{text.myOrders}</h1>
          <p className="text-xs text-slate-500">
            {lang === "zh"
              ? "包好后会发送 WhatsApp 通知，也可点击「刷新进度」随时查看最新打包状态与实包明细"
              : "Tekan 'Muat Semula' untuk semak status bungkusan & butiran terkini"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loadingOrders}
            onClick={loadOrders}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingOrders ? "animate-spin" : ""}`}
            />
            <span>{lang === "zh" ? "刷新进度" : "Muat Semula"}</span>
          </button>

          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white hover:bg-teal-900"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{text.newOrder}</span>
          </Link>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          ❌ {loadError}
        </div>
      )}

      {orders.length === 0 && !loadingOrders && !loadError ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <Package className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            {text.noOrdersYet}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-900"
          >
            {text.goOrder}
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const statusMeta = STATUS_LABELS[order.status];
            const aheadCount =
              order.status === "pending"
                ? queueState.pendingNumbers.filter((n) => n < order.queueNumber)
                    .length
                : 0;
            const isHighlighted = highlightId === order.id;

            return (
              <article
                key={order.id}
                className={`rounded-2xl border bg-white shadow-sm overflow-hidden ${
                  isHighlighted
                    ? "border-teal-500 ring-2 ring-teal-500/20"
                    : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-5">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-teal-900 px-3.5 py-2 text-center text-white shadow-xs">
                      <div className="text-[10px] uppercase tracking-wider text-teal-200">
                        {lang === "zh" ? "提取编号" : "GILIRAN"}
                      </div>
                      <div className="text-2xl font-black tracking-tight leading-none">
                        {order.queueCode}
                      </div>
                    </div>

                    <div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
                      >
                        {lang === "zh" ? statusMeta.zh : statusMeta.ms}
                      </span>
                      <div className="mt-1 text-xs text-slate-500">
                        {order.parcels.length}{" "}
                        {lang === "zh" ? "个孩子包裹" : "beg anak"} ·{" "}
                        {new Date(order.createdAt).toLocaleString()}
                      </div>
                      {order.status === "pending" && (
                        <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            {text.queueAhead} {aheadCount} {text.queueAheadUnit}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs text-slate-500">
                      {order.hasAdjustments
                        ? lang === "zh"
                          ? "实包应付总额"
                          : "Jumlah Sebenar"
                        : text.grandTotal}
                    </div>
                    <div className="text-xl font-black text-teal-900">
                      RM {order.totalPacked.toFixed(2)}
                    </div>
                    {order.hasAdjustments && (
                      <div className="text-xs text-slate-400 line-through">
                        {text.orderedShort}: RM {order.totalOrdered.toFixed(2)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-4 sm:p-5">
                  {order.status === "ready" && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-950">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      <div>
                        <div>{text.readyPickupNote}</div>
                        <div className="mt-1 text-xs font-bold text-emerald-800">
                          {order.queueCode} · {order.parcels.length}{" "}
                          {lang === "zh" ? "包" : "beg"} · RM{" "}
                          {order.totalPacked.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  )}

                  {order.hasAdjustments && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <span>{text.adjustedBanner}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    {order.parcels.map((parcel, pIdx) => {
                      const parcelPackedSum = parcel.items.reduce(
                        (s, it) => s + it.unitPrice * it.packedQty,
                        0
                      );
                      return (
                        <div
                          key={parcel.id}
                          className="rounded-xl border border-slate-200 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <div className="text-sm font-bold text-slate-900">
                              BEG {pIdx + 1}/{order.parcels.length} ·{" "}
                              {parcel.childName}
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">
                                {parcel.formLevel}
                                {parcel.className ? ` · ${parcel.className}` : ""}
                              </span>
                            </div>
                            <span className="text-sm font-bold text-teal-800">
                              RM {parcelPackedSum.toFixed(2)}
                            </span>
                          </div>

                          <ul className="mt-2 divide-y divide-slate-100 text-xs">
                            {parcel.items.map((item) => {
                              const changed = item.packedQty !== item.orderedQty;
                              const zeroed = item.packedQty === 0;
                              const reasonInfo =
                                item.reason &&
                                item.reason in ADJUST_REASON_LABELS
                                  ? ADJUST_REASON_LABELS[
                                      item.reason as keyof typeof ADJUST_REASON_LABELS
                                    ]
                                  : null;

                              return (
                                <li
                                  key={`${parcel.id}-${item.skuId}`}
                                  className={`flex flex-wrap items-center justify-between gap-2 py-2 ${
                                    zeroed ? "bg-rose-50/70 -mx-2 px-2 rounded" : ""
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <span
                                      className={`font-medium ${
                                        zeroed
                                          ? "line-through text-slate-400"
                                          : "text-slate-800"
                                      }`}
                                    >
                                      [{item.skuId}]{" "}
                                      {lang === "zh"
                                        ? `${item.nameZh} (${item.nameMs})`
                                        : item.nameMs}
                                    </span>

                                    {changed && (
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] text-slate-400 line-through">
                                          {text.orderedShort} {item.orderedQty}
                                        </span>
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                            zeroed
                                              ? "bg-rose-100 text-rose-700"
                                              : "bg-amber-100 text-amber-800"
                                          }`}
                                        >
                                          {zeroed
                                            ? `${text.notPacked} (0)`
                                            : `${text.packedShort} ${item.packedQty}`}
                                        </span>
                                        {reasonInfo && (
                                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                            {lang === "zh"
                                              ? reasonInfo.zh
                                              : reasonInfo.ms}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <div className="shrink-0 text-right">
                                    <div className="font-semibold text-slate-900">
                                      {item.packedQty}x · RM{" "}
                                      {(item.unitPrice * item.packedQty).toFixed(
                                        2
                                      )}
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>

                  {(order.status === "pending" ||
                    order.status === "accepted" ||
                    order.status === "ready") && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="text-xs text-slate-500">
                        {order.status === "pending"
                          ? lang === "zh"
                            ? "接单前可随时修改或取消"
                            : "Boleh diubah atau dibatalkan sebelum dibungkus"
                          : lang === "zh"
                            ? "已接单锁定，不可修改；如需更改请取消后重新下单排号"
                            : "Sudah dikunci; sila batalkan dan pesan semula jika perlu ubah"}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {order.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => router.push(`/?edit=${order.id}`)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>{text.editOrder}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCancelTarget(order)}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{text.cancelOrder}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`${text.cancelWarningTitle} (${cancelTarget?.queueCode || ""})`}
        message={
          cancelTarget?.status === "pending"
            ? text.cancelWarningPending
            : text.cancelWarningPacked
        }
        cancelLabel={text.keepOrder}
        confirmLabel={text.confirmCancel}
        destructive
        busy={cancelling}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}

export default function ParentOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <ParentOrdersContent />
    </Suspense>
  );
}
