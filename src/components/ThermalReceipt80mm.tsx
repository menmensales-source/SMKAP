"use client";

import React from "react";
import { ADJUST_REASON_LABELS } from "@/lib/i18n";
import { formatPhoneLocal } from "@/lib/phone";
import type { Order } from "@/lib/types";

interface ThermalReceipt80mmProps {
  order: Order | null;
  koperasiName: string;
}

/**
 * 80mm Thermal Roll Receipt & Parcel Label.
 * Hidden on screen; renders cleanly at 74mm width on 80mm paper during window.print().
 * Prints ONE auto-paginated slip per child parcel (BEG 1/N, BEG 2/N...).
 */
export function ThermalReceipt80mm({
  order,
  koperasiName,
}: ThermalReceipt80mmProps) {
  if (!order) return null;

  const totalBags = order.parcels.length;
  const printedAt = new Date().toLocaleString("en-MY", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="thermal-print-root" aria-hidden="true">
      {order.parcels.map((parcel, idx) => {
        const bagSubtotal = parcel.items.reduce(
          (sum, it) => sum + it.unitPrice * it.packedQty,
          0
        );

        return (
          <div key={parcel.id} className="thermal-slip">
            <div
              style={{
                textAlign: "center",
                borderBottom: "1px dashed #000",
                paddingBottom: "4px",
                marginBottom: "6px",
              }}
            >
              <div style={{ fontWeight: 900, fontSize: "13px" }}>
                {koperasiName}
              </div>
              <div style={{ fontSize: "10px" }}>
                RESIT & LABEL BUNGKUSAN / 明细与取货单
              </div>
            </div>

            {/* Giant Queue Number & Bag Index for fast Pallet lookup */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                border: "2px solid #000",
                padding: "4px 8px",
                marginBottom: "6px",
              }}
            >
              <span style={{ fontSize: "24px", fontWeight: 900 }}>
                {order.queueCode}
              </span>
              <span style={{ fontSize: "15px", fontWeight: 900 }}>
                BEG {idx + 1} / {totalBags}
              </span>
            </div>

            {/* Child & Parent Details */}
            <div
              style={{
                fontSize: "11px",
                borderBottom: "1px dashed #000",
                paddingBottom: "5px",
                marginBottom: "5px",
              }}
            >
              <div>
                <strong>Anak/姓名:</strong> {parcel.childName}
              </div>
              <div>
                <strong>Tingkatan:</strong> {parcel.formLevel}
                {parcel.className ? ` · ${parcel.className}` : ""}
              </div>
              <div>
                <strong>Ibu Bapa:</strong> {order.parentName} (
                {formatPhoneLocal(order.parentPhone)})
              </div>
            </div>

            {/* Itemized Packed Lines */}
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "10.5px",
              }}
            >
              <thead>
                <tr style={{ borderBottom: "1px solid #000" }}>
                  <th style={{ textAlign: "left", paddingBottom: "2px" }}>
                    Item / 书目
                  </th>
                  <th style={{ textAlign: "right", paddingBottom: "2px" }}>
                    Qty
                  </th>
                  <th style={{ textAlign: "right", paddingBottom: "2px" }}>
                    RM
                  </th>
                </tr>
              </thead>
              <tbody>
                {parcel.items.map((item) => {
                  const changed = item.packedQty !== item.orderedQty;
                  const reasonText =
                    item.reason && item.reason in ADJUST_REASON_LABELS
                      ? ADJUST_REASON_LABELS[
                          item.reason as keyof typeof ADJUST_REASON_LABELS
                        ].ms
                      : "";
                  return (
                    <tr
                      key={`${parcel.id}-${item.skuId}`}
                      style={{ borderBottom: "1px dotted #999" }}
                    >
                      <td style={{ padding: "2.5px 2px 2.5px 0" }}>
                        <div>{item.nameMs}</div>
                        <div style={{ fontSize: "9.5px" }}>{item.nameZh}</div>
                        {changed && (
                          <div style={{ fontSize: "9.5px", fontWeight: 700 }}>
                            * Dipesan {item.orderedQty} → Bungkus{" "}
                            {item.packedQty}
                            {reasonText ? ` [${reasonText}]` : ""}
                          </div>
                        )}
                      </td>
                      <td
                        style={{
                          textAlign: "right",
                          verticalAlign: "top",
                          padding: "2.5px 4px",
                          fontWeight: 700,
                        }}
                      >
                        {item.packedQty}
                      </td>
                      <td
                        style={{
                          textAlign: "right",
                          verticalAlign: "top",
                          padding: "2.5px 0",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {(item.unitPrice * item.packedQty).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Parcel Subtotal */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "5px",
                paddingTop: "4px",
                borderTop: "1px dashed #000",
                fontSize: "11px",
                fontWeight: 700,
              }}
            >
              <span>Sub-jumlah Beg {idx + 1} / 本包小计:</span>
              <span>RM {bagSubtotal.toFixed(2)}</span>
            </div>

            {/* Grand Family Total for POS Entry */}
            <div
              style={{
                marginTop: "6px",
                padding: "5px 6px",
                border: "2px solid #000",
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: "10px", fontWeight: 700 }}>
                JUMLAH ORDER ({totalBags} BEG) / 整单实付总价
              </div>
              <div style={{ fontSize: "19px", fontWeight: 900 }}>
                RM {order.totalPacked.toFixed(2)}
              </div>
            </div>

            <div
              style={{
                marginTop: "6px",
                fontSize: "9.5px",
                textAlign: "center",
              }}
            >
              <div>* POS收银请输入整单总价 · Sila simpan resit ini</div>
              <div>
                {printedAt}
                {order.acceptedBy ? ` · ${order.acceptedBy}` : ""}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
