"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  buildDefaultInventoryDoc,
  DEFAULT_SETTINGS,
  FALLBACK_CATALOG_ITEMS,
  fetchLatestItemsJson,
  mergeCatalogWithInventory,
} from "@/lib/catalog";
import { koperasiStore, type QueueState } from "@/lib/store";
import type {
  CatalogItemDef,
  Language,
  LiveInventoryDoc,
  SkuItem,
  SystemSettings,
  UserProfile,
} from "@/lib/types";

interface AppContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  toggleLang: () => void;
  user: UserProfile | null;
  authLoading: boolean;
  catalogItems: CatalogItemDef[];
  catalogVersion: string;
  inventory: LiveInventoryDoc;
  skus: SkuItem[];
  skuMap: Map<string, SkuItem>;
  settings: SystemSettings;
  queueState: QueueState;
  refreshInventoryAndCatalog: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);
const LANG_KEY = "smkap_koperasi_lang";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>("zh");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [catalogItems, setCatalogItems] = useState<CatalogItemDef[]>(
    FALLBACK_CATALOG_ITEMS
  );
  const [catalogVersion, setCatalogVersion] = useState("2027-v1");
  const [inventory, setInventory] = useState<LiveInventoryDoc>(() =>
    buildDefaultInventoryDoc(FALLBACK_CATALOG_ITEMS)
  );
  const [queueState, setQueueState] = useState<QueueState>({
    lastNumber: 0,
    pendingNumbers: [],
  });

  useEffect(() => {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "ms") setLangState(saved);
  }, []);

  const setLang = (next: Language) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANG_KEY, next);
    }
  };

  const toggleLang = () => setLang(lang === "zh" ? "ms" : "zh");

  // Always load the latest public/items.json (no-store + timestamp) + 1-doc live inventory on open!
  const refreshInventoryAndCatalog = useCallback(async () => {
    const [{ items, version }, inv, q] = await Promise.all([
      fetchLatestItemsJson(),
      koperasiStore.getLiveInventory(),
      koperasiStore.getQueueState(),
    ]);
    setCatalogItems(items);
    setCatalogVersion(version);
    setInventory(inv);
    setQueueState(q);
  }, []);

  useEffect(() => {
    const unsubAuth = koperasiStore.subscribeAuth((u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubAuth();
  }, []);

  // Load fresh items.json + 1 single getDoc on mount for parents (ZERO realtime fan-out!)
  // Staff/Admin get a live 1-doc subscription to inventory/live
  useEffect(() => {
    refreshInventoryAndCatalog();

    if (user && (user.role === "staff" || user.role === "admin")) {
      const unsubInv = koperasiStore.subscribeLiveInventory(setInventory);
      const unsubQueue = koperasiStore.subscribeQueueState(setQueueState);
      return () => {
        unsubInv();
        unsubQueue();
      };
    }
  }, [user, refreshInventoryAndCatalog]);

  const skus = useMemo(
    () => mergeCatalogWithInventory(catalogItems, inventory),
    [catalogItems, inventory]
  );

  const skuMap = useMemo(() => new Map(skus.map((s) => [s.id, s])), [skus]);

  const settings = useMemo<SystemSettings>(
    () => ({
      ...DEFAULT_SETTINGS,
      ordersPaused: inventory.ordersPaused,
      bannerZh: inventory.bannerZh ?? DEFAULT_SETTINGS.bannerZh,
      bannerMs: inventory.bannerMs ?? DEFAULT_SETTINGS.bannerMs,
    }),
    [inventory]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      user,
      authLoading,
      catalogItems,
      catalogVersion,
      inventory,
      skus,
      skuMap,
      settings,
      queueState,
      refreshInventoryAndCatalog,
    }),
    [
      lang,
      user,
      authLoading,
      catalogItems,
      catalogVersion,
      inventory,
      skus,
      skuMap,
      settings,
      queueState,
      refreshInventoryAndCatalog,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
