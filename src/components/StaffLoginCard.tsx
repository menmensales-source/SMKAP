"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { digitsOnly, validateMalaysiaPhone } from "@/lib/phone";
import { IS_DEMO_MODE, koperasiStore } from "@/lib/store";
import { useApp } from "./AppProvider";

export function StaffLoginCard() {
  const { lang } = useApp();
  const [rawPhone, setRawPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneCheck = validateMalaysiaPhone(rawPhone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!phoneCheck.valid) {
      setError(
        lang === "zh"
          ? "请输入有效的马来西亚手机号码（仅填数字）"
          : "Sila masukkan no. telefon Malaysia yang sah"
      );
      return;
    }
    setBusy(true);
    try {
      await koperasiStore.loginStaff({ phone: phoneCheck.normalized, password });
    } catch {
      setError(
        lang === "zh"
          ? "手机号或密码错误，或该手机号尚未被设为员工/管理员权限。"
          : "No. telefon atau kata laluan salah, atau tiada akses staf."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-800 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {lang === "zh" ? "贩卖部员工 / 管理员登录" : "Log Masuk Staf / Admin"}
            </h1>
            <p className="text-xs text-slate-500">
              {lang === "zh"
                ? "使用员工手机号 + 密码直接登录（免 Email）"
                : "Log masuk guna No. Telefon & Kata Laluan"}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="staff-phone"
              className="block text-sm font-semibold text-slate-800"
            >
              {lang === "zh" ? "员工手机号（仅数字）" : "No. Telefon Staf"}
            </label>
            <p id="staff-phone-hint" className="mt-0.5 text-xs text-slate-500">
              {lang === "zh"
                ? "支持 0121234567、121234567 或 60121234567"
                : "Format 0121234567 / 121234567 / 60121234567"}
            </p>
            <div className="relative mt-1.5">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="staff-phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={rawPhone}
                onChange={(e) => {
                  setRawPhone(digitsOnly(e.target.value));
                  setError(null);
                }}
                placeholder="0121234567"
                aria-describedby="staff-phone-hint"
                className="field-input w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-base font-medium tracking-wide text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>
            {rawPhone.length > 0 && phoneCheck.valid && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{phoneCheck.display}</span>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="staff-password"
              className="block text-sm font-semibold text-slate-800"
            >
              {lang === "zh" ? "密码" : "Kata Laluan"}
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="staff-password"
                name="password"
                type={showPwd ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="field-input w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-16 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                {showPwd ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              ❌ {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-xl bg-teal-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-50"
          >
            {busy ? "..." : lang === "zh" ? "登录工作台" : "Log Masuk"}
          </button>

          {IS_DEMO_MODE && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
              <div className="font-bold text-slate-800">🧪 本地测试账号：</div>
              <div>
                管理员手机：<code>0190000001</code> / 密码 <code>admin123</code>
              </div>
              <div>
                打包员手机：<code>0190000002</code> / 密码 <code>staff123</code>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRawPhone("0190000001");
                  setPassword("admin123");
                }}
                className="mt-1 inline-block rounded-lg bg-teal-100 px-2.5 py-1 font-bold text-teal-900 hover:bg-teal-200"
              >
                一键填入管理员测试手机号
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
