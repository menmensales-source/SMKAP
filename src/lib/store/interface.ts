import type {
  AdjustReason,
  CatalogItemDef,
  ChildParcel,
  LiveInventoryDoc,
  Order,
  PaymentMethod,
  UserProfile,
} from "../types";

export interface QueueState {
  lastNumber: number;
  pendingNumbers: number[];
}

export interface PlaceOrderInput {
  parentUid: string;
  parentEmail: string;
  parentName: string;
  parentPhone: string;
  parcels: ChildParcel[];
  source: "online" | "walk_in";
}

export interface StaffAdjustItemPayload {
  parcelId: string;
  skuId: string;
  newPackedQty: number;
  reason: AdjustReason;
  zeroOutStock?: boolean;
}

export interface KoperasiStore {
  readonly mode: "firebase" | "local";

  // Auth
  subscribeAuth(cb: (user: UserProfile | null) => void): () => void;
  registerParent(input: {
    phone: string;
    name: string;
    password: string;
  }): Promise<UserProfile>;
  loginParent(input: { phone: string; password: string }): Promise<UserProfile>;
  loginStaff(input: { phone: string; password: string }): Promise<UserProfile>;
  logout(): Promise<void>;

  // Ultra-low-read Inventory & Queue
  getLiveInventory(): Promise<LiveInventoryDoc>; // 1 read for parents!
  subscribeLiveInventory(cb: (inv: LiveInventoryDoc) => void): () => void; // 1 doc for staff!
  getQueueState(): Promise<QueueState>; // 1 read for parents!
  subscribeQueueState(cb: (state: QueueState) => void): () => void;

  // Low-read Orders
  getParentOrders(parentEmail: string): Promise<Order[]>; // on-demand (1-2 reads!)
  subscribeActiveOrders(cb: (orders: Order[]) => void): () => void; // pending/accepted/ready + needsUnpack ONLY!
  getRecentCompletedOrders(max?: number): Promise<Order[]>; // on-demand for counter reprint

  // Atomic Transactions (all on 1 single doc `inventory/live`!)
  placeOrder(input: PlaceOrderInput): Promise<Order>;
  editPendingOrder(input: {
    orderId: string;
    parcels: ChildParcel[];
  }): Promise<Order>;
  acceptOrder(input: { orderId: string; staffName: string }): Promise<Order>;
  staffAdjustOrderItems(input: {
    orderId: string;
    adjustments: StaffAdjustItemPayload[];
  }): Promise<Order>;
  markOrderReady(orderId: string): Promise<Order | null>;
  markWhatsappNotified(orderId: string): Promise<void>;
  completeOrder(input: {
    orderId: string;
    paymentMethod: PaymentMethod;
    staffName: string;
  }): Promise<Order | null>;
  cancelOrder(input: {
    orderId: string;
    cancelledBy: "parent" | "staff";
    reason?: string;
  }): Promise<Order>;
  confirmUnpackReturnStock(orderId: string): Promise<void>;
  markOrderSheetSynced(orderId: string): Promise<void>;
  setOrderLabelPrinted(orderId: string, printed: boolean): Promise<void>;

  // Staff/Admin Inventory & Settings (1 single doc `inventory/live`!)
  updateInventoryStock(skuId: string, stock: number): Promise<void>;
  toggleSkuActive(skuId: string, active: boolean): Promise<void>;
  updateInventorySettings(patch: {
    ordersPaused?: boolean;
    bannerZh?: string;
    bannerMs?: string;
  }): Promise<void>;
  syncCatalogToInventory(items: CatalogItemDef[]): Promise<number>; // adds newly added items without overwriting live stock
  resetDemoData?(): void;
}
