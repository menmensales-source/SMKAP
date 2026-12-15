"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ClipboardList,
  Globe,
  LogOut,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { normalizeMalaysiaPhone } from "@/lib/phone";
import { IS_DEMO_MODE, koperasiStore } from "@/lib/store";
import { useApp } from "./AppProvider";

export function TopNav() {
  const { lang, toggleLang, user, settings } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const text = t(lang);

  const isStaffPage = pathname?.startsWith("/staff");

  const handleLogout = async () => {
    await koperasiStore.logout();
    router.push(isStaffPage ? "/staff" : "/");
  };

  const contactWhatsappUrl = (() => {
    const csPhone = normalizeMalaysiaPhone(
      settings.koperasiWhatsapp || "60120000000"
    );
    const msg =
      lang === "zh"
        ? "您好，请问关于 SMK Air Putih 2027 订书的问题..."
        : "Salam sejahtera, saya ingin bertanya tentang pesanan buku SMK Air Putih 2027...";
    return `https://wa.me/${csPhone}?text=${encodeURIComponent(msg)}`;
  })();

  // Dedicated clean header for separate Staff HTML (/staff/index.html)
  if (isStaffPage) {
    return (
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-slate-900 text-white">
        {IS_DEMO_MODE && (
          <div className="bg-amber-400 px-3 py-1 text-center text-xs font-bold text-slate-950">
            🧪 本地测试模式（未填 Firebase 配置）· 默认管理手机 0190000001 / admin123
          </div>
        )}
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold sm:text-base">
                {lang === "zh"
                  ? "SMK Air Putih · 员工包装与管理台"
                  : "SMK Air Putih · Portal Pengurusan Staf"}
              </div>
              <div className="truncate text-xs text-slate-300">
                {user && (user.role === "staff" || user.role === "admin")
                  ? `${user.name} (${user.role.toUpperCase()})`
                  : "Staff Operations Page"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle language"
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
            >
              <Globe className="h-3.5 w-3.5 text-teal-400" />
              <span>{text.switchLang}</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={handleLogout}
                title={text.logout}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">{text.logout}</span>
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  // Pure distraction-free Customer Header (Start Order · History · Contact WhatsApp)
  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      {IS_DEMO_MODE && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-center text-xs font-medium text-amber-900">
          {text.demoModeBanner}
        </div>
      )}

      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-800 text-white shadow-sm">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-slate-900 sm:text-base">
              {text.schoolTitle}
            </div>
            <div className="truncate text-xs text-slate-500">
              {settings.koperasiName}
            </div>
          </div>
        </Link>

        <nav
          aria-label="客户导航"
          className="flex items-center gap-1 sm:gap-2"
        >
          <Link
            href="/"
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold sm:px-3 sm:text-sm ${
              pathname === "/"
                ? "bg-teal-50 text-teal-900 ring-1 ring-teal-200"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{lang === "zh" ? "开始订书" : "Mula Pesan"}</span>
          </Link>

          <Link
            href="/orders"
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold sm:px-3 sm:text-sm ${
              pathname?.startsWith("/orders")
                ? "bg-teal-50 text-teal-900 ring-1 ring-teal-200"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            <span>{lang === "zh" ? "订单记录" : "Rekod"}</span>
          </Link>

          <a
            href={contactWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 sm:px-3 sm:text-sm"
          >
            <MessageCircle className="h-4 w-4 text-emerald-600" />
            <span className="hidden xs:inline sm:inline">
              {lang === "zh" ? "客服 WhatsApp" : "Hubungi"}
            </span>
          </a>

          <button
            type="button"
            onClick={toggleLang}
            aria-label="Toggle language"
            className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 sm:px-2.5"
          >
            <Globe className="h-3.5 w-3.5 text-teal-700" />
            <span>{text.switchLang}</span>
          </button>

          {user && user.role === "parent" && (
            <button
              type="button"
              onClick={handleLogout}
              title={text.logout}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden md:inline">{text.logout}</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
