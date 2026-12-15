import type { Language, Order } from "./types";

/**
 * Strip all non-digit characters (blocks +, -, spaces, brackets, letters).
 */
export function digitsOnly(input: string): string {
  return input.replace(/\D+/g, "");
}

/**
 * Normalize Malaysian mobile numbers to canonical "601XXXXXXXX" (11-12 digits).
 * Handles:
 *  - 0121234567   -> 60121234567
 *  - 121234567    -> 60121234567
 *  - 60121234567  -> 60121234567
 *  - 600121234567 -> 60121234567 (common typo: 60 + 012...)
 *  - 01112345678  -> 601112345678
 *  - 1112345678   -> 601112345678
 */
export function normalizeMalaysiaPhone(raw: string): string {
  const digits = digitsOnly(raw);
  if (!digits) return "";

  if (digits.startsWith("600")) {
    return "60" + digits.slice(3);
  }
  if (digits.startsWith("60")) {
    return digits;
  }
  if (digits.startsWith("0")) {
    return "60" + digits.slice(1);
  }
  if (digits.startsWith("1")) {
    return "60" + digits;
  }
  return digits;
}

export interface PhoneValidationResult {
  valid: boolean;
  normalized: string;
  display: string;
  reason?: "empty" | "invalid_prefix" | "invalid_length";
}

export function validateMalaysiaPhone(raw: string): PhoneValidationResult {
  const normalized = normalizeMalaysiaPhone(raw);
  if (!normalized) {
    return { valid: false, normalized: "", display: "", reason: "empty" };
  }

  if (!normalized.startsWith("601")) {
    return {
      valid: false,
      normalized,
      display: normalized,
      reason: "invalid_prefix",
    };
  }

  // 011 numbers in Malaysia have 11 local digits -> 6011 + 8 digits = 12 total
  if (normalized.startsWith("6011")) {
    if (normalized.length !== 12) {
      return {
        valid: false,
        normalized,
        display: formatPhoneDisplay(normalized),
        reason: "invalid_length",
      };
    }
    return {
      valid: true,
      normalized,
      display: formatPhoneDisplay(normalized),
    };
  }

  // Other Malaysian mobile prefixes (010, 012-019): 10 or 11 local digits -> 11 or 12 total
  if (normalized.length < 11 || normalized.length > 12) {
    return {
      valid: false,
      normalized,
      display: formatPhoneDisplay(normalized),
      reason: "invalid_length",
    };
  }

  return {
    valid: true,
    normalized,
    display: formatPhoneDisplay(normalized),
  };
}

export function formatPhoneDisplay(normalized: string): string {
  const n = normalizeMalaysiaPhone(normalized);
  if (!n.startsWith("60") || n.length < 10) return n;
  const local = n.slice(2); // e.g., 121234567 or 1112345678
  if (local.length === 10) {
    return `+60 ${local.slice(0, 2)}-${local.slice(2, 6)} ${local.slice(6)}`;
  }
  if (local.length === 9) {
    return `+60 ${local.slice(0, 2)}-${local.slice(2, 5)} ${local.slice(5)}`;
  }
  return `+60 ${local}`;
}

export function formatPhoneLocal(normalized: string): string {
  const n = normalizeMalaysiaPhone(normalized);
  if (n.startsWith("60")) {
    return "0" + n.slice(2);
  }
  return n;
}

export function phoneToSyntheticEmail(normalizedPhone: string): string {
  const canonical = normalizeMalaysiaPhone(normalizedPhone);
  return `${canonical}@parent.smkap.local`;
}

export function formatQueueCode(queueNumber: number): string {
  return `#${String(queueNumber).padStart(3, "0")}`;
}

export function buildReadyWhatsAppUrl(
  order: Order,
  appOrigin: string,
  lang?: Language
): string {
  const phone = normalizeMalaysiaPhone(order.parentPhone);
  const bagNames = order.parcels
    .map(
      (p, idx) =>
        `  ${idx + 1}. ${p.childName} (${p.formLevel}${p.className ? ` ${p.className}` : ""})`
    )
    .join("\n");

  const statusUrl = appOrigin ? `${appOrigin}/orders` : "";
  const adjustNote = order.hasAdjustments
    ? `\n⚠️ Nota / 备注: Sebahagian kuantiti buku telah diselaraskan mengikut stok sebenar. Jumlah bayaran hanya mengira buku yang dibungkus.\n部分书目因缺货/分配已作调整，总价已按实包书本重算。`
    : "";

  const message =
    lang === "ms"
      ? `Salam sejahtera ${order.parentName},\n\nPesanan buku Koperasi SMK Air Putih anda telah SIAP DIBUNGKUS!\n\n📦 No. Giliran: *${order.queueCode}*\n🎒 Jumlah Beg: *${order.parcels.length} beg*\n${bagNames}\n💰 Jumlah Bayaran: *RM ${order.totalPacked.toFixed(2)}*${adjustNote}\n\nSila hadir ke Kedai Buku Sekolah (9.30 pagi - 4.00 petang) dan tunjukkan *${order.queueCode}* untuk pembayaran & pengambilan.\n${statusUrl ? `Semak butiran: ${statusUrl}` : ""}`
      : `您好 ${order.parentName} / Salam sejahtera,\n\n您的 SMK Air Putih 贩卖部书单已打包完成！\nPesanan buku Koperasi SMK Air Putih anda telah SIAP DIBUNGKUS!\n\n📦 提取编号 / No. Giliran: *${order.queueCode}*\n🎒 包裹数量 / Jumlah Beg: *${order.parcels.length} 包 (beg)*\n${bagNames}\n💰 实付总价 / Jumlah Bayaran: *RM ${order.totalPacked.toFixed(2)}*${adjustNote}\n\n请于营业时间（9:30am – 4:00pm）到校排队出示编号 *${order.queueCode}* 付款领书。\nSila tunjukkan *${order.queueCode}* di kaunter untuk pembayaran & pengambilan.${statusUrl ? `\n🔗 查看明细 / Semak butiran: ${statusUrl}` : ""}`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
