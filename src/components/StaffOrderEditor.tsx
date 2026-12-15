"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Minus, Plus, Printer, Save } from "lucide-react";
import { ADJUST_REASON_LABELS } from "@/lib/i18n";
import { koperasiStore, type StaffAdjustItemPayload } from "@/lib/store";
import {
  InsufficientStockError,
  type AdjustReason,
  type Order,
} from "@/lib/types";
import { useApp } from "./AppProvider";

interface StaffOrderEditorProps {
  order: Order;
  onSaved: (updated: Order) => void;
  onPrint: (order: Order) => void;
}

interface DraftLine {
  parcelId: string;
  skuId: string;
  orderedQty: number;
  originalPackedQty: number;
  newPackedQty: number;
  unitPrice: number;
  reason: AdjustReason;
  zeroOutStock: boolean;
}

export function StaffOrderEditor({
  order,
  onSaved,
  onPrint,
}: StaffOrderEditorProps) {
  const { skuMap } = useApp();

  const [lines, setLines] = useState<Record<string, DraftLine>>(() => {
    const map: Record<string, DraftLine> = {};
    for (const p of order.parcels) {
      for (const it of p.items) {
        const key = `${p.id}::${it.skuId}`;
        map[key] = {
          parcelId: p.id,
          skuId: it.skuId,
          orderedQty: it.orderedQty,
          originalPackedQty: it.packedQty,
          newPackedQty: it.packedQty,
          unitPrice: it.unitPrice,
          reason: it.reason ?? "",
          zeroOutStock: false,
        };
      }
    }
    return map;
  });

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const previewTotal = useMemo(() => {
    let sum = 0;
    for (const line of Object.values(lines)) {
      sum += line.newPackedQty * line.unitPrice;
    }
    return Math.round(sum * 100) / 100;
  }, [lines]);

  const hasDirtyChanges = useMemo(() => {
    return Object.values(lines).some(
      (l) => l.newPackedQty !== l.originalPackedQty
    );
  }, [lines]);

  const patchLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
    setErrorMsg(null);
    setSavedToast(false);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    const adjustments: StaffAdjustItemPayload[] = Object.values(lines)
      .filter(
        (l) =>
          l.newPackedQty !== l.originalPackedQty ||
          (l.newPackedQty !== l.orderedQty && l.reason)
      )
      .map((l) => ({
        parcelId: l.parcelId,
        skuId: l.skuId,
        newPackedQty: l.newPackedQty,
        reason:
          l.newPackedQty < l.orderedQty && !l.reason
            ? "out_of_stock"
            : l.reason,
        zeroOutStock: l.reason === "out_of_stock" && l.zeroOutStock,
      }));

    if (adjustments.length === 0) return;

    setSaving(true);
    try {
      const updated = await koperasiStore.staffAdjustOrderItems({
        orderId: order.id,
        adjustments,
      });
      // Sync originalPackedQty to saved values
      setLines((prev) => {
        const next = { ...prev };
        for (const p of updated.parcels) {
          for (const it of p.items) {
            const key = `${p.id}::${it.skuId}`;
            if (next[key]) {
              next[key] = {
                ...next[key],
                originalPackedQty: it.packedQty,
                newPackedQty: it.packedQty,
                reason: it.reason ?? "",
                zeroOutStock: false,
              };
            }
          }
        }
        return next;
      });
      setSavedToast(true);
      onSaved(updated);
    } catch (err: unknown) {
      if (err instanceof InsufficientStockError) {
        setErrorMsg(
          `库存不足，无法增加数量：` +
            err.shortages
              .map((s) => `${s.nameZh} (仅剩 ${s.available})`)
              .join("、")
        );
      } else {
        setErrorMsg(
          `保存失败：${err instanceof Error ? err.message : "请重试"}`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800">
          📦 展开核对与实包改数（以员工实包数量为准，自动重算总价并同步家长页）
        </div>
        <div className="text-sm font-black text-teal-900">
          实包重算总额：RM {previewTotal.toFixed(2)}
        </div>
      </div>

      {order.parcels.map((parcel, idx) => (
        <div
          key={parcel.id}
          className="rounded-xl border border-slate-200 bg-white p-3"
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5 text-xs font-bold text-slate-900">
            <span>
              BEG {idx + 1}/{order.parcels.length} · {parcel.childName} (
              {parcel.formLevel}
              {parcel.className ? ` ${parcel.className}` : ""})
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {parcel.items.map((item) => {
              const key = `${parcel.id}::${item.skuId}`;
              const draft = lines[key];
              if (!draft) return null;
              const liveSku = skuMap.get(item.skuId);
              const reduced = draft.newPackedQty < draft.orderedQty;
              const modified = draft.newPackedQty !== draft.originalPackedQty;

              return (
                <div key={key} className="py-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold text-slate-900">
                        {item.nameZh}{" "}
                        <span className="font-normal text-slate-500">
                          ({item.nameMs})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        RM {item.unitPrice.toFixed(2)} · 原订{" "}
                        <strong>{item.orderedQty}</strong> · 系统当前余库{" "}
                        <strong>{liveSku?.stock ?? "-"}</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          patchLine(key, {
                            newPackedQty: Math.max(0, draft.newPackedQty - 1),
                            reason: draft.reason || "out_of_stock",
                          })
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
                        aria-label="减少实包数量"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={draft.newPackedQty}
                        onChange={(e) => {
                          const val = Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0)
                          );
                          patchLine(key, {
                            newPackedQty: val,
                            reason:
                              val < draft.orderedQty
                                ? draft.reason || "out_of_stock"
                                : "",
                          });
                        }}
                        className={`h-8 w-12 rounded-lg border text-center text-xs font-bold ${
                          modified
                            ? "border-amber-400 bg-amber-50 text-amber-950"
                            : "border-slate-300 bg-white text-slate-900"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          patchLine(key, {
                            newPackedQty: draft.newPackedQty + 1,
                          })
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
                        aria-label="增加实包数量"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          patchLine(key, {
                            newPackedQty: 0,
                            reason: "out_of_stock",
                          })
                        }
                        className="h-8 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        无货(0)
                      </button>
                    </div>
                  </div>

                  {/* Reason Selector when packedQty < orderedQty */}
                  {reduced && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50/90 px-2.5 py-1.5 text-[11px]">
                      <span className="font-semibold text-amber-900">原因：</span>
                      {(
                        ["out_of_stock", "quota_limit", "customer_request"] as const
                      ).map((reasonCode) => (
                        <button
                          key={reasonCode}
                          type="button"
                          onClick={() =>
                            patchLine(key, { reason: reasonCode })
                          }
                          className={`rounded-md px-2 py-0.5 font-semibold border ${
                            (draft.reason || "out_of_stock") === reasonCode
                              ? "border-amber-600 bg-amber-600 text-white"
                              : "border-amber-200 bg-white text-amber-900"
                          }`}
                        >
                          {ADJUST_REASON_LABELS[reasonCode].zh}
                        </button>
                      ))}

                      {(draft.reason || "out_of_stock") === "out_of_stock" && (
                        <label className="ml-auto flex items-center gap-1 font-semibold text-rose-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.zeroOutStock}
                            onChange={(e) =>
                              patchLine(key, { zeroOutStock: e.target.checked })
                            }
                            className="accent-rose-600"
                          />
                          <span>同时清零该书库存(阻止后续下单)</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {savedToast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          ✅ 已按实包数量更新总价与库存，家长页面已同步！建议点击右侧补打最新 80mm 小票。
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onPrint(order)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          <span>补打 80mm 小票</span>
        </button>

        <button
          type="button"
          disabled={!hasDirtyChanges || saving}
          onClick={handleSave}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white hover:bg-teal-900 disabled:opacity-45"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? "保存中..." : "保存实包修改"}</span>
        </button>
      </div>
    </div>
  );
}
