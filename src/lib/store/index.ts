import { IS_FIREBASE_CONFIGURED } from "../firebase/client";
import { firebaseStore } from "./firebaseStore";
import type { KoperasiStore } from "./interface";
import { localStore } from "./localStore";

export const koperasiStore: KoperasiStore = IS_FIREBASE_CONFIGURED
  ? firebaseStore
  : localStore;

export const IS_DEMO_MODE = !IS_FIREBASE_CONFIGURED;
export type { KoperasiStore, QueueState, PlaceOrderInput, StaffAdjustItemPayload } from "./interface";
