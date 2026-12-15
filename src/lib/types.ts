export type Language = "zh" | "ms";

export type FormLevel = "KP" | "F1" | "F2" | "F3" | "F4" | "F5";

export type SkuCategory = "buku_tulis" | "modul" | "pilihan";

/**
 * Static item definition loaded from public/items.json (always fresh on page load).
 */
export interface CatalogItemDef {
  id: string; // Permanent short code e.g. BT01, F1BM, ACC02
  nameMs: string;
  nameZh: string;
  category: SkuCategory;
  price: number;
  initialStock: number;
  shared: boolean;
  level?: FormLevel;
  classHint?: string;
  noteMs?: string;
  noteZh?: string;
  image?: string; // Relative path under public/ (Section A & Options only)
  sortOrder: number;
}

/**
 * Runtime merged SKU (static items.json + live Firebase stock/inactive flags).
 */
export interface SkuItem extends CatalogItemDef {
  stock: number;
  active: boolean;
}

/**
 * Single-document live inventory & store controls stored at Firestore `inventory/live`.
 * Reading this ONE document serves all 53+ SKUs -> saves 98% Firebase reads!
 */
export interface LiveInventoryDoc {
  stock: Record<string, number>;
  inactive: Record<string, boolean>;
  ordersPaused: boolean;
  bannerZh: string;
  bannerMs: string;
  updatedAt: number;
}

export type OrderStatus =
  | "pending"
  | "accepted"
  | "ready"
  | "completed"
  | "cancelled";

export type AdjustReason =
  | ""
  | "out_of_stock"
  | "quota_limit"
  | "customer_request";

export type LineItemGroup =
  | "set_a"
  | "set_b"
  | "option"
  | "custom_a"
  | "custom_b";

export interface OrderLineItem {
  skuId: string;
  nameMs: string;
  nameZh: string;
  unitPrice: number;
  orderedQty: number;
  packedQty: number;
  group: LineItemGroup;
  reason?: AdjustReason;
}

export interface ChildParcel {
  id: string;
  childName: string;
  className: string;
  formLevel: FormLevel;
  includeSetA?: boolean;
  includeSetB?: boolean;
  items: OrderLineItem[];
}

export type PaymentMethod = "cash" | "qr" | "card";

export interface Order {
  id: string;
  queueNumber: number;
  queueCode: string;
  parentUid: string;
  parentEmail: string; // canonical 601XXXXXXXX@parent.smkap.local (survives password reset!)
  parentName: string;
  parentPhone: string; // canonical 601XXXXXXXX
  status: OrderStatus;
  parcels: ChildParcel[];
  totalOrdered: number;
  totalPacked: number;
  hasAdjustments: boolean;
  whatsappNotified: boolean;
  whatsappNotifiedAt?: number;
  needsUnpack: boolean;
  stockReturned: boolean;
  sheetSynced: boolean;
  labelPrinted: boolean;
  labelPrintedAt?: number;
  paymentMethod?: PaymentMethod;
  source: "online" | "walk_in";
  cancelReason?: string;
  cancelledBy?: "parent" | "staff";
  acceptedBy?: string;
  completedBy?: string;
  createdAt: number;
  updatedAt: number;
  acceptedAt?: number;
  readyAt?: number;
  completedAt?: number;
  cancelledAt?: number;
}

export interface SystemSettings {
  ordersPaused: boolean;
  bannerZh: string;
  bannerMs: string;
  koperasiName: string;
  koperasiWhatsapp: string;
  operatingHoursZh: string;
  operatingHoursMs: string;
}

export type UserRole = "parent" | "staff" | "admin";

export interface UserProfile {
  uid: string;
  role: UserRole;
  name: string;
  phone?: string;
  email: string;
  createdAt: number;
}

export interface StockShortage {
  skuId: string;
  nameMs: string;
  nameZh: string;
  requested: number;
  available: number;
}

export class InsufficientStockError extends Error {
  public readonly shortages: StockShortage[];
  constructor(shortages: StockShortage[]) {
    super("INSUFFICIENT_STOCK");
    this.name = "InsufficientStockError";
    this.shortages = shortages;
  }
}

export class OrderLockedError extends Error {
  constructor(message = "ORDER_LOCKED") {
    super(message);
    this.name = "OrderLockedError";
  }
}
