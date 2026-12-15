"use client";

import React, { useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Phone,
  User,
} from "lucide-react";
import { OPERATING_SCHEDULE } from "@/lib/catalog";
import { t } from "@/lib/i18n";
import { digitsOnly, normalizeMalaysiaPhone, validateMalaysiaPhone } from "@/lib/phone";
import { IS_DEMO_MODE, koperasiStore } from "@/lib/store";
import { useApp } from "./AppProvider";

export function PhoneAuthCard() {
  const { lang, settings } = useApp();
  const text = t(lang);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [rawPhone, setRawPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const phoneCheck = validateMalaysiaPhone(rawPhone);

  const handlePhoneChange = (val: string) => {
    setRawPhone(digitsOnly(val));
    setErrorMsg(null);
  };

  const forgotWhatsappUrl = (() => {
    const csPhone = normalizeMalaysiaPhone(settings.koperasiWhatsapp || "60120000000");
    const phoneHint = phoneCheck.valid ? phoneCheck.display : rawPhone || "(我的手机号)";
    const msg =
      lang === "zh"
        ? `您好，我忘记了 SMK Air Putih 订书系统的登录密码，请帮忙重置。我的手机号：${phoneHint}`
        : `Salam sejahtera, saya lupa kata laluan sistem buku SMK Air Putih. Mohon bantu reset. No. telefon saya: ${phoneHint}`;
    return `https://wa.me/${csPhone}?text=${encodeURIComponent(msg)}`;
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!phoneCheck.valid) {
      setErrorMsg(text.phoneError);
      return;
    }
    if (password.length < 6) {
      setErrorMsg(text.passwordError);
      return;
    }
    if (mode === "register" && !name.trim()) {
      setErrorMsg(
        lang === "zh" ? "请填写家长姓名" : "Sila masukkan nama ibu bapa"
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === "register") {
        await koperasiStore.registerParent({
          phone: phoneCheck.normalized,
          name: name.trim(),
          password,
        });
      } else {
        await koperasiStore.loginParent({
          phone: phoneCheck.normalized,
          password,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (
        msg.includes("email-already-in-use") ||
        msg === "PHONE_ALREADY_REGISTERED"
      ) {
        setErrorMsg(
          lang === "zh"
            ? "该手机号已注册（重复手机号已锁定），请直接切换「已有账号登入」，或点击下方联系客服重置密码。"
            : "No. telefon ini sudah didaftarkan. Sila guna tab 'Log Masuk' atau hubungi koperasi jika lupa kata laluan."
        );
      } else if (
        msg.includes("invalid-credential") ||
        msg.includes("wrong-password") ||
        msg.includes("user-not-found") ||
        msg === "INVALID_CREDENTIALS"
      ) {
        setErrorMsg(
          lang === "zh"
            ? "手机号或密码错误（首次使用请切换「首次注册」；忘密码请点击下方 WhatsApp 联系客服）。"
            : "No. telefon atau kata laluan salah (Pengguna baharu sila daftar dahulu)."
        );
      } else {
        setErrorMsg(
          lang === "zh"
            ? `登录失败：${msg || "请稍后重试"}`
            : `Gagal log masuk: ${msg || "Sila cuba lagi"}`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-3 py-6 sm:px-6 sm:py-10">
      {(settings.bannerZh || settings.bannerMs) && (
        <div className="mb-6 rounded-2xl border border-teal-200 bg-teal-50/80 p-4 text-sm text-teal-950 shadow-xs">
          <div className="font-semibold">
            {lang === "zh" ? settings.bannerZh : settings.bannerMs}
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-12">
        <section className="md:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h1 className="text-xl font-bold text-slate-900">{text.loginTitle}</h1>
          <p className="mt-1 text-xs text-slate-500">{text.schoolSubtitle}</p>

          <div
            role="tablist"
            aria-label={text.loginTitle}
            className="koperasi-tablist mt-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
              }}
              className="koperasi-tab"
            >
              {text.loginTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
              }}
              className="koperasi-tab"
            >
              {text.registerTab}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="parent-phone"
                className="block text-sm font-semibold text-slate-800"
              >
                {text.phoneLabel}
              </label>
              <p id="phone-hint" className="mt-0.5 text-xs text-slate-500">
                {text.phoneHint}
              </p>
              <div className="relative mt-1.5">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="parent-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="off"
                  enterKeyHint="next"
                  required
                  value={rawPhone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="0121234567"
                  aria-describedby="phone-hint"
                  className="field-input w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-base font-medium tracking-wide text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
              {rawPhone.length > 0 && (
                <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                  {phoneCheck.valid ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      WhatsApp: {phoneCheck.display}
                    </span>
                  ) : (
                    <span className="font-medium text-amber-700">
                      {text.phoneError}
                    </span>
                  )}
                </div>
              )}
            </div>

            {mode === "register" && (
              <div>
                <label
                  htmlFor="parent-name"
                  className="block text-sm font-semibold text-slate-800"
                >
                  {text.nameLabel}
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="parent-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={text.namePlaceholder}
                    className="field-input w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="parent-password"
                className="block text-sm font-semibold text-slate-800"
              >
                {text.passwordLabel}
              </label>
              <p id="password-hint" className="mt-0.5 text-xs text-slate-500">
                {text.passwordHint}
              </p>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="parent-password"
                  name={mode === "register" ? "new-password" : "current-password"}
                  type={showPwd ? "text" : "password"}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  enterKeyHint="done"
                  minLength={6}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="••••••"
                  aria-describedby="password-hint"
                  className="field-input w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-20 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  {showPwd ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>{text.hidePassword}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>{text.showPassword}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
              >
                ❌ {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-teal-800 px-4 py-3 text-base font-bold text-white shadow-sm hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60"
            >
              {busy
                ? "..."
                : mode === "register"
                  ? text.registerBtn
                  : text.loginBtn}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-slate-500">
                {lang === "zh" ? "忘记密码？" : "Lupa kata laluan?"}
              </span>
              <a
                href={forgotWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>
                  {lang === "zh"
                    ? "WhatsApp 联系客服重置密码"
                    : "Hubungi WhatsApp Koperasi untuk Reset"}
                </span>
              </a>
            </div>

            {IS_DEMO_MODE && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
                <div className="font-bold text-slate-800">
                  🧪 本地测试家长账号：
                </div>
                <div className="mt-1">
                  手机 <code>0123456789</code>（或填 <code>123456789</code> /{" "}
                  <code>60123456789</code>），密码 <code>123456</code>；也可直接注册任意新号码。
                </div>
              </div>
            )}
          </form>
        </section>

        <aside className="md:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">
              {text.scheduleTitle}
            </h2>
          </div>
          <p className="mt-1 text-xs font-medium text-teal-800">
            {text.scheduleSub}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {lang === "zh"
              ? `营业时间：${settings.operatingHoursZh}`
              : `Masa: ${settings.operatingHoursMs}`}
          </p>

          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {OPERATING_SCHEDULE.map((row) => (
              <li
                key={row.date}
                className={`flex items-center justify-between py-2 ${
                  row.closed ? "text-rose-600 font-semibold" : "text-slate-700"
                }`}
              >
                <span className="font-medium">{row.date}</span>
                <span className="text-right">
                  {lang === "zh" ? row.zh : row.ms}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
