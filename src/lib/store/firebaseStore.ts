import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  aggregateOrderSkuMap,
  buildDefaultInventoryDoc,
  computeOrderTotals,
  FALLBACK_CATALOG_ITEMS,
} from "../catalog";
import { getFirebaseClient } from "../firebase/client";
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

const INVENTORY_DOC = ["inventory", "live"] as const;
const QUEUE_DOC = ["counters", "packingQueue"] as const;

const itemMetaMap = new Map(FALLBACK_CATALOG_ITEMS.map((i) => [i.id, i]));

function fireSheetSync(order: Order) {
  syncOrderToGoogleSheet(order)
    .then(async (res) => {
      if (res.ok) {
        const { db } = getFirebaseClient();
        await updateDoc(doc(db, "orders", order.id), {
          sheetSynced: true,
        }).catch(() => {});
      }
    })
    .catch(() => {});
}

export const firebaseStore: KoperasiStore = {
  mode: "firebase",

  subscribeAuth(cb) {
    const { auth, db } = getFirebaseClient();
    return onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        cb(null);
        return;
      }
      try {
        const snap = await getDoc(doc(db, "users", fbUser.uid));
        if (snap.exists()) {
          cb(snap.data() as UserProfile);
          return;
        }
        const email = (fbUser.email || "").toLowerCase();
        const isParent = email.endsWith("@parent.smkap.local");
        const phone = isParent ? email.split("@")[0] : undefined;
        cb({
          uid: fbUser.uid,
          role: isParent ? "parent" : "staff",
          name: fbUser.displayName || phone || email,
          phone,
          email,
          createdAt: Date.now(),
        });
      } catch {
        cb(null);
      }
    });
  },

  async registerParent({ phone, name, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    if (password.length < 6) throw new Error("WEAK_PASSWORD");

    const { auth, db } = getFirebaseClient();
    const email = phoneToSyntheticEmail(v.normalized);
    // Firebase Auth automatically blocks duplicate phone registration!
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const cleanName = name.trim() || v.display;
    await updateProfile(cred.user, { displayName: cleanName });

    const profile: UserProfile = {
      uid: cred.user.uid,
      role: "parent",
      name: cleanName,
      phone: v.normalized,
      email,
      createdAt: Date.now(),
    };
    await setDoc(doc(db, "users", cred.user.uid), profile);
    return profile;
  },

  async loginParent({ phone, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    const { auth, db } = getFirebaseClient();
    const email = phoneToSyntheticEmail(v.normalized);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const snap = await getDoc(doc(db, "users", cred.user.uid));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    return {
      uid: cred.user.uid,
      role: "parent",
      name: cred.user.displayName || v.display,
      phone: v.normalized,
      email,
      createdAt: Date.now(),
    };
  },

  async loginStaff({ phone, password }) {
    const v = validateMalaysiaPhone(phone);
    if (!v.valid) throw new Error("INVALID_PHONE");
    const { auth, db } = getFirebaseClient();
    const syntheticEmail = phoneToSyntheticEmail(v.normalized);
    const cred = await signInWithEmailAndPassword(auth, syntheticEmail, password);
    const snap = await getDoc(doc(db, "users", cred.user.uid));
    if (!snap.exists()) {
      await signOut(auth);
      throw new Error("NOT_STAFF");
    }
    const profile = snap.data() as UserProfile;
    if (profile.role !== "staff" && profile.role !== "admin") {
      await signOut(auth);
      throw new Error("NOT_STAFF");
    }
    return profile;
  },

  async logout() {
    const { auth } = getFirebaseClient();
    await signOut(auth);
  },

  // 1 SINGLE READ for Parent page load!
  async getLiveInventory() {
    const { db } = getFirebaseClient();
    const snap = await getDoc(doc(db, ...INVENTORY_DOC));
    if (snap.exists()) {
      return {
        ...buildDefaultInventoryDoc(),
        ...(snap.data() as Partial<LiveInventoryDoc>),
      };
    }
    return buildDefaultInventoryDoc();
  },

  // 1 SINGLE DOC listener for Staff console
  subscribeLiveInventory(cb) {
    const { db } = getFirebaseClient();
    return onSnapshot(doc(db, ...INVENTORY_DOC), (snap) => {
      if (snap.exists()) {
        cb({
          ...buildDefaultInventoryDoc(),
          ...(snap.data() as Partial<LiveInventoryDoc>),
        });
      } else {
        cb(buildDefaultInventoryDoc());
      }
    });
  },

  async getQueueState() {
    const { db } = getFirebaseClient();
    const snap = await getDoc(doc(db, ...QUEUE_DOC));
    if (snap.exists()) {
      const data = snap.data() as Partial<QueueState>;
      return {
        lastNumber: data.lastNumber ?? 0,
        pendingNumbers: Array.isArray(data.pendingNumbers)
          ? data.pendingNumbers
          : [],
      };
    }
    return { lastNumber: 0, pendingNumbers: [] };
  },

  subscribeQueueState(cb) {
    const { db } = getFirebaseClient();
    return onSnapshot(doc(db, ...QUEUE_DOC), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<QueueState>;
        cb({
          lastNumber: data.lastNumber ?? 0,
          pendingNumbers: Array.isArray(data.pendingNumbers)
            ? data.pendingNumbers
            : [],
        });
      } else {
        cb({ lastNumber: 0, pendingNumbers: [] });
      }
    });
  },

  // On-demand read of parent's own orders by canonical parentEmail (survives password reset!)
  // Uses single-field filter + client sort so ZERO Firestore composite indexes are required!
  async getParentOrders(parentEmail) {
    const { db } = getFirebaseClient();
    const q = query(
      collection(db, "orders"),
      where("parentEmail", "==", parentEmail.toLowerCase())
    );
    const snap = await getDocs(q);
    const list: Order[] = [];
    snap.forEach((d) => list.push(d.data() as Order));
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  },

  // Staff ONLY listens to active orders + pending-unpack orders (NEVER hundreds of completed old orders!)
  subscribeActiveOrders(cb) {
    const { db } = getFirebaseClient();
    const activeMap = new Map<string, Order>();
    const unpackMap = new Map<string, Order>();

    const emit = () => {
      const merged = new Map<string, Order>();
      activeMap.forEach((v, k) => merged.set(k, v));
      unpackMap.forEach((v, k) => merged.set(k, v));
      const sorted = Array.from(merged.values()).sort(
        (a, b) => a.queueNumber - b.queueNumber
      );
      cb(sorted);
    };

    const qActive = query(
      collection(db, "orders"),
      where("status", "in", ["pending", "accepted", "ready"])
    );
    const qUnpack = query(
      collection(db, "orders"),
      where("needsUnpack", "==", true)
    );

    const unsub1 = onSnapshot(qActive, (snap) => {
      activeMap.clear();
      snap.forEach((d) => activeMap.set(d.id, d.data() as Order));
      emit();
    });
    const unsub2 = onSnapshot(qUnpack, (snap) => {
      unpackMap.clear();
      snap.forEach((d) => unpackMap.set(d.id, d.data() as Order));
      emit();
    });

    return () => {
      unsub1();
      unsub2();
    };
  },

  async getRecentCompletedOrders(max = 30) {
    const { db } = getFirebaseClient();
    // Single-field filter + client sort -> zero composite index required!
    const q = query(
      collection(db, "orders"),
      where("status", "==", "completed"),
      limit(200)
    );
    const snap = await getDocs(q);
    const list: Order[] = [];
    snap.forEach((d) => list.push(d.data() as Order));
    list.sort((a, b) => b.queueNumber - a.queueNumber);
    return list.slice(0, max);
  },

  async placeOrder(input: PlaceOrderInput) {
    const { db } = getFirebaseClient();
    const normalizedPhone = normalizeMalaysiaPhone(input.parentPhone);
    const parentEmail =
      input.parentEmail || phoneToSyntheticEmail(normalizedPhone);
    const demand = aggregateOrderSkuMap(input.parcels, "orderedQty");
    if (demand.size === 0) throw new Error("EMPTY_ORDER");

    const invRef = doc(db, ...INVENTORY_DOC);
    const queueRef = doc(db, ...QUEUE_DOC);
    const orderRef = doc(collection(db, "orders"));

    const createdOrder = await runTransaction(db, async (tx) => {
      // ONLY 2 READS inside transaction regardless of how many books!
      const [invSnap, queueSnap] = await Promise.all([
        tx.get(invRef),
        tx.get(queueRef),
      ]);

      const inv = invSnap.exists()
        ? (invSnap.data() as LiveInventoryDoc)
        : buildDefaultInventoryDoc();

      if (inv.ordersPaused && input.source === "online") {
        throw new Error("ORDERS_PAUSED");
      }

      const shortages: StockShortage[] = [];
      const nextStock = { ...(inv.stock || {}) };

      for (const [skuId, requested] of demand.entries()) {
        const isInactive = Boolean(inv.inactive?.[skuId]);
        const currentStock =
          typeof nextStock[skuId] === "number" ? nextStock[skuId] : 0;
        const available = isInactive ? 0 : currentStock;

        if (available < requested) {
          const meta = itemMetaMap.get(skuId);
          shortages.push({
            skuId,
            nameMs: meta?.nameMs ?? skuId,
            nameZh: meta?.nameZh ?? skuId,
            requested,
            available,
          });
        } else {
          nextStock[skuId] = currentStock - requested;
        }
      }

      if (shortages.length > 0) {
        throw new InsufficientStockError(shortages);
      }

      const sanitizedParcels: ChildParcel[] = input.parcels.map((p) => ({
        ...p,
        items: p.items
          .filter((it) => it.orderedQty > 0)
          .map((it) => ({ ...it, packedQty: it.orderedQty })),
      }));

      const totals = computeOrderTotals(sanitizedParcels);
      const qData = queueSnap.exists()
        ? (queueSnap.data() as QueueState)
        : { lastNumber: 0, pendingNumbers: [] };
      const nextNum = (qData.lastNumber ?? 0) + 1;
      const pendingNumbers = [...(qData.pendingNumbers ?? []), nextNum];
      const now = Date.now();

      const newOrder: Order = {
        id: orderRef.id,
        queueNumber: nextNum,
        queueCode: formatQueueCode(nextNum),
        parentUid: input.parentUid,
        parentEmail: parentEmail.toLowerCase(),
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

      // ONLY 3 WRITES atomically!
      tx.set(invRef, { ...inv, stock: nextStock, updatedAt: now }, { merge: true });
      tx.set(queueRef, { lastNumber: nextNum, pendingNumbers }, { merge: true });
      tx.set(orderRef, newOrder);

      return newOrder;
    });

    fireSheetSync(createdOrder);
    return createdOrder;
  },

  async editPendingOrder({ orderId, parcels }) {
    const { db } = getFirebaseClient();
    const orderRef = doc(db, "orders", orderId);
    const invRef = doc(db, ...INVENTORY_DOC);

    const updatedOrder = await runTransaction(db, async (tx) => {
      const [orderSnap, invSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(invRef),
      ]);
      if (!orderSnap.exists()) throw new Error("ORDER_NOT_FOUND");
      const currentOrder = orderSnap.data() as Order;
      if (currentOrder.status !== "pending") throw new OrderLockedError();

      const inv = invSnap.exists()
        ? (invSnap.data() as LiveInventoryDoc)
        : buildDefaultInventoryDoc();

      const oldMap = aggregateOrderSkuMap(currentOrder.parcels, "orderedQty");
      const newMap = aggregateOrderSkuMap(parcels, "orderedQty");
      if (newMap.size === 0) throw new Error("EMPTY_ORDER");

      const allIds = Array.from(new Set([...oldMap.keys(), ...newMap.keys()]));
      const nextStock = { ...(inv.stock || {}) };
      const shortages: StockShortage[] = [];

      for (const skuId of allIds) {
        const oldQty = oldMap.get(skuId) ?? 0;
        const newQty = newMap.get(skuId) ?? 0;
        const delta = newQty - oldQty;
        const currentStock =
          typeof nextStock[skuId] === "number" ? nextStock[skuId] : 0;

        if (delta > 0) {
          const availExtra = inv.inactive?.[skuId] ? 0 : currentStock;
          if (availExtra < delta) {
            const meta = itemMetaMap.get(skuId);
            shortages.push({
              skuId,
              nameMs: meta?.nameMs ?? skuId,
              nameZh: meta?.nameZh ?? skuId,
              requested: newQty,
              available: oldQty + availExtra,
            });
          } else {
            nextStock[skuId] = currentStock - delta;
          }
        } else if (delta < 0) {
          nextStock[skuId] = currentStock - delta; // returns stock
        }
      }

      if (shortages.length > 0) {
        throw new InsufficientStockError(shortages);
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
        ...currentOrder,
        parcels: sanitizedParcels,
        totalOrdered: totals.totalOrdered,
        totalPacked: totals.totalPacked,
        hasAdjustments: false,
        sheetSynced: false,
        updatedAt: now,
      };

      tx.set(invRef, { stock: nextStock, updatedAt: now }, { merge: true });
      tx.set(orderRef, updated);
      return updated;
    });

    fireSheetSync(updatedOrder);
    return updatedOrder;
  },

  async acceptOrder({ orderId, staffName }) {
    const { db } = getFirebaseClient();
    const orderRef = doc(db, "orders", orderId);
    const queueRef = doc(db, ...QUEUE_DOC);

    const updated = await runTransaction(db, async (tx) => {
      const [orderSnap, queueSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(queueRef),
      ]);
      if (!orderSnap.exists()) throw new Error("ORDER_NOT_FOUND");
      const order = orderSnap.data() as Order;
      if (order.status !== "pending") {
        throw new OrderLockedError("ORDER_ALREADY_ACCEPTED");
      }

      const now = Date.now();
      const next: Order = {
        ...order,
        status: "accepted",
        acceptedBy: staffName,
        acceptedAt: now,
        sheetSynced: false,
        updatedAt: now,
      };

      const qData = queueSnap.exists()
        ? (queueSnap.data() as QueueState)
        : { lastNumber: order.queueNumber, pendingNumbers: [] };
      const pendingNumbers = (qData.pendingNumbers ?? []).filter(
        (n) => n !== order.queueNumber
      );

      tx.set(orderRef, next);
      tx.set(queueRef, { pendingNumbers }, { merge: true });
      return next;
    });

    fireSheetSync(updated);
    return updated;
  },

  async staffAdjustOrderItems({ orderId, adjustments }) {
    const { db } = getFirebaseClient();
    const orderRef = doc(db, "orders", orderId);
    const invRef = doc(db, ...INVENTORY_DOC);

    const updatedOrder = await runTransaction(db, async (tx) => {
      const [orderSnap, invSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(invRef),
      ]);
      if (!orderSnap.exists()) throw new Error("ORDER_NOT_FOUND");
      const order = orderSnap.data() as Order;
      if (order.status === "completed" || order.status === "cancelled") {
        throw new OrderLockedError();
      }

      const inv = invSnap.exists()
        ? (invSnap.data() as LiveInventoryDoc)
        : buildDefaultInventoryDoc();
      const nextStock = { ...(inv.stock || {}) };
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
              stockDelta.set(
                item.skuId,
                (stockDelta.get(item.skuId) ?? 0) + diff
              );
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
        const curr = typeof nextStock[skuId] === "number" ? nextStock[skuId] : 0;
        if (delta > 0 && curr < delta) {
          const meta = itemMetaMap.get(skuId);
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
        const curr = typeof nextStock[skuId] === "number" ? nextStock[skuId] : 0;
        if (!zeroOutSet.has(skuId)) {
          nextStock[skuId] = Math.max(0, curr - delta);
        }
      }
      for (const skuId of zeroOutSet) {
        nextStock[skuId] = 0;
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

      tx.set(invRef, { stock: nextStock, updatedAt: now }, { merge: true });
      tx.set(orderRef, updated);
      return updated;
    });

    fireSheetSync(updatedOrder);
    return updatedOrder;
  },

  async markOrderReady(orderId) {
    const { db } = getFirebaseClient();
    const ref = doc(db, "orders", orderId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const now = Date.now();
    const updated: Order = {
      ...(snap.data() as Order),
      status: "ready",
      readyAt: now,
      sheetSynced: false,
      updatedAt: now,
    };
    await updateDoc(ref, {
      status: "ready",
      readyAt: now,
      sheetSynced: false,
      updatedAt: now,
    });
    fireSheetSync(updated);
    return updated;
  },

  async markWhatsappNotified(orderId) {
    const { db } = getFirebaseClient();
    const now = Date.now();
    await updateDoc(doc(db, "orders", orderId), {
      whatsappNotified: true,
      whatsappNotifiedAt: now,
      updatedAt: now,
    });
  },

  async completeOrder({ orderId, paymentMethod, staffName }) {
    const { db } = getFirebaseClient();
    const ref = doc(db, "orders", orderId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const now = Date.now();
    const updated: Order = {
      ...(snap.data() as Order),
      status: "completed",
      paymentMethod,
      completedBy: staffName,
      completedAt: now,
      sheetSynced: false,
      updatedAt: now,
    };
    await updateDoc(ref, {
      status: "completed",
      paymentMethod,
      completedBy: staffName,
      completedAt: now,
      sheetSynced: false,
      updatedAt: now,
    });
    fireSheetSync(updated);
    return updated;
  },

  async cancelOrder({ orderId, cancelledBy, reason }) {
    const { db } = getFirebaseClient();
    const orderRef = doc(db, "orders", orderId);
    const invRef = doc(db, ...INVENTORY_DOC);
    const queueRef = doc(db, ...QUEUE_DOC);

    const updated = await runTransaction(db, async (tx) => {
      const [orderSnap, invSnap, queueSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(invRef),
        tx.get(queueRef),
      ]);
      if (!orderSnap.exists()) throw new Error("ORDER_NOT_FOUND");
      const order = orderSnap.data() as Order;
      if (order.status === "completed") throw new OrderLockedError("ORDER_COMPLETED");
      if (order.status === "cancelled") return order;

      const now = Date.now();
      const wasPending = order.status === "pending";
      const packedMap = aggregateOrderSkuMap(order.parcels, "packedQty");

      if (wasPending) {
        const inv = invSnap.exists()
          ? (invSnap.data() as LiveInventoryDoc)
          : buildDefaultInventoryDoc();
        const nextStock = { ...(inv.stock || {}) };
        for (const [skuId, qty] of packedMap.entries()) {
          nextStock[skuId] = (nextStock[skuId] ?? 0) + qty;
        }
        tx.set(invRef, { stock: nextStock, updatedAt: now }, { merge: true });

        const qData = queueSnap.exists()
          ? (queueSnap.data() as QueueState)
          : { lastNumber: order.queueNumber, pendingNumbers: [] };
        const pendingNumbers = (qData.pendingNumbers ?? []).filter(
          (n) => n !== order.queueNumber
        );
        tx.set(queueRef, { pendingNumbers }, { merge: true });
      }

      const next: Order = {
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
      tx.set(orderRef, next);
      return next;
    });

    fireSheetSync(updated);
    return updated;
  },

  async confirmUnpackReturnStock(orderId) {
    const { db } = getFirebaseClient();
    const orderRef = doc(db, "orders", orderId);
    const invRef = doc(db, ...INVENTORY_DOC);

    await runTransaction(db, async (tx) => {
      const [orderSnap, invSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(invRef),
      ]);
      if (!orderSnap.exists()) throw new Error("ORDER_NOT_FOUND");
      const order = orderSnap.data() as Order;

      if (
        order.status !== "cancelled" ||
        !order.needsUnpack ||
        order.stockReturned
      ) {
        return;
      }

      const inv = invSnap.exists()
        ? (invSnap.data() as LiveInventoryDoc)
        : buildDefaultInventoryDoc();
      const nextStock = { ...(inv.stock || {}) };
      const packedMap = aggregateOrderSkuMap(order.parcels, "packedQty");
      for (const [skuId, qty] of packedMap.entries()) {
        nextStock[skuId] = (nextStock[skuId] ?? 0) + qty;
      }

      const now = Date.now();
      tx.set(invRef, { stock: nextStock, updatedAt: now }, { merge: true });
      tx.update(orderRef, {
        needsUnpack: false,
        stockReturned: true,
        updatedAt: now,
      });
    });
  },

  async markOrderSheetSynced(orderId) {
    const { db } = getFirebaseClient();
    await updateDoc(doc(db, "orders", orderId), { sheetSynced: true });
  },

  async setOrderLabelPrinted(orderId, printed) {
    const { db } = getFirebaseClient();
    const now = Date.now();
    await updateDoc(doc(db, "orders", orderId), {
      labelPrinted: printed,
      labelPrintedAt: printed ? now : 0,
      updatedAt: now,
    });
  },

  async updateInventoryStock(skuId, stock) {
    const { db } = getFirebaseClient();
    const clean = Math.max(0, Math.floor(stock));
    await setDoc(
      doc(db, ...INVENTORY_DOC),
      { stock: { [skuId]: clean }, updatedAt: Date.now() },
      { merge: true }
    );
  },

  async toggleSkuActive(skuId, active) {
    const { db } = getFirebaseClient();
    await setDoc(
      doc(db, ...INVENTORY_DOC),
      { inactive: { [skuId]: !active }, updatedAt: Date.now() },
      { merge: true }
    );
  },

  async updateInventorySettings(patch) {
    const { db } = getFirebaseClient();
    await setDoc(
      doc(db, ...INVENTORY_DOC),
      { ...patch, updatedAt: Date.now() },
      { merge: true }
    );
  },

  async syncCatalogToInventory(items: CatalogItemDef[]) {
    const { db } = getFirebaseClient();
    const invRef = doc(db, ...INVENTORY_DOC);
    const queueRef = doc(db, ...QUEUE_DOC);

    return runTransaction(db, async (tx) => {
      const [invSnap, queueSnap] = await Promise.all([
        tx.get(invRef),
        tx.get(queueRef),
      ]);
      const existing = invSnap.exists()
        ? (invSnap.data() as LiveInventoryDoc)
        : buildDefaultInventoryDoc([]);
      const nextStock = { ...(existing.stock || {}) };
      let added = 0;

      for (const item of items) {
        if (typeof nextStock[item.id] !== "number") {
          nextStock[item.id] = item.initialStock;
          added += 1;
        }
      }

      tx.set(
        invRef,
        {
          ...buildDefaultInventoryDoc([]),
          ...existing,
          stock: nextStock,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      if (!queueSnap.exists()) {
        tx.set(queueRef, { lastNumber: 0, pendingNumbers: [] });
      }
      return added;
    });
  },
};
