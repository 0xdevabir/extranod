import { deleteDB } from "idb";
import { useSyncExternalStore } from "react";
import type { Bootstrap } from "@/server/bootstrap";
import { ApiError, callApi } from "../api-client";
import { emptyContent, MAX_PHOTOS, priceOf, titleOf, type DraftContent, type MoneySettings } from "../draft";
import { newId } from "../id";
import { rememberedUser, rememberUser } from "../who";
import type { Shown } from "../record";
import type { DecideInput } from "../schemas";
import { openLocalDb, type LocalDb, type LocalDraft, type SignedItem } from "./db";
import { preparePhoto } from "./image";
import { findWork, isEmpty, kick, sendNow, setUpSync, type Problem, type Waiting } from "./sync";

/** Bump when the shape of the bootstrap answer changes, so an old copy on a phone is not misread. */
const BOOT_KEY = "boot-8";

export type AppState = {
  /** "blocked" means this browser refuses to store anything. */
  phase: "starting" | "ready" | "blocked";
  boot: Bootstrap | null;
  drafts: LocalDraft[];
  /** Answers given on this phone that the server's list doesn't show yet. */
  signed: SignedItem[];
  signedOut: boolean;
  /** False after a call that never reached the server. */
  reachable: boolean;
  /** The phone closed the page while the camera was open. */
  lostPhoto: boolean;
  waiting: Waiting;
  /** Things the server refused, which need the contractor. */
  problems: Problem[];
  /** Extras deleted here, which the server's list may still show. */
  removed: string[];
  sending: boolean;
};

let state: AppState = {
  phase: "starting",
  boot: null,
  drafts: [],
  signed: [],
  signedOut: false,
  reachable: true,
  lostPhoto: false,
  waiting: { extras: 0, photos: 0 },
  problems: [],
  removed: [],
  sending: false,
};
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
  const { waiting, problems, removed } = await findWork(db);
  const signed = (await db.getAll("outbox")).filter((item) => item.type === "decide");
  signed.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  set({ signed, drafts: drafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), waiting, problems, removed });
}

/** After a change: refresh this page and tell other open tabs. */
async function changed(): Promise<void> {
  await reload();
  channel?.postMessage("changed");
}

/** Typing sends once it pauses, not on every letter. */
const TYPING_MS = 1_200;
let savedCount = 0;

/** Drops copies the server has a newer version of, for example after a change on another phone. */
async function tidy(boot: Bootstrap): Promise<void> {
  const local = getLocalDb();
  for (const draft of await local.getAll("drafts")) {
    const extra = boot.extras.find((e) => e.id === draft.id);
    // A copy nobody has changed is only worth keeping while it matches the server.
    if (draft.untouched && extra?.rev !== draft.rev) await local.delete("drafts", draft.id);
    if (draft.rev !== draft.syncedRev || draft.untouched) continue;
    const locked = extra?.rev === draft.rev && extra.latest.id === draft.versionId && extra.latest.status !== "draft";
    // The answer may be older than what another tab has just saved, unless it shows this very draft as sent.
    if (!locked && Date.now() - Date.parse(draft.updatedAt) < 60_000) continue;
    const loose = await local.getAllFromIndex("photos", "extra", draft.id);
    if (loose.some((photo) => photo.state !== "uploaded")) continue;
    if (extra && extra.rev === draft.rev && extra.latest.id === draft.versionId && extra.latest.status === "draft") continue;
    const tx = local.transaction(["drafts", "photos"], "readwrite");
    const now = await tx.objectStore("drafts").get(draft.id);
    if (now && now.rev === draft.rev) {
      await tx.objectStore("drafts").delete(draft.id);
      await deletePhotosOf(tx.objectStore("photos"), draft.id);
    }
    await tx.done;
  }
}

type PhotoStore = { index(name: "extra"): { getAllKeys(id: string): Promise<string[]> }; delete(id: string): Promise<void> };
async function deletePhotosOf(store: PhotoStore, extraId: string): Promise<void> {
  for (const key of await store.index("extra").getAllKeys(extraId)) await store.delete(key);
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
  setUpSync({
    db,
    userId: id,
    changed,
    report: ({ sending, reachable, signedOut }) =>
      set({
        ...(sending !== undefined && { sending }),
        ...(reachable !== undefined && { reachable }),
        ...(signedOut !== undefined && { signedOut }),
      }),
    saved: async () => {
      savedCount++;
      await refresh();
    },
  });
  void finishPhotos();
}

/** Opens the app. Safe to call more than once. */
export function start(): Promise<void> {
  if (started) void started.then(refresh);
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
      if (document.visibilityState === "visible") void reload().then(wake);
    });
    window.addEventListener("online", () => void wake());
    kick();
  })();
  return started;
}

/** The app was opened or signal came back. */
async function wake(): Promise<void> {
  kick(0, true);
  await refresh();
}

/** For "Try again" on something the server refused. */
export async function retryProblems(): Promise<void> {
  const local = getLocalDb();
  const tx = local.transaction(["drafts", "photos", "outbox"], "readwrite");
  for (const draft of await tx.objectStore("drafts").getAll()) if (draft.problem) await tx.objectStore("drafts").put({ ...draft, problem: null });
  for (const item of await tx.objectStore("outbox").getAll()) if (item.problem) await tx.objectStore("outbox").put({ ...item, problem: null });
  for (const photo of await tx.objectStore("photos").getAll()) if (photo.state === "refused") await tx.objectStore("photos").put({ ...photo, state: "ready", problem: null });
  await tx.done;
  await changed();
  kick(0, true);
}

/** How many extras exist only on this phone. Works on pages where the app itself isn't running. */
export async function countUnsaved(): Promise<number> {
  const id = rememberedUser();
  if (!id) return 0;
  const local = await openLocalDb(id);
  try {
    return (await findWork(local)).unsaved;
  } finally {
    local.close();
  }
}

/** Empties this phone after signing out. Only for when nothing is unsaved. */
export async function forgetThisPhone(): Promise<void> {
  const id = rememberedUser();
  db?.close();
  channel?.close();
  if (id) await deleteDB(`extranod-${id}`);
}

/** Fetches fresh jobs, prices and answers. Keeps the copy on the phone if there is no signal. */
export async function refresh(): Promise<void> {
  const before = savedCount;
  try {
    // Only answers stored before asking can be in the reply.
    const settled = db ? (await db.getAll("outbox")).filter((item) => item.type === "decide" && item.done) : [];
    const boot = await callApi<Bootstrap>("/api/bootstrap", { timeoutMs: 15_000 });
    if (boot.userId !== userId) {
      rememberUser(boot.userId);
      await openFor(boot.userId);
    }
    // An answer asked for before the last save would be missing it.
    if (before !== savedCount) return void set({ phase: "ready" });
    await db!.put("cache", boot, BOOT_KEY);
    for (const item of settled) await db!.delete("outbox", item.opId);
    if (!state.sending) await tidy(boot);
    const wasOut = state.signedOut;
    set({ boot, phase: "ready", signedOut: false, reachable: true });
    await reload();
    if (wasOut) kick(0, true);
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
    id, versionId: newId(), jobId, rev: 1, syncedRev: 0, content: emptyContent(moneyForJob(jobId)), createdAt: now, updatedAt: now,
    awaitingPhoto, untouched: false, cancels: false, problem: null,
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
      untouched: false,
      problem: null,
    });
  }
  await tx.done;
  await changed();
  kick(TYPING_MS);
}

/** The draft once everything tapped so far is stored. The screen can be a moment behind a quick thumb. */
export async function settledDraft(id: string): Promise<LocalDraft | null> {
  const draft = await getLocalDb().get("drafts", id);
  await reload();
  return draft ?? null;
}

/** Brings a draft made on another phone, or kept only on the server, to this one. */
export async function openServerDraft(id: string): Promise<boolean> {
  const extra = state.boot?.extras.find((e) => e.id === id);
  if (!extra || extra.latest.status !== "draft") return false;
  const now = new Date().toISOString();
  const tx = getLocalDb().transaction("drafts", "readwrite");
  if (!(await tx.store.get(id))) {
    await tx.store.put({
      id, versionId: extra.latest.id, jobId: extra.jobId, rev: extra.rev, syncedRev: extra.rev, content: extra.latest.content,
      createdAt: now, updatedAt: now, awaitingPhoto: false, untouched: false, cancels: extra.latest.cancels, problem: null,
    });
  }
  await tx.done;
  await changed();
  return true;
}

/**
 * Copies the newest version to this phone so it can be changed. Nothing reaches the server, and the client's link
 * keeps working, until something really is changed. Returns a sentence if it couldn't.
 */
export function startRevision(id: string): Promise<string | null> {
  return startVersion(id, false, (extra) => extra.approvedContent ?? extra.latest.content);
}

/** A version with nothing in it, which takes the extra off the job once the client signs. */
export function startCancel(id: string): Promise<string | null> {
  return startVersion(id, true, (extra) => {
    if (!extra.approved) return null;
    const { reason, money } = extra.latest.content;
    const title = titleOf(extra.approvedContent ?? extra.latest.content);
    return { description: `Cancelled: ${title}`.slice(0, 500), reason, money, addedDays: 0, lines: [], photoIds: [] };
  });
}

type Extra = Bootstrap["extras"][number];
async function startVersion(id: string, cancels: boolean, make: (extra: Extra) => DraftContent | null): Promise<string | null> {
  await refresh();
  if (state.signed.some((item) => item.extraId === id && !item.done)) return "The signature on this phone has to be saved first. Try again when there is signal.";
  const extra = state.boot?.extras.find((e) => e.id === id);
  if (!extra) return "This extra couldn't be opened on this phone. Check your signal and try again.";
  if (extra.latest.status === "draft") {
    await openServerDraft(id);
    return null;
  }
  const content = make(extra);
  if (!content) return "The client hasn't signed this extra, so there is nothing to cancel.";
  const now = new Date().toISOString();
  const tx = getLocalDb().transaction("drafts", "readwrite");
  const mine = await tx.store.get(id);
  // A change already begun here is carried on with, not thrown away.
  if (!mine || mine.untouched || mine.versionId === extra.latest.id) {
    await tx.store.put({
      id, versionId: newId(), jobId: extra.jobId, rev: extra.rev, syncedRev: extra.rev, content, createdAt: now, updatedAt: now,
      awaitingPhoto: false, untouched: true, cancels, problem: null,
    });
  }
  await tx.done;
  await changed();
  return null;
}

/** Moving to a job also takes that job's currency, unless something is already priced. */
export async function chooseJob(id: string, jobId: string): Promise<void> {
  const money = moneyForJob(jobId);
  await updateDraft(id, (content) => (money && (!content.lines.length || !content.money) ? { ...content, money } : content), jobId);
}

export async function discardDraft(id: string): Promise<void> {
  const tx = getLocalDb().transaction(["drafts", "photos", "outbox"], "readwrite");
  const draft = await tx.objectStore("drafts").get(id);
  await tx.objectStore("drafts").delete(id);
  await deletePhotosOf(tx.objectStore("photos"), id);
  // It may already be on the server, or on its way there.
  if (draft && draft.jobId && !draft.awaitingPhoto && !draft.untouched) {
    await tx.objectStore("outbox").put({ opId: newId(), extraId: id, type: "discard_draft", problem: null, createdAt: new Date().toISOString() });
  }
  await tx.done;
  await changed();
  kick();
}

/**
 * Stores the client's answer on this phone, with everything they were shown, and lets go of the draft in the same step.
 * Returns a sentence if it couldn't, and then nothing has changed.
 */
export async function answerOnPhone(
  id: string,
  shown: Shown,
  jobTotalMinor: number,
  answer: Pick<DecideInput, "decision" | "declineReason" | "signerName" | "signature">,
): Promise<string | null> {
  await finishPhotos();
  const tx = getLocalDb().transaction(["drafts", "outbox"], "readwrite");
  const draft = await tx.objectStore("drafts").get(id);
  if (!draft) return "This extra was changed in another window. Hand the phone back and open it again.";
  const price = priceOf(draft.content);
  if (price?.totalMinor !== shown.totalMinor || titleOf(draft.content) !== shown.description || draft.content.addedDays !== shown.addedDays) {
    return "This extra has just changed. Read it again, then answer.";
  }
  const { businessName, businessPhone, jobName, clientName, netMinor, taxMinor, totalMinor, cancels } = shown;
  const opId = newId();
  const now = new Date().toISOString();
  await tx.objectStore("outbox").put({
    opId, extraId: id, type: "decide", problem: null, createdAt: now, done: false, draft,
    body: {
      type: "decide", opId, extraId: id, versionId: draft.versionId, cancels, content: draft.content as DecideInput["content"],
      shown: { businessName, businessPhone, jobName, clientName, netMinor, taxMinor, totalMinor, jobTotalMinor },
      ...answer, deviceAt: now,
    },
  });
  await tx.objectStore("drafts").delete(id);
  await tx.done;
  await changed();
  kick(0, true);
  return null;
}

/** Saves everything about a draft on the server and gives back its private link. Throws an ApiError in plain words. */
export async function sendLink(id: string): Promise<string> {
  await finishPhotos();
  await sendNow(id);
  const draft = await getLocalDb().get("drafts", id);
  const stop = (message: string) => new ApiError(409, "not_sent", message);
  if (!draft) throw stop("This extra was changed in another window. Open it again.");
  if (draft.problem) throw stop(draft.problem);
  const photos = await getLocalDb().getAllFromIndex("photos", "extra", id);
  if (photos.some((photo) => photo.state === "refused")) throw stop("A photo couldn't be saved. Remove it and take it again.");
  if (draft.rev !== draft.syncedRev || photos.some((photo) => photo.state !== "uploaded")) throw stop("This extra has just changed. Try again.");
  try {
    return (await callApi<{ url: string }>(`/api/versions/${draft.versionId}/link`, { body: { rev: draft.syncedRev } })).url;
  } catch (error) {
    if (error instanceof ApiError && error.offline) set({ reachable: false });
    throw error;
  }
}

/** An extra has to be on the server before "started without approval" can be recorded against it. */
export async function saveForOwnRisk(id: string): Promise<void> {
  const stop = (message: string) => new ApiError(409, "not_saved", message);
  const draft = await getLocalDb().get("drafts", id);
  if (!draft?.jobId) throw stop("Choose the job first.");
  if (isEmpty(draft)) throw stop("Add a photo or a price first, so it is clear what was started.");
  await finishPhotos();
  await sendNow(id);
  const problem = (await getLocalDb().get("drafts", id))?.problem;
  if (problem) throw stop(problem);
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
    await tx.objectStore("photos").put({ id, extraId, bytes, type, state: "raw", problem: null, createdAt: now });
  }
  await tx.objectStore("drafts").put({ ...draft, awaitingPhoto: false, untouched: false, problem: null, rev: draft.rev + 1, updatedAt: now, content: { ...draft.content, photoIds } });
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
    const raw = IDBKeyRange.bound(["raw", ""], ["raw", "\uffff"]);
    for (const key of await local.getAllKeysFromIndex("photos", "state", raw)) {
      const photo = await local.get("photos", key);
      if (photo?.state !== "raw") continue;
      try {
        const bytes = await preparePhoto(photo.bytes, photo.type);
        // Not if it was removed meanwhile, or another tab got there first and may have sent it.
        const tx = local.transaction("photos", "readwrite");
        if ((await tx.store.get(key))?.state === "raw") await tx.store.put({ ...photo, bytes, type: "image/jpeg", state: "ready" });
        await tx.done;
      } catch (error) {
        await removePhoto(photo.extraId, key);
        photoProblem(error instanceof Error ? error.message : "That photo couldn't be saved. Take it again.");
      }
    }
    await changed();
    kick();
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
