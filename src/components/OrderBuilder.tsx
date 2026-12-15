"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  Minus,
  PackagePlus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  aggregateOrderSkuMap,
  buildLineItemFromSku,
  calcComponentsTotal,
  computeOrderTotals,
  FORM_LEVELS,
  FORM_RULES,
  getBundleAvailability,
  resolveAssetUrl,
} from "@/lib/catalog";
import { t } from "@/lib/i18n";
import {
  digitsOnly,
  phoneToSyntheticEmail,
  validateMalaysiaPhone,
} from "@/lib/phone";
import { koperasiStore } from "@/lib/store";
import {
  InsufficientStockError,
  OrderLockedError,
  type ChildParcel,
  type FormLevel,
  type Order,
  type OrderLineItem,
  type SkuItem,
  type StockShortage,
} from "@/lib/types";
import { useApp } from "./AppProvider";

interface ChildDraft {
  id: string;
  childName: string;
  className: string;
  formLevel: FormLevel;
  includeSetA: boolean;
  includeSetB: boolean;
  selectedOptions: string[];
  customQtyA: Record<string, number>;
  customQtyB: Record<string, number>;
  expandedSetA: boolean;
  expandedSetB: boolean;
}

function makeDefaultCustomA(level: FormLevel): Record<string, number> {
  const rule = FORM_RULES[level];
  const map: Record<string, number> = {};
  for (const c of rule.setA) map[c.skuId] = c.qty;
  return map;
}

function createEmptyChild(level: FormLevel = "F1"): ChildDraft {
  return {
    id: `child_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    childName: "",
    className: "",
    formLevel: level,
    includeSetA: true,
    includeSetB: true,
    selectedOptions: [],
    customQtyA:
      level === "F4" || level === "F5" ? makeDefaultCustomA(level) : {},
    customQtyB: {},
    expandedSetA: false,
    expandedSetB: false,
  };
}

function draftFromExistingParcel(parcel: ChildParcel): ChildDraft {
  const rule = FORM_RULES[parcel.formLevel];
  const selectedOptions: string[] = [];
  const customQtyA: Record<string, number> =
    rule.mode === "custom"
      ? Object.fromEntries(rule.setA.map((c) => [c.skuId, 0]))
      : {};
  const customQtyB: Record<string, number> = {};

  for (const item of parcel.items) {
    if (item.group === "option") selectedOptions.push(item.skuId);
    if (item.group === "custom_a") customQtyA[item.skuId] = item.orderedQty;
    if (item.group === "custom_b") customQtyB[item.skuId] = item.orderedQty;
  }

  return {
    id: parcel.id,
    childName: parcel.childName,
    className: parcel.className,
    formLevel: parcel.formLevel,
    includeSetA:
      parcel.includeSetA ?? parcel.items.some((i) => i.group === "set_a"),
    includeSetB:
      parcel.includeSetB ?? parcel.items.some((i) => i.group === "set_b"),
    selectedOptions,
    customQtyA,
    customQtyB,
    expandedSetA: false,
    expandedSetB: false,
  };
}

function buildParcelFromDraft(
  draft: ChildDraft,
  skuMap: Map<string, SkuItem>
): ChildParcel {
  const rule = FORM_RULES[draft.formLevel];
  const items: OrderLineItem[] = [];

  if (rule.mode === "fixed_ab") {
    for (const c of rule.setA) {
      const sku = skuMap.get(c.skuId);
      if (sku && sku.active) items.push(buildLineItemFromSku(sku, c.qty, "set_a"));
    }
    for (const c of rule.setB) {
      const sku = skuMap.get(c.skuId);
      if (sku && sku.active) items.push(buildLineItemFromSku(sku, c.qty, "set_b"));
    }
    for (const optId of draft.selectedOptions) {
      const sku = skuMap.get(optId);
      if (sku && sku.active) items.push(buildLineItemFromSku(sku, 1, "option"));
    }
  } else if (rule.mode === "split_ab") {
    if (draft.includeSetA) {
      for (const c of rule.setA) {
        const sku = skuMap.get(c.skuId);
        if (sku && sku.active) items.push(buildLineItemFromSku(sku, c.qty, "set_a"));
      }
    }
    if (draft.includeSetB) {
      for (const c of rule.setB) {
        const sku = skuMap.get(c.skuId);
        if (sku && sku.active) items.push(buildLineItemFromSku(sku, c.qty, "set_b"));
      }
    }
    for (const optId of draft.selectedOptions) {
      const sku = skuMap.get(optId);
      if (sku && sku.active) items.push(buildLineItemFromSku(sku, 1, "option"));
    }
  } else {
    for (const c of rule.setA) {
      const qty = Math.max(0, Math.floor(draft.customQtyA[c.skuId] ?? 0));
      const sku = skuMap.get(c.skuId);
      if (sku && sku.active && qty > 0) {
        items.push(buildLineItemFromSku(sku, qty, "custom_a"));
      }
    }
    for (const modId of rule.customModulIds ?? []) {
      const qty = Math.max(0, Math.floor(draft.customQtyB[modId] ?? 0));
      const sku = skuMap.get(modId);
      if (sku && sku.active && qty > 0) {
        items.push(buildLineItemFromSku(sku, qty, "custom_b"));
      }
    }
  }

  return {
    id: draft.id,
    childName: draft.childName.trim(),
    className: draft.className.trim(),
    formLevel: draft.formLevel,
    includeSetA: rule.mode === "fixed_ab" ? true : draft.includeSetA,
    includeSetB:
      rule.mode === "fixed_ab" ? rule.setB.length > 0 : draft.includeSetB,
    items,
  };
}

interface OrderBuilderProps {
  existingOrder?: Order | null;
  walkInMode?: boolean;
  onSuccess: (order: Order) => void;
  onCancelEdit?: () => void;
}

export function OrderBuilder({
  existingOrder = null,
  walkInMode = false,
  onSuccess,
  onCancelEdit,
}: OrderBuilderProps) {
  const { lang, user, skuMap, settings, refreshInventoryAndCatalog } = useApp();
  const text = t(lang);

  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [refreshingStock, setRefreshingStock] = useState(false);

  const [children, setChildren] = useState<ChildDraft[]>(() =>
    existingOrder
      ? existingOrder.parcels.map(draftFromExistingParcel)
      : [createEmptyChild("F1")]
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shortages, setShortages] = useState<StockShortage[]>([]);

  const existingHeldMap = useMemo(
    () =>
      existingOrder
        ? aggregateOrderSkuMap(existingOrder.parcels, "orderedQty")
        : new Map<string, number>(),
    [existingOrder]
  );

  const effectiveSkuMap = useMemo(() => {
    if (!existingOrder) return skuMap;
    const adjusted = new Map<string, SkuItem>();
    for (const [id, sku] of skuMap.entries()) {
      const held = existingHeldMap.get(id) ?? 0;
      adjusted.set(id, { ...sku, stock: sku.stock + held });
    }
    return adjusted;
  }, [skuMap, existingOrder, existingHeldMap]);

  const builtParcels = useMemo(
    () => children.map((c) => buildParcelFromDraft(c, effectiveSkuMap)),
    [children, effectiveSkuMap]
  );

  const orderTotals = useMemo(
    () => computeOrderTotals(builtParcels),
    [builtParcels]
  );

  const familySkuDemand = useMemo(
    () => aggregateOrderSkuMap(builtParcels, "orderedQty"),
    [builtParcels]
  );

  const liveClientShortages = useMemo(() => {
    const list: StockShortage[] = [];
    for (const [skuId, req] of familySkuDemand.entries()) {
      const sku = effectiveSkuMap.get(skuId);
      const avail = sku && sku.active ? sku.stock : 0;
      if (avail < req) {
        list.push({
          skuId,
          nameMs: sku?.nameMs ?? skuId,
          nameZh: sku?.nameZh ?? skuId,
          requested: req,
          available: avail,
        });
      }
    }
    return list;
  }, [familySkuDemand, effectiveSkuMap]);

  const updateChild = (id: string, patch: Partial<ChildDraft>) => {
    setChildren((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
    setFormError(null);
    setShortages([]);
  };

  const changeChildLevel = (id: string, nextLevel: FormLevel) => {
    setChildren((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              formLevel: nextLevel,
              includeSetA: true,
              includeSetB: true,
              selectedOptions: [],
              customQtyA:
                nextLevel === "F4" || nextLevel === "F5"
                  ? makeDefaultCustomA(nextLevel)
                  : {},
              customQtyB: {},
            }
          : c
      )
    );
    setFormError(null);
    setShortages([]);
  };

  const toggleOption = (childId: string, skuId: string) => {
    setChildren((prev) =>
      prev.map((c) => {
        if (c.id !== childId) return c;
        const exists = c.selectedOptions.includes(skuId);
        return {
          ...c,
          selectedOptions: exists
            ? c.selectedOptions.filter((id) => id !== skuId)
            : [...c.selectedOptions, skuId],
        };
      })
    );
    setShortages([]);
  };

  const toggleCustomB = (childId: string, skuId: string) => {
    setChildren((prev) =>
      prev.map((c) => {
        if (c.id !== childId) return c;
        const curr = c.customQtyB[skuId] ?? 0;
        return {
          ...c,
          customQtyB: {
            ...c.customQtyB,
            [skuId]: curr > 0 ? 0 : 1,
          },
        };
      })
    );
    setShortages([]);
  };

  const setCustomQtyB = (childId: string, skuId: string, qty: number) => {
    setChildren((prev) =>
      prev.map((c) =>
        c.id === childId
          ? {
              ...c,
              customQtyB: {
                ...c.customQtyB,
                [skuId]: Math.max(0, Math.min(50, Math.floor(qty))),
              },
            }
          : c
      )
    );
    setShortages([]);
  };

  const setCustomQtyA = (childId: string, skuId: string, qty: number) => {
    setChildren((prev) =>
      prev.map((c) =>
        c.id === childId
          ? {
              ...c,
              customQtyA: {
                ...c.customQtyA,
                [skuId]: Math.max(0, Math.min(50, Math.floor(qty))),
              },
            }
          : c
      )
    );
    setShortages([]);
  };

  const handleManualRefresh = async () => {
    setRefreshingStock(true);
    try {
      await refreshInventoryAndCatalog();
    } finally {
      setRefreshingStock(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setShortages([]);

    if (!walkInMode && !existingOrder && settings.ordersPaused) {
      setFormError(text.ordersPausedBanner);
      return;
    }

    if (walkInMode) {
      if (!walkInName.trim()) {
        setFormError("请填写家长姓名 / Sila masukkan nama ibu bapa");
        return;
      }
      if (!validateMalaysiaPhone(walkInPhone).valid) {
        setFormError(text.phoneError);
        return;
      }
    }

    for (let i = 0; i < children.length; i++) {
      const c = children[i];
      const rule = FORM_RULES[c.formLevel];
      if (!c.childName.trim()) {
        setFormError(
          lang === "zh"
            ? `请填写第 ${i + 1} 个包裹的孩子姓名`
            : `Sila isi nama anak untuk Beg ${i + 1}`
        );
        return;
      }
      if (rule.mode === "split_ab" && !c.includeSetA && !c.includeSetB) {
        setFormError(`${c.childName}: ${text.splitRequiredHint}`);
        return;
      }
      if (builtParcels[i].items.length === 0) {
        setFormError(
          lang === "zh"
            ? `${c.childName} 的包裹尚未选择任何书籍或簿子`
            : `Beg ${c.childName} belum memilih sebarang buku`
        );
        return;
      }
    }

    if (liveClientShortages.length > 0) {
      setShortages(liveClientShortages);
      return;
    }

    setSubmitting(true);
    try {
      let result: Order;
      if (existingOrder) {
        result = await koperasiStore.editPendingOrder({
          orderId: existingOrder.id,
          parcels: builtParcels,
        });
      } else {
        const phoneCheck = walkInMode
          ? validateMalaysiaPhone(walkInPhone)
          : null;
        const phone = walkInMode ? phoneCheck!.normalized : user!.phone || "";
        const email = walkInMode
          ? phoneToSyntheticEmail(phone)
          : user!.email;

        result = await koperasiStore.placeOrder({
          parentUid: walkInMode ? `walkin_${phone}` : user!.uid,
          parentEmail: email,
          parentName: walkInMode ? walkInName.trim() : user!.name,
          parentPhone: phone,
          parcels: builtParcels,
          source: walkInMode ? "walk_in" : "online",
        });
      }
      await refreshInventoryAndCatalog();
      onSuccess(result);
    } catch (err: unknown) {
      if (err instanceof InsufficientStockError) {
        // Race condition caught atomically! Refresh live inventory into UI while preserving filled form!
        setShortages(err.shortages);
        await refreshInventoryAndCatalog();
      } else if (err instanceof OrderLockedError) {
        setFormError(
          lang === "zh"
            ? "此订单已由员工接单开始打包，已锁定不可修改。如需更改请返回「我的订单」取消后重新下单。"
            : "Pesanan ini telah mula dibungkus dan tidak boleh diubah. Sila batal dan buat pesanan baharu."
        );
      } else if (err instanceof Error && err.message === "ORDERS_PAUSED") {
        setFormError(text.ordersPausedBanner);
      } else {
        setFormError(
          lang === "zh"
            ? `提交失败：${err instanceof Error ? err.message : "请重试"}`
            : `Gagal menghantar pesanan: ${err instanceof Error ? err.message : "Sila cuba lagi"}`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pausedBlocked = !walkInMode && !existingOrder && settings.ordersPaused;

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-28">
      {pausedBlocked && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
          ⚠️ {text.ordersPausedBanner}
        </div>
      )}

      {walkInMode && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 sm:p-5">
          <h2 className="text-sm font-bold text-teal-950">
            代客下单（不会用手机的家长）· Walk-in Order
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="walkin-name"
                className="block text-xs font-semibold text-slate-700"
              >
                {text.nameLabel} *
              </label>
              <input
                id="walkin-name"
                type="text"
                required
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder={text.namePlaceholder}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="walkin-phone"
                className="block text-xs font-semibold text-slate-700"
              >
                {text.phoneLabel} *
              </label>
              <input
                id="walkin-phone"
                type="tel"
                inputMode="numeric"
                required
                value={walkInPhone}
                onChange={(e) => setWalkInPhone(digitsOnly(e.target.value))}
                placeholder="0121234567"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* Fixed-Set Notice + Stock Refresh Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs text-sky-950 leading-relaxed">
        <div className="flex items-start gap-2 flex-1 min-w-[220px]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <span>{text.fixedNotice}</span>
        </div>
        <button
          type="button"
          disabled={refreshingStock}
          onClick={handleManualRefresh}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshingStock ? "animate-spin" : ""}`}
          />
          <span>{lang === "zh" ? "刷新库存" : "Semak Stok"}</span>
        </button>
      </div>

      {/* Atomic Insufficient Stock Alert */}
      {(shortages.length > 0 || liveClientShortages.length > 0) && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-4 text-rose-950 shadow-sm"
        >
          <div className="flex items-center gap-2 font-bold text-rose-800">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>{text.stockErrorTitle}</span>
          </div>
          <p className="mt-1 text-xs text-rose-800">{text.stockErrorHint}</p>
          <ul className="mt-2.5 space-y-1.5 text-sm">
            {(shortages.length > 0 ? shortages : liveClientShortages).map(
              (s) => (
                <li
                  key={s.skuId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/90 px-3 py-2 border border-rose-200"
                >
                  <span className="font-semibold">
                    [{s.skuId}]{" "}
                    {lang === "zh" ? `${s.nameZh} (${s.nameMs})` : s.nameMs}
                  </span>
                  <span className="font-bold text-rose-700">
                    {lang === "zh"
                      ? `需 ${s.requested} 本 · 仅剩 ${s.available} 本`
                      : `Perlu ${s.requested} · Stok tinggal ${s.available}`}
                  </span>
                </li>
              )
            )}
          </ul>
        </div>
      )}

      {/* Child Parcel Cards */}
      {children.map((child, idx) => {
        const rule = FORM_RULES[child.formLevel];
        const parcel = builtParcels[idx];
        const parcelTotal = parcel.items.reduce(
          (sum, it) => sum + it.unitPrice * it.orderedQty,
          0
        );
        const setAPrice = calcComponentsTotal(rule.setA, effectiveSkuMap);
        const setBPrice = calcComponentsTotal(rule.setB, effectiveSkuMap);
        const setAAvail = getBundleAvailability(rule.setA, effectiveSkuMap);
        const setBAvail = getBundleAvailability(rule.setB, effectiveSkuMap);

        return (
          <section
            key={child.id}
            className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-800 text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                  {lang === "zh"
                    ? `孩子包裹 #${idx + 1}`
                    : `Beg Anak #${idx + 1}`}
                  {child.childName.trim() ? ` · ${child.childName.trim()}` : ""}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-teal-800">
                  RM {parcelTotal.toFixed(2)}
                </span>
                {children.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setChildren((prev) =>
                        prev.filter((item) => item.id !== child.id)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{text.removeChild}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 space-y-5 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`child-name-${child.id}`}
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {text.childNameLabel} *
                  </label>
                  <input
                    id={`child-name-${child.id}`}
                    type="text"
                    required
                    value={child.childName}
                    onChange={(e) =>
                      updateChild(child.id, { childName: e.target.value })
                    }
                    placeholder={text.childNamePlaceholder}
                    className="field-input mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`child-class-${child.id}`}
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {text.childClassLabel}
                  </label>
                  <input
                    id={`child-class-${child.id}`}
                    type="text"
                    value={child.className}
                    onChange={(e) =>
                      updateChild(child.id, { className: e.target.value })
                    }
                    placeholder="1 Amanah / 4SM"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              {/* Form Level Selector */}
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  {text.formLevelLabel} *
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {FORM_LEVELS.map((lvl) => {
                    const active = child.formLevel === lvl;
                    const cfg = FORM_RULES[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => changeChildLevel(child.id, lvl)}
                        className={`min-h-11 rounded-xl border px-2 py-2 text-center text-xs font-bold transition ${
                          active
                            ? "border-teal-700 bg-teal-800 text-white shadow-xs"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300 hover:bg-teal-50/40"
                        }`}
                      >
                        <div>{lvl}</div>
                        <div
                          className={`text-[10px] font-normal ${
                            active ? "text-teal-100" : "text-slate-500"
                          }`}
                        >
                          {lang === "zh"
                            ? cfg.labelZh.split(" ")[0]
                            : cfg.labelMs.split(" ")[0]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ====== MODE 1: KP & F1 FIXED A+B ====== */}
              {rule.mode === "fixed_ab" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-teal-950">
                          ✅{" "}
                          {rule.setB.length > 0 ? text.setABTitle : text.setATitle}
                        </div>
                        <div className="text-xs text-teal-800 mt-0.5">
                          {lang === "zh"
                            ? "固定整套打包（含 A 区练习簿实拍图预览）"
                            : "Set lengkap tetap (tidak berasingan)"}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-extrabold text-teal-900">
                          RM {(setAPrice + setBPrice).toFixed(2)}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateChild(child.id, {
                              expandedSetA: !child.expandedSetA,
                            })
                          }
                          className="mt-0.5 inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:underline"
                        >
                          <span>
                            {child.expandedSetA ? text.hideItems : text.viewItems}
                          </span>
                          {child.expandedSetA ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {(!setAAvail.available || !setBAvail.available) && (
                      <div className="mt-2 rounded-lg bg-rose-100 px-3 py-2 text-xs font-semibold text-rose-800">
                        ⚠️{" "}
                        {[...setAAvail.shortages, ...setBAvail.shortages]
                          .map(
                            (s) =>
                              `${lang === "zh" ? s.sku.nameZh : s.sku.nameMs} (${text.lowStock} ${s.sku.stock}/${s.needed})`
                          )
                          .join(" · ")}
                      </div>
                    )}

                    {/* Section A visual strip (only Section A has images!) */}
                    {child.expandedSetA && (
                      <div className="mt-3 space-y-3 border-t border-teal-200/80 pt-3 text-xs">
                        <div className="font-bold text-slate-700">
                          A. Buku Tulis (RM {setAPrice.toFixed(2)})
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {rule.setA.map((c) => {
                            const sku = effectiveSkuMap.get(c.skuId);
                            if (!sku) return null;
                            const imgSrc = resolveAssetUrl(sku.image);
                            return (
                              <div
                                key={c.skuId}
                                className="flex items-center gap-2.5 rounded-xl border border-teal-100 bg-white p-2"
                              >
                                {imgSrc && (
                                  <img
                                    src={imgSrc}
                                    alt={sku.nameMs}
                                    width={48}
                                    height={48}
                                    loading="lazy"
                                    className="h-12 w-12 shrink-0 rounded-lg object-cover border border-slate-200"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="font-semibold text-slate-900 truncate">
                                    {c.qty}x{" "}
                                    {lang === "zh" ? sku.nameZh : sku.nameMs}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    RM {(sku.price * c.qty).toFixed(2)} ·{" "}
                                    {text.inStock} {sku.stock}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {rule.setB.length > 0 && (
                          <>
                            <div className="pt-1 font-bold text-slate-700">
                              B. Modul Wajib (RM {setBPrice.toFixed(2)})
                            </div>
                            <ul className="space-y-1 text-slate-600">
                              {rule.setB.map((c) => {
                                const sku = effectiveSkuMap.get(c.skuId);
                                if (!sku) return null;
                                return (
                                  <li
                                    key={c.skuId}
                                    className="flex justify-between gap-2"
                                  >
                                    <span>
                                      1x{" "}
                                      {lang === "zh"
                                        ? `${sku.nameZh} (${sku.nameMs})`
                                        : sku.nameMs}
                                    </span>
                                    <span className="shrink-0 font-medium">
                                      RM {sku.price.toFixed(2)}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Option Cards WITH GitHub Images */}
                  <OptionList
                    title={text.optionsTitle}
                    optionIds={rule.options}
                    selectedIds={child.selectedOptions}
                    skuMap={effectiveSkuMap}
                    lang={lang}
                    onToggle={(skuId) => toggleOption(child.id, skuId)}
                  />
                </div>
              )}

              {/* ====== MODE 2: F2 & F3 SPLIT A / B ====== */}
              {rule.mode === "split_ab" && (
                <div className="space-y-4">
                  <p className="text-xs font-medium text-slate-600">
                    {text.splitRequiredHint}
                  </p>

                  {/* Set A Toggle Card */}
                  <div
                    className={`rounded-xl border p-3.5 transition ${
                      child.includeSetA
                        ? "border-teal-400 bg-teal-50/50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={child.includeSetA}
                          onChange={(e) =>
                            updateChild(child.id, {
                              includeSetA: e.target.checked,
                            })
                          }
                          className="h-5 w-5 rounded accent-teal-700"
                        />
                        <span className="text-sm font-bold text-slate-900">
                          {text.setATitle}
                        </span>
                      </label>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-teal-900">
                          RM {setAPrice.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateChild(child.id, {
                              expandedSetA: !child.expandedSetA,
                            })
                          }
                          className="text-xs font-semibold text-teal-700 hover:underline"
                        >
                          {child.expandedSetA ? text.hideItems : text.viewItems}
                        </button>
                      </div>
                    </div>
                    {!setAAvail.available && child.includeSetA && (
                      <div className="mt-2 rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-800">
                        ⚠️{" "}
                        {setAAvail.shortages
                          .map(
                            (s) =>
                              `${lang === "zh" ? s.sku.nameZh : s.sku.nameMs} (${text.lowStock} ${s.sku.stock}/${s.needed})`
                          )
                          .join(" · ")}
                      </div>
                    )}
                    {child.expandedSetA && (
                      <div className="mt-3 grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2 text-xs">
                        {rule.setA.map((c) => {
                          const sku = effectiveSkuMap.get(c.skuId);
                          if (!sku) return null;
                          const imgSrc = resolveAssetUrl(sku.image);
                          return (
                            <div
                              key={c.skuId}
                              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2"
                            >
                              {imgSrc && (
                                <img
                                  src={imgSrc}
                                  alt={sku.nameMs}
                                  width={44}
                                  height={44}
                                  loading="lazy"
                                  className="h-11 w-11 shrink-0 rounded-lg object-cover border border-slate-200"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-slate-900 truncate">
                                  {c.qty}x {lang === "zh" ? sku.nameZh : sku.nameMs}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  RM {(sku.price * c.qty).toFixed(2)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Set B Toggle Card */}
                  <div
                    className={`rounded-xl border p-3.5 transition ${
                      child.includeSetB
                        ? "border-teal-400 bg-teal-50/50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={child.includeSetB}
                          onChange={(e) =>
                            updateChild(child.id, {
                              includeSetB: e.target.checked,
                            })
                          }
                          className="h-5 w-5 rounded accent-teal-700"
                        />
                        <span className="text-sm font-bold text-slate-900">
                          {text.setBTitle}
                        </span>
                      </label>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-teal-900">
                          RM {setBPrice.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateChild(child.id, {
                              expandedSetB: !child.expandedSetB,
                            })
                          }
                          className="text-xs font-semibold text-teal-700 hover:underline"
                        >
                          {child.expandedSetB ? text.hideItems : text.viewItems}
                        </button>
                      </div>
                    </div>
                    {!setBAvail.available && child.includeSetB && (
                      <div className="mt-2 rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-800">
                        ⚠️{" "}
                        {setBAvail.shortages
                          .map(
                            (s) =>
                              `${lang === "zh" ? s.sku.nameZh : s.sku.nameMs} (${text.lowStock} ${s.sku.stock}/${s.needed})`
                          )
                          .join(" · ")}
                      </div>
                    )}
                    {child.expandedSetB && (
                      <ul className="mt-2.5 space-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
                        {rule.setB.map((c) => {
                          const sku = effectiveSkuMap.get(c.skuId);
                          if (!sku) return null;
                          return (
                            <li key={c.skuId} className="flex justify-between">
                              <span>
                                1x{" "}
                                {lang === "zh"
                                  ? `${sku.nameZh} (${sku.nameMs})`
                                  : sku.nameMs}
                              </span>
                              <span>RM {sku.price.toFixed(2)}</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* Option Cards WITH GitHub Images */}
                  <OptionList
                    title={text.optionsTitle}
                    optionIds={rule.options}
                    selectedIds={child.selectedOptions}
                    skuMap={effectiveSkuMap}
                    lang={lang}
                    onToggle={(skuId) => toggleOption(child.id, skuId)}
                  />
                </div>
              )}

              {/* ====== MODE 3: F4 & F5 FULL CUSTOM ====== */}
              {rule.mode === "custom" && (
                <div className="space-y-5">
                  {/* Section A Buku Tulis WITH GitHub Images */}
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-900">
                        {text.customATitle}
                      </h3>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateChild(child.id, {
                              customQtyA: makeDefaultCustomA(child.formLevel),
                            })
                          }
                          className="rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                        >
                          {text.fillSuggestedA}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateChild(child.id, {
                              customQtyA: Object.fromEntries(
                                rule.setA.map((c) => [c.skuId, 0])
                              ),
                            })
                          }
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                        >
                          {text.clearAllA}
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 divide-y divide-slate-100">
                      {rule.setA.map((c) => {
                        const sku = effectiveSkuMap.get(c.skuId);
                        if (!sku || !sku.active) return null;
                        const qty = child.customQtyA[c.skuId] ?? 0;
                        const out = sku.stock <= 0;
                        const imgSrc = resolveAssetUrl(sku.image);
                        return (
                          <div
                            key={c.skuId}
                            className="flex flex-wrap items-center justify-between gap-2.5 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {imgSrc && (
                                <img
                                  src={imgSrc}
                                  alt={sku.nameMs}
                                  width={48}
                                  height={48}
                                  loading="lazy"
                                  className="h-12 w-12 shrink-0 rounded-lg object-cover border border-slate-200"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-slate-900">
                                  {lang === "zh" ? sku.nameZh : sku.nameMs}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {lang === "zh" ? sku.nameMs : ""} · RM{" "}
                                  {sku.price.toFixed(2)} ·{" "}
                                  {out ? (
                                    <span className="font-bold text-rose-600">
                                      {text.outOfStock}
                                    </span>
                                  ) : (
                                    <span>
                                      {text.inStock} {sku.stock}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                disabled={qty <= 0}
                                onClick={() =>
                                  setCustomQtyA(child.id, c.skuId, qty - 1)
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={sku.stock}
                                value={qty}
                                onChange={(e) =>
                                  setCustomQtyA(
                                    child.id,
                                    c.skuId,
                                    Number(e.target.value)
                                  )
                                }
                                className="h-9 w-14 rounded-lg border border-slate-300 text-center text-sm font-bold text-slate-900"
                              />
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                disabled={out || qty >= sku.stock}
                                onClick={() =>
                                  setCustomQtyA(child.id, c.skuId, qty + 1)
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section B Modul Aktiviti (No images — clean text cards) */}
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-900">
                        {text.customBTitle}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          const commonIds = (rule.customModulIds ?? []).filter(
                            (id) => {
                              const sku = effectiveSkuMap.get(id);
                              return (
                                sku &&
                                sku.active &&
                                sku.stock > 0 &&
                                sku.classHint === "Semua Kelas" &&
                                !sku.noteMs
                              );
                            }
                          );
                          const nextB = { ...child.customQtyB };
                          for (const id of commonIds) {
                            if ((nextB[id] ?? 0) === 0) nextB[id] = 1;
                          }
                          updateChild(child.id, { customQtyB: nextB });
                        }}
                        className="rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                      >
                        {text.selectCommonB}
                      </button>
                    </div>

                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      {(rule.customModulIds ?? []).map((skuId) => {
                        const sku = effectiveSkuMap.get(skuId);
                        if (!sku || !sku.active) return null;
                        const qty = child.customQtyB[skuId] ?? 0;
                        const checked = qty > 0;
                        const out = sku.stock <= 0;
                        return (
                          <div
                            key={skuId}
                            className={`rounded-xl border p-3 transition ${
                              out
                                ? "border-slate-200 bg-slate-100/70 opacity-65"
                                : checked
                                  ? "border-teal-500 bg-teal-50/70"
                                  : "border-slate-200 bg-white hover:border-teal-300"
                            }`}
                          >
                            <label
                              className={`flex items-start gap-2.5 ${
                                out ? "cursor-not-allowed" : "cursor-pointer"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={out}
                                checked={checked}
                                onChange={() => toggleCustomB(child.id, skuId)}
                                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-teal-700"
                              />
                              <div className="min-w-0 flex-1 text-xs">
                                <div className="font-semibold text-slate-900 leading-snug">
                                  {lang === "zh" ? sku.nameZh : sku.nameMs}
                                </div>
                                {lang === "zh" && (
                                  <div className="text-[11px] text-slate-500">
                                    {sku.nameMs}
                                  </div>
                                )}
                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-teal-800">
                                    RM {sku.price.toFixed(2)}
                                  </span>
                                  {sku.classHint && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                      {sku.classHint}
                                    </span>
                                  )}
                                  {out ? (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                      {text.outOfStock}
                                    </span>
                                  ) : (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        sku.stock <= 15
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-slate-100 text-slate-600"
                                      }`}
                                    >
                                      {text.inStock} {sku.stock}
                                    </span>
                                  )}
                                </div>
                                {(sku.noteZh || sku.noteMs) && (
                                  <div className="mt-0.5 text-[11px] text-amber-700">
                                    {lang === "zh" ? sku.noteZh : sku.noteMs}
                                  </div>
                                )}
                              </div>
                            </label>

                            {checked && !out && (
                              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-teal-200/70 pt-2">
                                <span className="text-xs font-bold text-teal-900">
                                  {lang === "zh" ? "数量" : "Kuantiti"} · RM{" "}
                                  {(sku.price * qty).toFixed(2)}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label="Decrease book quantity"
                                    onClick={() =>
                                      setCustomQtyB(child.id, skuId, qty - 1)
                                    }
                                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-300 bg-white text-slate-800 hover:bg-teal-50"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={Math.min(50, sku.stock)}
                                    value={qty}
                                    onChange={(e) => {
                                      const val = Math.floor(
                                        Number(e.target.value) || 0
                                      );
                                      setCustomQtyB(
                                        child.id,
                                        skuId,
                                        Math.min(sku.stock, val)
                                      );
                                    }}
                                    className="h-8 w-12 rounded-lg border border-teal-300 bg-white text-center text-xs font-bold text-slate-900"
                                  />
                                  <button
                                    type="button"
                                    aria-label="Increase book quantity"
                                    disabled={qty >= sku.stock || qty >= 50}
                                    onClick={() =>
                                      setCustomQtyB(child.id, skuId, qty + 1)
                                    }
                                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-300 bg-white text-slate-800 hover:bg-teal-50 disabled:opacity-40"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        );
      })}

      <button
        type="button"
        onClick={() => setChildren((prev) => [...prev, createEmptyChild("F1")])}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-400 bg-teal-50/40 px-4 py-3 text-sm font-bold text-teal-800 hover:bg-teal-50"
      >
        <PackagePlus className="h-5 w-5" />
        <span>{text.addChildBtn}</span>
      </button>

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800"
        >
          ❌ {formError}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur px-3 py-3 shadow-[0_-4px_16px_rgb(15_23_42/0.08)] sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500">
              {text.grandTotal} ({children.length}{" "}
              {lang === "zh" ? "个包裹" : "beg"})
            </div>
            <div className="text-xl font-extrabold text-teal-900">
              RM {orderTotals.totalOrdered.toFixed(2)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {lang === "zh" ? "取消" : "Batal"}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || pausedBlocked}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-900 disabled:opacity-50"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>
                {submitting
                  ? text.submitting
                  : existingOrder
                    ? text.saveChanges
                    : text.submitOrder}
              </span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * Option cards — displays GitHub product thumbnails (Section A & Options only!).
 */
function OptionList({
  title,
  optionIds,
  selectedIds,
  skuMap,
  lang,
  onToggle,
}: {
  title: string;
  optionIds: string[];
  selectedIds: string[];
  skuMap: Map<string, SkuItem>;
  lang: "zh" | "ms";
  onToggle: (skuId: string) => void;
}) {
  const text = t(lang);
  if (optionIds.length === 0) return null;

  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
        {title}
      </h3>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {optionIds.map((skuId) => {
          const sku = skuMap.get(skuId);
          if (!sku || !sku.active) return null;
          const checked = selectedIds.includes(skuId);
          const out = sku.stock <= 0;
          const imgSrc = resolveAssetUrl(sku.image);

          return (
            <label
              key={skuId}
              className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                out
                  ? "border-slate-200 bg-slate-100/80 opacity-65 cursor-not-allowed"
                  : checked
                    ? "border-teal-500 bg-teal-50/70 cursor-pointer"
                    : "border-slate-200 bg-white hover:border-teal-300 cursor-pointer"
              }`}
            >
              <input
                type="checkbox"
                disabled={out}
                checked={checked}
                onChange={() => onToggle(skuId)}
                className="h-4 w-4 shrink-0 rounded accent-teal-700"
              />
              {imgSrc && (
                <img
                  src={imgSrc}
                  alt={sku.nameMs}
                  width={56}
                  height={56}
                  loading="lazy"
                  className="h-14 w-14 shrink-0 rounded-xl object-cover border border-slate-200 bg-white"
                />
              )}
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-slate-900">
                  {lang === "zh" ? sku.nameZh : sku.nameMs}
                </div>
                {lang === "zh" && (
                  <div className="text-[11px] text-slate-500 truncate">
                    {sku.nameMs}
                  </div>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-teal-800">
                    RM {sku.price.toFixed(2)}
                  </span>
                  {out ? (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      {text.outOfStock}
                    </span>
                  ) : sku.stock <= 15 ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {text.lowStock} {sku.stock}
                    </span>
                  ) : null}
                </div>
                {(sku.noteZh || sku.noteMs) && (
                  <div className="mt-0.5 text-[11px] text-amber-700">
                    {lang === "zh" ? sku.noteZh : sku.noteMs}
                  </div>
                )}
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
