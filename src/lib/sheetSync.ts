import { ADJUST_REASON_LABELS } from "./i18n";
import { formatPhoneLocal } from "./phone";
import { roundMoney } from "./catalog";
import type { AdjustReason, ChildParcel, Order } from "./types";

const REASON_SHORT: Record<Exclude<AdjustReason, "">, string> = {
  out_of_stock: "O",
  quota_limit: "Q",
  customer_request: "C",
};

/**
 * Compact machine-safe JSON encoding stored in Google Sheet `items_json` column.
 * Format: [{"n":"Child Name","c":"1A","f":"F1","i":{"BT01":[12,8,"Q"]}}]
 * Values are [orderedQty, packedQty, reasonCode?].
 */
export function encodeCompactItemsJson(parcels: ChildParcel[]): string {
  const compact = parcels.map((p) => {
    const itemsMap: Record<string, [number, number] | [number, number, string]> =
      {};
    for (const it of p.items) {
      if (it.reason && it.reason in REASON_SHORT) {
        itemsMap[it.skuId] = [
          it.orderedQty,
          it.packedQty,
          REASON_SHORT[it.reason as keyof typeof REASON_SHORT],
        ];
      } else {
        itemsMap[it.skuId] = [it.orderedQty, it.packedQty];
      }
    }
    return {
      n: p.childName,
      c: p.className,
      f: p.formLevel,
      i: itemsMap,
    };
  });
  return JSON.stringify(compact);
}

/**
 * Human-readable summary column so teachers can read orders directly in Google Sheets.
 */
export function buildReadableOrderSummary(parcels: ChildParcel[]): string {
  return parcels
    .map((p, idx) => {
      const itemList = p.items
        .map((it) => {
          if (it.packedQty !== it.orderedQty) {
            return `${it.skuId}:${it.packedQty}(原${it.orderedQty})`;
          }
          return `${it.skuId}×${it.packedQty}`;
        })
        .join(", ");
      return `[Beg${idx + 1} ${p.childName}(${p.formLevel}${p.className ? " " + p.className : ""})] ${itemList}`;
    })
    .join(" | ");
}

export interface SheetFlatItemRow {
  orderId: string;
  queueCode: string;
  childName: string;
  formLevel: string;
  skuId: string;
  nameMs: string;
  nameZh: string;
  unitPrice: number;
  orderedQty: number;
  packedQty: number;
  packedSubtotal: number;
  packingStatus: string;
  reasonText: string;
}

export function buildSheetPayload(order: Order) {
  const customerStatus = order.status === "cancelled" ? "CANCELLED" : "ACTIVE";
  const packingStatus = order.status.toUpperCase();

  const flatItems: SheetFlatItemRow[] = [];
  for (const parcel of order.parcels) {
    for (const item of parcel.items) {
      const reasonText =
        item.reason && item.reason in ADJUST_REASON_LABELS
          ? ADJUST_REASON_LABELS[
              item.reason as keyof typeof ADJUST_REASON_LABELS
            ].zh
          : "";
      flatItems.push({
        orderId: order.id,
        queueCode: order.queueCode,
        childName: parcel.childName,
        formLevel: parcel.formLevel,
        skuId: item.skuId,
        nameMs: item.nameMs,
        nameZh: item.nameZh,
        unitPrice: item.unitPrice,
        orderedQty: item.orderedQty,
        packedQty: item.packedQty,
        packedSubtotal: roundMoney(item.unitPrice * item.packedQty),
        packingStatus,
        reasonText,
      });
    }
  }

  return {
    secret: process.env.NEXT_PUBLIC_SHEET_SYNC_SECRET || "",
    order: {
      orderId: order.id,
      queueCode: order.queueCode,
      queueNumber: order.queueNumber,
      parentPhone: formatPhoneLocal(order.parentPhone),
      parentName: order.parentName,
      bagCount: order.parcels.length,
      customerStatus,
      packingStatus,
      totalOrdered: order.totalOrdered,
      totalPacked: order.totalPacked,
      paymentMethod: order.paymentMethod ? order.paymentMethod.toUpperCase() : "",
      whatsappNotified: order.whatsappNotified ? "YES" : "NO",
      readableSummary: buildReadableOrderSummary(order.parcels),
      updatedAt: new Date(order.updatedAt).toISOString(),
      itemsJson: encodeCompactItemsJson(order.parcels),
    },
    flatItems,
  };
}

export const IS_SHEET_WEBHOOK_CONFIGURED = Boolean(
  process.env.NEXT_PUBLIC_SHEET_WEBHOOK_URL
);

/**
 * Push an order to Google Apps Script Web App (`doPost`).
 * Uses text/plain (CORS simple request — avoids preflight failures on GitHub Pages!).
 */
export async function syncOrderToGoogleSheet(
  order: Order
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const url = process.env.NEXT_PUBLIC_SHEET_WEBHOOK_URL;
  if (!url) {
    return { ok: false, skipped: true };
  }

  try {
    const payload = buildSheetPayload(order);
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      return { ok: Boolean(json.ok), error: json.error };
    } catch {
      return { ok: true };
    }
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "NETWORK_ERROR",
    };
  }
}
