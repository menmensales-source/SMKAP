"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, ShieldCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { OrderBuilder } from "@/components/OrderBuilder";
import { PhoneAuthCard } from "@/components/PhoneAuthCard";
import { t } from "@/lib/i18n";
import { formatPhoneDisplay } from "@/lib/phone";
import { koperasiStore } from "@/lib/store";
import type { Order } from "@/lib/types";

function HomeContent() {
  const { lang, user, authLoading, settings } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editOrderId = searchParams.get("edit");
  const text = t(lang);

  const [orders, setOrders] = useState<Order[]>([]);

  // On-demand single read (saves Firebase reads vs open listeners!)
  useEffect(() => {
    if (!user || user.role !== "parent") return;
    let active = true;
    koperasiStore
      .getParentOrders(user.email)
      .then((list) => {
        if (active) setOrders(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, editOrderId]);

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

  if (user.role === "staff" || user.role === "admin") {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <ShieldCheck className="mx-auto h-12 w-12 text-teal-700" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">
            {lang === "zh"
              ? `您当前以员工身份登录 (${user.name})`
              : `Anda log masuk sebagai Staf (${user.name})`}
          </h1>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href="/staff"
              className="inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-900"
            >
              {lang === "zh" ? "进入员工打包与管理台" : "Ke Portal Staf"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const editingOrder = editOrderId
    ? orders.find((o) => o.id === editOrderId && o.status === "pending") ?? null
    : null;

  return (
    <div className="mx-auto max-w-4xl px-3 py-5 sm:px-6 sm:py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {editingOrder
              ? `${text.editOrder} ${editingOrder.queueCode}`
              : lang === "zh"
                ? `您好，${user.name}`
                : `Selamat datang, ${user.name}`}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            WhatsApp: {formatPhoneDisplay(user.phone || "")}
          </p>
        </div>

        <Link
          href="/orders"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100"
        >
          <ClipboardList className="h-4 w-4" />
          <span>
            {text.myOrders} ({orders.length})
          </span>
        </Link>
      </div>

      {(settings.bannerZh || settings.bannerMs) && !editingOrder && (
        <div className="mb-5 rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs font-medium text-teal-950">
          {lang === "zh" ? settings.bannerZh : settings.bannerMs}
        </div>
      )}

      <OrderBuilder
        key={editingOrder ? editingOrder.id : "new"}
        existingOrder={editingOrder}
        onSuccess={(order) => {
          router.push(`/orders?highlight=${order.id}`);
        }}
        onCancelEdit={editingOrder ? () => router.push("/orders") : undefined}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
