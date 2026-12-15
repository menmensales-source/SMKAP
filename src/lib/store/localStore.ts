import {
  aggregateOrderSkuMap,
  buildDefaultInventoryDoc,
  computeOrderTotals,
  FALLBACK_CATALOG_ITEMS,
} from "../catalog";
import {
  formatQueueCode,
  normalizeMalaysiaPhone,
  phoneToSyntheticEmail,
  validateMalaysiaPhone,
} from "../phone";
import { syncOrderToGoogleSheet } from "../sheetSync";
import {
  InsufficientStockError,
  OrderLockedError,
  type CatalogItemDef,
  type ChildParcel,
  type LiveInventoryDoc,
  type Order,
  type StockShortage,
  type UserProfile,
} from "../types";
import type {
  KoperasiStore,
  PlaceOrderInput,
  QueueState,
  StaffAdjustItemPayload,
} from "./interface";

const DB_KEY = "smkap_koperasi_local_v2";
const SESSION_KEY = "smkap_koperasi_session_v2";
const CHANNEL_NAME = "smkap_koperasi_sync_v2";

interface StoredAccount {
  profile: UserProfile;
  password: string;
}

interface LocalDb {
  inventory: LiveInventoryDoc;
  orders: Order[];
  queue: QueueState;
  accounts: Record<string, StoredAccount>;
}

const listeners = new Set<() => void>();
let bc: BroadcastChannel | null = null;
const metaById = new Map(FALLBACK_CATALOG_ITEMS.map((i) => [i.id, i]));

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined") return null;
  if (!bc && "BroadcastChannel" in window) {
    bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = () => notifyAll();
  }
  return bc;
}

function notifyAll() {
  listeners.forEach((fn) => fn());
}

function createInitialDb(): LocalDb {
  const now = Date.now();
  const demoParentPhone = "60123456789";
  const demoParentEmail = phoneToSyntheticEmail(demoParentPhone);
  const demoParentUid = `parent_${demoParentPhone}`;

  const sampleParcels: ChildParcel[] = [
    {
      id: "parcel-demo-1",
      childName: "Tan Wei Ming",
      className: "1 Amanah",
      formLevel: "F1",
      includeSetA: true,
      includeSetB: true,
      items: [
        { skuId: "BT01", nameMs: "Buku Garis Satu", nameZh: "单线练习簿 (Single Line)", unitPrice: 1.2, orderedQty: 12, packedQty: 12, group: "set_a" },
        { skuId: "BT02", nameMs: "Buku Petak Kecil", nameZh: "小方格练习簿", unitPrice: 1.2, orderedQty: 8, packedQty: 8, group: "set_a" },
        { skuId: "BT03", nameMs: "Buku Panjang Lestari Madani Pahang - MPSM", nameZh: "长练习簿 (Madani Pahang)", unitPrice: 2.8, orderedQty: 10, packedQty: 10, group: "set_a" },
        { skuId: "BT04", nameMs: "Buku Nota Sains", nameZh: "科学笔记簿", unitPrice: 2.8, orderedQty: 5, packedQty: 5, group: "set_a" },
        { skuId: "BT05", nameMs: "Buku Foolscap Logo Sekolah", nameZh: "校徽大本簿 (Foolscap)", unitPrice: 6.9, orderedQty: 3, packedQty: 3, group: "set_a" },
        { skuId: "BT06", nameMs: "Kertas Kajang (Test Pad)", nameZh: "考试纸 (Test Pad)", unitPrice: 4.5, orderedQty: 2, packedQty: 2, group: "set_a" },
        { skuId: "F1BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T1)", nameZh: "中一 国文作业", unitPrice: 15.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1BI", nameMs: "Modul Aktiviti - English (T1)", nameZh: "中一 英文作业", unitPrice: 12.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1SN", nameMs: "Modul Aktiviti - Sains (T1)", nameZh: "中一 科学作业", unitPrice: 15.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1MT", nameMs: "Modul Aktiviti - Matematik (T1)", nameZh: "中一 数学作业", unitPrice: 12.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1SJ", nameMs: "Modul Aktiviti - Sejarah (T1)", nameZh: "中一 历史作业", unitPrice: 12.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1GEO", nameMs: "Modul Aktiviti - Geografi (T1)", nameZh: "中一 地理作业", unitPrice: 11.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1PSV", nameMs: "Modul Aktiviti - Pendidikan Seni Visual (T1)", nameZh: "中一 美术作业", unitPrice: 14.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T1)", nameZh: "中一 体育作业", unitPrice: 11.9, orderedQty: 1, packedQty: 1, group: "set_b" },
        { skuId: "F1PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T1)", nameZh: "中一 道德教育作业", unitPrice: 11.9, orderedQty: 1, packedQty: 1, group: "option" },
        { skuId: "F1BC", nameMs: "Modul Aktiviti - Bahasa Cina (T1)", nameZh: "中一 华文作业", unitPrice: 10.6, orderedQty: 1, packedQty: 1, group: "option" },
      ],
    },
    {
      id: "parcel-demo-2",
      childName: "Tan Mei Ling",
      className: "4SM",
      formLevel: "F4",
      items: [
        { skuId: "BT01", nameMs: "Buku Garis Satu", nameZh: "单线练习簿 (Single Line)", unitPrice: 1.2, orderedQty: 10, packedQty: 10, group: "custom_a" },
        { skuId: "F4BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T4)", nameZh: "中四 国文作业", unitPrice: 15.9, orderedQty: 1, packedQty: 1, group: "custom_b" },
        { skuId: "F4KIM", nameMs: "Modul Aktiviti - Kimia (T4)", nameZh: "中四 化学作业", unitPrice: 16.9, orderedQty: 1, packedQty: 1, group: "custom_b" },
        { skuId: "F4AM1", nameMs: "Modul Aktiviti - Matematik Tambahan (1) (T4)", nameZh: "中四 高级数学作业 (1) RM13.90", unitPrice: 13.9, orderedQty: 1, packedQty: 1, group: "custom_b" },
      ],
    },
  ];

  const inv = buildDefaultInventoryDoc(FALLBACK_CATALOG_ITEMS);
  const demand = aggregateOrderSkuMap(sampleParcels, "orderedQty");
  for (const [id, qty] of demand.entries()) {
    inv.stock[id] = Math.max(0, (inv.stock[id] ?? 0) - qty);
  }
  const totals = computeOrderTotals(sampleParcels);

  const demoOrder: Order = {
    id: "ord_demo_001",
    queueNumber: 1,
    queueCode: "#001",
    parentUid: demoParentUid,
    parentEmail: demoParentEmail,
    parentName: "Tan Ah Kow (示范家长)",
    parentPhone: demoParentPhone,
    status: "pending",
    parcels: sampleParcels,
    totalOrdered: totals.totalOrdered,
    totalPacked: totals.totalPacked,
    hasAdjustments: false,
    whatsappNotified: false,
    needsUnpack: false,
    stockReturned: false,
    sheetSynced: false,
    labelPrinted: false,
    source: "online",
    createdAt: now - 1000 * 60 * 12,
    updatedAt: now - 1000 * 60 * 12,
  };

  return {
    inventory: inv,
    orders: [demoOrder],
    queue: { lastNumber: 1, pendingNumbers: [1] },
    accounts: {
      [phoneToSyntheticEmail("60190000001")]: {
        profile: {
          uid: "admin_smkap",
          role: "admin",
          name: "Admin Koperasi",
          phone: "60190000001",
          email: phoneToSyntheticEmail("60190000001"),
          createdAt: now,
        },
        password: "admin123",
      },
      [phoneToSyntheticEmail("60190000002")]: {
        profile: {
          uid: "staff_smkap",
          role: "staff",
          name: "Staf Koperasi",
          phone: "60190000002",
          email: phoneToSyntheticEmail("60190000002"),
          createdAt: now,
        },
        password: "staff123",
      },
      [demoParentEmail]: {
        profile: {
          uid: demoParentUid,
          role: "parent",
          name: "Tan Ah Kow (示范家长)",
          phone: demoParentPhone,
          email: demoParentEmail,
          createdAt: now,
        },
        password: "123456",
      },
    },
  };
}

function readDb(): LocalDb {
  if (typeof window === "undefined") return createInitialDb();
  const raw = window.localStorage.getItem(DB_KEY);
  if (!raw) {
    const seeded = createInitialDb();
    window.localStorage.setItem(DB_KEY, JSON.stringify(seeded));
    return seeded;
  }
  try {
    return JSON.parse(raw) as LocalDb;
  } catch {
    const seeded = createInitialDb();
    window.localStorage.setItem(DB_KEY, JSON.stringify(seeded));
    return seeded;
  }
}

function writeDb(db: LocalDb) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DB_KEY, JSON.stringify(db));
  getChannel()?.postMessage({ type: "sync", ts: Date.now() });
  notifyAll();
}

function readSession(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

function writeSession(profile: UserProfile | null) {
  if (typeof window === "undefined") return;
  if (profile) {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
  } else {
    window.localStorage.removeItem(SESSION_KEY);
  }
  notifyAll();
}

function subscribe(fn: () => void): () => void {
  getChannel();
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === DB_KEY || e.key === SESSION_KEY) fn();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  fn();
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function trySheetSync(order: Order) {
  syncOrderToGoogleSheet(order)
    .then((res) => {
      if (res.ok) {
        const db = readDb();
        const o = db.orders.find((x) => x.id === order.id);
        if (o) {
          o.sheetSynced = true;
          writeDb(db);
        }
      }
    })
    .catch(() => {});
}

export const localStore: KoperasiStore = {
  mode: "local",

  subscribeAuth(cb) {
    return subscribe(() => cb(readSession()));
  },

  async registerParent({ phone, name, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    if (password.length < 6) throw new Error("WEAK_PASSWORD");

    const db = readDb();
    const email = phoneToSyntheticEmail(v.normalized);
    if (db.accounts[email]) throw new Error("PHONE_ALREADY_REGISTERED");

    const profile: UserProfile = {
      uid: `parent_${v.normalized}`,
      role: "parent",
      name: name.trim() || v.display,
      phone: v.normalized,
      email,
      createdAt: Date.now(),
    };
    db.accounts[email] = { profile, password };
    writeDb(db);
    writeSession(profile);
    return profile;
  },

  async loginParent({ phone, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    const db = readDb();
    const email = phoneToSyntheticEmail(v.normalized);
    const acc = db.accounts[email];
    if (!acc || acc.password !== password) throw new Error("INVALID_CREDENTIALS");
    writeSession(acc.profile);
    return acc.profile;
  },

  async loginStaff({ phone, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    const db = readDb();
    const key = phoneToSyntheticEmail(v.normalized);
    const acc = db.accounts[key];
    if (
      !acc ||
      acc.password !== password ||
      (acc.profile.role !== "staff" && acc.profile.role !== "admin")
    ) {
      throw new Error("INVALID_CREDENTIALS");
    }
    writeSession(acc.profile);
    return acc.profile;
  },

  async logout() {
    writeSession(null);
  },

  async getLiveInventory() {
    return readDb().inventory;
  },

  subscribeLiveInventory(cb) {
    return subscribe(() => cb(readDb().inventory));
  },

  async getQueueState() {
    return readDb().queue;
  },

  subscribeQueueState(cb) {
    return subscribe(() => cb(readDb().queue));
  },

  async getParentOrders(parentEmail) {
    const target = parentEmail.toLowerCase();
    return readDb()
      .orders.filter((o) => o.parentEmail.toLowerCase() === target)
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  subscribeActiveOrders(cb) {
    return subscribe(() => {
      const list = readDb()
        .orders.filter(
          (o) =>
            o.status === "pending" ||
            o.status === "accepted" ||
            o.status === "ready" ||
            o.needsUnpack
        )
        .sort((a, b) => a.queueNumber - b.queueNumber);
      cb(list);
    });
  },

  async getRecentCompletedOrders(max = 30) {
    return readDb()
      .orders.filter((o) => o.status === "completed")
      .sort((a, b) => b.queueNumber - a.queueNumber)
      .slice(0, max);
  },

  async placeOrder(input: PlaceOrderInput) {
    const db = readDb();
    if (db.inventory.ordersPaused && input.source === "online") {
      throw new Error("ORDERS_PAUSED");
    }

    const demand = aggregateOrderSkuMap(input.parcels, "orderedQty");
    if (demand.size === 0) throw new Error("EMPTY_ORDER");

    const shortages: StockShortage[] = [];
    for (const [skuId, requested] of demand.entries()) {
      const isInactive = Boolean(db.inventory.inactive?.[skuId]);
      const curr = db.inventory.stock[skuId] ?? 0;
      const available = isInactive ? 0 : curr;
      if (available < requested) {
        const meta = metaById.get(skuId);
        shortages.push({
          skuId,
          nameMs: meta?.nameMs ?? skuId,
          nameZh: meta?.nameZh ?? skuId,
          requested,
          available,
        });
      }
    }
    if (shortages.length > 0) throw new InsufficientStockError(shortages);

    for (const [skuId, requested] of demand.entries()) {
      db.inventory.stock[skuId] = (db.inventory.stock[skuId] ?? 0) - requested;
    }

    const sanitizedParcels: ChildParcel[] = input.parcels.map((p) => ({
      ...p,
      items: p.items
        .filter((it) => it.orderedQty > 0)
        .map((it) => ({ ...it, packedQty: it.orderedQty })),
    }));
    const totals = computeOrderTotals(sanitizedParcels);
    const nextNum = db.queue.lastNumber + 1;
    db.queue.lastNumber = nextNum;
    db.queue.pendingNumbers = [...db.queue.pendingNumbers, nextNum];

    const normalizedPhone = normalizeMalaysiaPhone(input.parentPhone);
    const now = Date.now();
    const order: Order = {
      id: `ord_${now}_${nextNum}`,
      queueNumber: nextNum,
      queueCode: formatQueueCode(nextNum),
      parentUid: input.parentUid,
      parentEmail: (
        input.parentEmail || phoneToSyntheticEmail(normalizedPhone)
      ).toLowerCase(),
      parentName: input.parentName.trim(),
      parentPhone: normalizedPhone,
      status: "pending",
      parcels: sanitizedParcels,
      totalOrdered: totals.totalOrdered,
      totalPacked: totals.totalPacked,
      hasAdjustments: false,
      whatsappNotified: false,
      needsUnpack: false,
      stockReturned: false,
      sheetSynced: false,
      labelPrinted: false,
      source: input.source,
      createdAt: now,
      updatedAt: now,
    };

    db.inventory.updatedAt = now;
    db.orders.push(order);
    writeDb(db);
    trySheetSync(order);
    return order;
  },

  async editPendingOrder({ orderId, parcels }) {
    const db = readDb();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error("ORDER_NOT_FOUND");
    const current = db.orders[idx];
    if (current.status !== "pending") throw new OrderLockedError();

    const oldMap = aggregateOrderSkuMap(current.parcels, "orderedQty");
    const newMap = aggregateOrderSkuMap(parcels, "orderedQty");
    if (newMap.size === 0) throw new Error("EMPTY_ORDER");

    const allIds = Array.from(new Set([...oldMap.keys(), ...newMap.keys()]));
    const shortages: StockShortage[] = [];
    for (const skuId of allIds) {
      const oldQty = oldMap.get(skuId) ?? 0;
      const newQty = newMap.get(skuId) ?? 0;
      const delta = newQty - oldQty;
      if (delta > 0) {
        const availExtra = db.inventory.inactive?.[skuId]
          ? 0
          : (db.inventory.stock[skuId] ?? 0);
        if (availExtra < delta) {
          const meta = metaById.get(skuId);
          shortages.push({
            skuId,
            nameMs: meta?.nameMs ?? skuId,
            nameZh: meta?.nameZh ?? skuId,
            requested: newQty,
            available: oldQty + availExtra,
          });
        }
      }
    }
    if (shortages.length > 0) throw new InsufficientStockError(shortages);

    for (const skuId of allIds) {
      const delta = (newMap.get(skuId) ?? 0) - (oldMap.get(skuId) ?? 0);
      db.inventory.stock[skuId] = (db.inventory.stock[skuId] ?? 0) - delta;
    }

    const sanitizedParcels: ChildParcel[] = parcels.map((p) => ({
      ...p,
      items: p.items
        .filter((it) => it.orderedQty > 0)
        .map((it) => ({ ...it, packedQty: it.orderedQty })),
    }));
    const totals = computeOrderTotals(sanitizedParcels);
    const now = Date.now();
    const updated: Order = {
      ...current,
      parcels: sanitizedParcels,
      totalOrdered: totals.totalOrdered,
      totalPacked: totals.totalPacked,
      hasAdjustments: false,
      sheetSynced: false,
      updatedAt: now,
    };
    db.orders[idx] = updated;
    db.inventory.updatedAt = now;
    writeDb(db);
    trySheetSync(updated);
    return updated;
  },

  async acceptOrder({ orderId, staffName }) {
    const db = readDb();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error("ORDER_NOT_FOUND");
    const order = db.orders[idx];
    if (order.status !== "pending") {
      throw new OrderLockedError("ORDER_ALREADY_ACCEPTED");
    }

    const now = Date.now();
    const updated: Order = {
      ...order,
      status: "accepted",
      acceptedBy: staffName,
      acceptedAt: now,
      sheetSynced: false,
      updatedAt: now,
    };
    db.orders[idx] = updated;
    db.queue.pendingNumbers = db.queue.pendingNumbers.filter(
      (n) => n !== order.queueNumber
    );
    writeDb(db);
    trySheetSync(updated);
    return updated;
  },

  async staffAdjustOrderItems({ orderId, adjustments }) {
    const db = readDb();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error("ORDER_NOT_FOUND");
    const order = db.orders[idx];
    if (order.status === "completed" || order.status === "cancelled") {
      throw new OrderLockedError();
    }

    const adjByKey = new Map<string, StaffAdjustItemPayload>();
    for (const a of adjustments) {
      adjByKey.set(`${a.parcelId}::${a.skuId}`, a);
    }

    const stockDelta = new Map<string, number>();
    const zeroOutSet = new Set<string>();

    const updatedParcels: ChildParcel[] = order.parcels.map((parcel) => ({
      ...parcel,
      items: parcel.items.map((item) => {
        const adj = adjByKey.get(`${parcel.id}::${item.skuId}`);
        if (!adj) return item;
        const nextPacked = Math.max(0, Math.floor(adj.newPackedQty));
        const diff = nextPacked - item.packedQty;
        if (diff > 0) {
          stockDelta.set(item.skuId, (stockDelta.get(item.skuId) ?? 0) + diff);
        } else if (diff < 0) {
          if (adj.reason !== "out_of_stock") {
            stockDelta.set(item.skuId, (stockDelta.get(item.skuId) ?? 0) + diff);
          } else if (adj.zeroOutStock) {
            zeroOutSet.add(item.skuId);
          }
        }
        return {
          ...item,
          packedQty: nextPacked,
          reason: nextPacked === item.orderedQty ? "" : adj.reason,
        };
      }),
    }));

    const shortages: StockShortage[] = [];
    for (const [skuId, delta] of stockDelta.entries()) {
      const curr = db.inventory.stock[skuId] ?? 0;
      if (delta > 0 && curr < delta) {
        const meta = metaById.get(skuId);
        shortages.push({
          skuId,
          nameMs: meta?.nameMs ?? skuId,
          nameZh: meta?.nameZh ?? skuId,
          requested: delta,
          available: curr,
        });
      }
    }
    if (shortages.length > 0) throw new InsufficientStockError(shortages);

    for (const [skuId, delta] of stockDelta.entries()) {
      if (!zeroOutSet.has(skuId)) {
        db.inventory.stock[skuId] = Math.max(
          0,
          (db.inventory.stock[skuId] ?? 0) - delta
        );
      }
    }
    for (const skuId of zeroOutSet) {
      db.inventory.stock[skuId] = 0;
    }

    const totals = computeOrderTotals(updatedParcels);
    const now = Date.now();
    const updated: Order = {
      ...order,
      parcels: updatedParcels,
      totalOrdered: totals.totalOrdered,
      totalPacked: totals.totalPacked,
      hasAdjustments: totals.hasAdjustments,
      sheetSynced: false,
      labelPrinted: false,
      updatedAt: now,
    };
    db.orders[idx] = updated;
    db.inventory.updatedAt = now;
    writeDb(db);
    trySheetSync(updated);
    return updated;
  },

  async markOrderReady(orderId) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;
    const now = Date.now();
    order.status = "ready";
    order.readyAt = now;
    order.sheetSynced = false;
    order.updatedAt = now;
    writeDb(db);
    trySheetSync(order);
    return order;
  },

  async markWhatsappNotified(orderId) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return;
    const now = Date.now();
    order.whatsappNotified = true;
    order.whatsappNotifiedAt = now;
    order.updatedAt = now;
    writeDb(db);
  },

  async completeOrder({ orderId, paymentMethod, staffName }) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;
    const now = Date.now();
    order.status = "completed";
    order.paymentMethod = paymentMethod;
    order.completedBy = staffName;
    order.completedAt = now;
    order.sheetSynced = false;
    order.updatedAt = now;
    writeDb(db);
    trySheetSync(order);
    return order;
  },

  async cancelOrder({ orderId, cancelledBy, reason }) {
    const db = readDb();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error("ORDER_NOT_FOUND");
    const order = db.orders[idx];
    if (order.status === "completed") throw new OrderLockedError("ORDER_COMPLETED");
    if (order.status === "cancelled") return order;

    const now = Date.now();
    const wasPending = order.status === "pending";
    const packedMap = aggregateOrderSkuMap(order.parcels, "packedQty");

    if (wasPending) {
      for (const [skuId, qty] of packedMap.entries()) {
        db.inventory.stock[skuId] = (db.inventory.stock[skuId] ?? 0) + qty;
      }
      db.queue.pendingNumbers = db.queue.pendingNumbers.filter(
        (n) => n !== order.queueNumber
      );
    }

    const updated: Order = {
      ...order,
      status: "cancelled",
      cancelledBy,
      cancelReason: reason || "",
      needsUnpack: !wasPending && packedMap.size > 0,
      stockReturned: wasPending || packedMap.size === 0,
      sheetSynced: false,
      cancelledAt: now,
      updatedAt: now,
    };
    db.orders[idx] = updated;
    db.inventory.updatedAt = now;
    writeDb(db);
    trySheetSync(updated);
    return updated;
  },

  async confirmUnpackReturnStock(orderId) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (
      !order ||
      order.status !== "cancelled" ||
      !order.needsUnpack ||
      order.stockReturned
    ) {
      return;
    }
    const packedMap = aggregateOrderSkuMap(order.parcels, "packedQty");
    for (const [skuId, qty] of packedMap.entries()) {
      db.inventory.stock[skuId] = (db.inventory.stock[skuId] ?? 0) + qty;
    }
    const now = Date.now();
    order.needsUnpack = false;
    order.stockReturned = true;
    order.updatedAt = now;
    db.inventory.updatedAt = now;
    writeDb(db);
  },

  async markOrderSheetSynced(orderId) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (order) {
      order.sheetSynced = true;
      writeDb(db);
    }
  },

  async setOrderLabelPrinted(orderId, printed) {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (order) {
      const now = Date.now();
      order.labelPrinted = printed;
      order.labelPrintedAt = printed ? now : 0;
      order.updatedAt = now;
      writeDb(db);
    }
  },

  async updateInventoryStock(skuId, stock) {
    const db = readDb();
    db.inventory.stock[skuId] = Math.max(0, Math.floor(stock));
    db.inventory.updatedAt = Date.now();
    writeDb(db);
  },

  async toggleSkuActive(skuId, active) {
    const db = readDb();
    if (!db.inventory.inactive) db.inventory.inactive = {};
    db.inventory.inactive[skuId] = !active;
    db.inventory.updatedAt = Date.now();
    writeDb(db);
  },

  async updateInventorySettings(patch) {
    const db = readDb();
    Object.assign(db.inventory, patch, { updatedAt: Date.now() });
    writeDb(db);
  },

  async syncCatalogToInventory(items: CatalogItemDef[]) {
    const db = readDb();
    let added = 0;
    for (const item of items) {
      if (typeof db.inventory.stock[item.id] !== "number") {
        db.inventory.stock[item.id] = item.initialStock;
        added += 1;
      }
    }
    db.inventory.updatedAt = Date.now();
    writeDb(db);
    return added;
  },

  resetDemoData() {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(DB_KEY);
    window.localStorage.removeItem(SESSION_KEY);
    readDb();
    notifyAll();
  },
};
