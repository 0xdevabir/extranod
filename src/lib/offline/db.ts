import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DraftContent } from "../draft";

export type LocalDraft = {
  /** Also the extra's id on the server. */
  id: string;
  versionId: string;
  /** Null while it is still "Choose job later". */
  jobId: string | null;
  /** Goes up with every change, so the server can ignore an older copy that arrives late. */
  rev: number;
  content: DraftContent;
  createdAt: string;
  updatedAt: string;
  /** The camera was opened and hasn't come back yet. */
  awaitingPhoto: boolean;
};

export type LocalPhoto = {
  id: string;
  extraId: string;
  /** ArrayBuffer, not Blob: older iPhones lose stored Blobs. */
  bytes: ArrayBuffer;
  type: string;
  /** False until it has been turned upright and made smaller. */
  ready: boolean;
  createdAt: string;
};

export interface ExtraNodSchema extends DBSchema {
  drafts: { key: string; value: LocalDraft };
  photos: { key: string; value: LocalPhoto; indexes: { extra: string } };
  cache: { key: string; value: unknown };
}
export type LocalDb = IDBPDatabase<ExtraNodSchema>;

export function openLocalDb(userId: string): Promise<LocalDb> {
  return openDB<ExtraNodSchema>(`extranod-${userId}`, 1, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore("drafts", { keyPath: "id" });
        db.createObjectStore("photos", { keyPath: "id" }).createIndex("extra", "extraId");
        db.createObjectStore("cache");
      }
    },
    // A newer version of the app is opening in another tab: step aside so it isn't stuck.
    blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
  });
}
