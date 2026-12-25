import { useSyncExternalStore } from "react";
import type { Bootstrap } from "@/server/bootstrap";
import { ApiError, callApi } from "../api-client";
import { emptyContent, MAX_PHOTOS, type DraftContent, type MoneySettings } from "../draft";
import { newId } from "../id";
import { rememberedUser, rememberUser } from "../who";
import { openLocalDb, type LocalDb, type LocalDraft } from "./db";
import { preparePhoto } from "./image";

/** Bump when the shape of the bootstrap answer changes, so an old copy on a phone is not misread. */
const BOOT_KEY = "boot-2";

export type AppState = {
  /** "blocked" means this browser refuses to store anything. */
  phase: "starting" | "ready" | "blocked";
  boot: Bootstrap | null;
  drafts: LocalDraft[];
  signedOut: boolean;
  /** False after a call that never reached the server. */
  reachable: boolean;
  /** The phone closed the page while the camera was open. */
  lostPhoto: boolean;
};

let state: AppState = { phase: "starting", boot: null, drafts: [], signedOut: false, reachable: true, lostPhoto: false };
const starting = state;
let db: LocalDb | null = null;
let userId: string | null = null;
let started: Promise<void> | null = null;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<AppState>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => starting,
  );
}
export const getState = () => state;

export function getLocalDb(): LocalDb {
  if (!db) throw new Error("Local storage is not open");
  return db;
}

/** Reads what this phone holds back into the page. */
async function reload(): Promise<void> {
  if (!db) return;
  const drafts = await db.getAll("drafts");
  set({ drafts: drafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
}

/** After a change: refresh this page and tell other open tabs. */
async function changed(): Promise<void> {
  await reload();
  channel?.postMessage("changed");
}

async function openFor(id: string): Promise<void> {
  db?.close();
  db = await openLocalDb(id);
  userId = id;
  channel?.close();
  channel = "BroadcastChannel" in window ? new BroadcastChannel(`extranod-${id}`) : null;
  if (channel) channel.onmessage = () => void reload();

  // An empty draft still waiting for its photo means the page was closed while the camera was open.
  const empty = (await db.getAll("drafts")).filter((d) => d.awaitingPhoto && isEmpty(d));
  for (const draft of empty) await db.delete("drafts", draft.id);
  const boot = ((await db.get("cache", BOOT_KEY)) as Bootstrap | undefined) ?? null;
  set({ boot, lostPhoto: empty.length > 0 });
  await reload();
  void finishPhotos();
}

/** Opens the app. Safe to call more than once. */
export function start(): Promise<void> {
  started ??= (async () => {
    const known = rememberedUser();
    if (known) {
      try {
        await openFor(known);
      } catch {
        return set({ phase: "blocked" });
      }
      set({ phase: "ready" });
    }
    await refresh();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void reload().then(refresh);
    });
    window.addEventListener("online", () => void refresh());
  })();
  return started;
}

/** Fetches fresh jobs, prices and answers. Keeps the copy on the phone if there is no signal. */
export async function refresh(): Promise<void> {
  try {
    const boot = await callApi<Bootstrap>("/api/bootstrap", { timeoutMs: 15_000 });
    if (boot.userId !== userId) {
      rememberUser(boot.userId);
      await openFor(boot.userId);
    }
    await db!.put("cache", boot, BOOT_KEY);
    set({ boot, phase: "ready", signedOut: false, reachable: true });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      if (!userId) return window.location.assign("/login");
      set({ signedOut: true, reachable: true });
    } else if (error instanceof ApiError) {
      if (!userId) return window.location.assign("/login");
      set({ reachable: !error.offline });
    } else {
      set({ phase: "blocked" });
    }
  }
}

export const isEmpty = (draft: LocalDraft) =>
  !draft.content.photoIds.length && !draft.content.lines.length && !draft.content.description.trim();

export function businessMoney(): MoneySettings | null {
  const business = state.boot?.business;
  if (!business) return null;
  const { currency, taxMode, taxName, taxRateMilliPct } = business;
  return { currency, taxMode, taxName, taxRateMilliPct };
}

/** Jobs keep the currency they started with, even if the business changes its own. */
export function moneyForJob(jobId: string | null): MoneySettings | null {
  const money = businessMoney();
  const job = state.boot?.jobs.find((j) => j.id === jobId);
  return money && job ? { ...money, currency: job.currency } : money;
}

function blankDraft(id: string, jobId: string | null, awaitingPhoto: boolean): LocalDraft {
  const now = new Date().toISOString();
  return {
    id, versionId: newId(), jobId, rev: 1, content: emptyContent(moneyForJob(jobId)), createdAt: now, updatedAt: now, awaitingPhoto,
  };
}

/** Written before the camera opens, because a phone may close the page while the camera is in front. */
export async function startDraft(id: string, jobId: string | null, awaitingPhoto: boolean): Promise<void> {
  await getLocalDb().put("drafts", blankDraft(id, jobId, awaitingPhoto));
  set({ lostPhoto: false });
  await changed();
  // Asks the browser not to clear our storage when the phone runs low.
  void navigator.storage?.persist?.().catch(() => {});
}

export async function updateDraft(id: string, change: (content: DraftContent) => DraftContent, jobId?: string): Promise<void> {
  const tx = getLocalDb().transaction("drafts", "readwrite");
  const draft = await tx.store.get(id);
  if (draft) {
    await tx.store.put({
      ...draft,
      ...(jobId !== undefined && { jobId }),
      content: change(draft.content),
      rev: draft.rev + 1,
      updatedAt: new Date().toISOString(),
    });
  }
  await tx.done;
  await changed();
}

/** Moving to a job also takes that job's currency, unless something is already priced. */
export async function chooseJob(id: string, jobId: string): Promise<void> {
  const money = moneyForJob(jobId);
  await updateDraft(id, (content) => (money && (!content.lines.length || !content.money) ? { ...content, money } : content), jobId);
}

export async function discardDraft(id: string): Promise<void> {
  const tx = getLocalDb().transaction(["drafts", "photos"], "readwrite");
  await tx.objectStore("drafts").delete(id);
  for (const key of await tx.objectStore("photos").index("extra").getAllKeys(id)) await tx.objectStore("photos").delete(key);
  await tx.done;
  await changed();
}

/** Keeps the untouched file first, then makes it smaller, so a flat battery loses nothing. */
export async function addPhotos(extraId: string, jobId: string | null, files: File[]): Promise<void> {
  const read = await Promise.all(files.map(async (file) => ({ bytes: await file.arrayBuffer(), type: file.type })));
  const tx = getLocalDb().transaction(["drafts", "photos"], "readwrite");
  const draft = (await tx.objectStore("drafts").get(extraId)) ?? blankDraft(extraId, jobId, false);
  const now = new Date().toISOString();
  const photoIds = [...draft.content.photoIds];
  for (const { bytes, type } of read.slice(0, MAX_PHOTOS - photoIds.length)) {
    const id = newId();
    photoIds.push(id);
    await tx.objectStore("photos").put({ id, extraId, bytes, type, ready: false, createdAt: now });
  }
  await tx.objectStore("drafts").put({ ...draft, awaitingPhoto: false, rev: draft.rev + 1, updatedAt: now, content: { ...draft.content, photoIds } });
  await tx.done;
  await changed();
  await finishPhotos();
}

export async function removePhoto(extraId: string, photoId: string): Promise<void> {
  await getLocalDb().delete("photos", photoId);
  await updateDraft(extraId, (content) => ({ ...content, photoIds: content.photoIds.filter((id) => id !== photoId) }));
}

let finishing: Promise<void> = Promise.resolve();

/** Shrinks any photo still in its original form, including ones left over from a page that was closed. */
export function finishPhotos(): Promise<void> {
  finishing = finishing.then(async () => {
    const local = getLocalDb();
    for (const key of await local.getAllKeys("photos")) {
      const photo = await local.get("photos", key);
      if (!photo || photo.ready) continue;
      try {
        const bytes = await preparePhoto(photo.bytes, photo.type);
        // Only if it hasn't been removed meanwhile.
        const tx = local.transaction("photos", "readwrite");
        if (await tx.store.get(key)) await tx.store.put({ ...photo, bytes, type: "image/jpeg", ready: true });
        await tx.done;
      } catch (error) {
        await removePhoto(photo.extraId, key);
        photoProblem(error instanceof Error ? error.message : "That photo couldn't be saved. Take it again.");
      }
    }
    await changed();
  }).catch(() => {});
  return finishing;
}

let onProblem: (message: string) => void = () => {};
const photoProblem = (message: string) => onProblem(message);
export function listenForPhotoProblems(listener: (message: string) => void): () => void {
  onProblem = listener;
  return () => {
    onProblem = () => {};
  };
}
