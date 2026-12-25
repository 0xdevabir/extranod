import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DraftContent } from "../draft";
import type { DecideInput } from "../schemas";

export type LocalDraft = {
  /** Also the extra's id on the server. */
  id: string;
  versionId: string;
  /** Null while it is still "Choose job later". */
  jobId: string | null;
  /** Goes up with every change, so the server can ignore an older copy that arrives late. */
  rev: number;
  /** The newest `rev` the server has confirmed. 0 means it has never been saved there. */
  syncedRev: number;
  content: DraftContent;
  createdAt: string;
  updatedAt: string;
  /** The camera was opened and hasn't come back yet. */
  awaitingPhoto: boolean;
  /** Copied from a signed or sent version to change it, but nothing has been changed yet. */
  untouched: boolean;
  /** A version that only cancels what was signed before. */
  cancels: boolean;
  /** Why the server refused it, in words for the contractor. */
  problem: string | null;
};

/** raw: as it came from the camera. ready: upright, smaller, waiting to upload. */
export type PhotoState = "raw" | "ready" | "uploaded" | "refused";

export type LocalPhoto = {
  id: string;
  extraId: string;
  /** ArrayBuffer, not Blob: older iPhones lose stored Blobs. */
  bytes: ArrayBuffer;
  type: string;
  state: PhotoState;
  problem: string | null;
  createdAt: string;
};

/** Things that must reach the server and aren't a draft or a photo. */
type Queued = {
  /** Made once on the phone, so sending it twice does the work once. */
  opId: string;
  extraId: string;
  problem: string | null;
  createdAt: string;
};
/** A client's answer given on this phone. Holds everything they saw, so it can still be saved if the server's copy moved on. */
export type SignedItem = Queued & {
  type: "decide";
  draft: LocalDraft;
  body: DecideInput;
  /** Saved on the server. Kept until the server's list is fetched again, so the plate never flickers back. */
  done: boolean;
};
export type OutboxItem = (Queued & { type: "discard_draft" }) | SignedItem;

export interface ExtraNodSchema extends DBSchema {
  drafts: { key: string; value: LocalDraft };
  photos: { key: string; value: LocalPhoto; indexes: { extra: string; state: [string, string] } };
  outbox: { key: string; value: OutboxItem; indexes: { extra: string } };
  cache: { key: string; value: unknown };
}
export type LocalDb = IDBPDatabase<ExtraNodSchema>;

export function openLocalDb(userId: string): Promise<LocalDb> {
  return openDB<ExtraNodSchema>(`extranod-${userId}`, 1, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore("drafts", { keyPath: "id" });
        const photos = db.createObjectStore("photos", { keyPath: "id" });
        photos.createIndex("extra", "extraId");
        photos.createIndex("state", ["state", "extraId"]);
        db.createObjectStore("outbox", { keyPath: "opId" }).createIndex("extra", "extraId");
        db.createObjectStore("cache");
      }
    },
    // A newer version of the app is opening in another tab: step aside so it isn't stuck.
    blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
  });
}
