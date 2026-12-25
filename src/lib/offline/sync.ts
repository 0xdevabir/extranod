import type { SaveDraftInput } from "../schemas";
import { ApiError, callApi } from "../api-client";
import type { LocalDb, LocalDraft, SignedItem } from "./db";
import { withSendLock } from "./lock";

const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 5 * 60_000;
const PHOTO_TIMEOUT_MS = 90_000;

export type Waiting = {
  /** Extras with something the server doesn't have yet. */
  extras: number;
  photos: number;
};
export type Problem = { extraId: string; message: string; signed?: SignedItem };

type Deps = {
  db: LocalDb;
  userId: string;
  /** Something stored on the phone changed. */
  changed: () => Promise<void>;
  report: (now: { sending?: boolean; reachable?: boolean; signedOut?: boolean }) => void;
  /** At least one thing was saved: time to fetch the server's view. */
  saved: () => Promise<void>;
};

let deps: Deps | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;
let failures = 0;
let paused = false;

export function setUpSync(next: Deps): void {
  deps = next;
  failures = 0;
  paused = false;
}

/** Sends soon. Signal coming back or the app being opened resets the growing delay. */
export function kick(delayMs = 0, fresh = false): void {
  if (fresh) {
    failures = 0;
    paused = false;
  }
  if (paused || !deps) return;
  clearTimeout(timer);
  timer = setTimeout(() => void run(), delayMs);
}

/** A draft can only be stored on the server once it has a job and something in it. */
export const isSendable = (draft: LocalDraft) => !!draft.jobId && !draft.awaitingPhoto && !draft.untouched && draft.rev !== draft.syncedRev;

export const isEmpty = (draft: LocalDraft) =>
  !draft.content.photoIds.length && !draft.content.lines.length && !draft.content.description.trim();

type Work = {
  waiting: Waiting;
  problems: Problem[];
  extraIds: string[];
  /** Deleted on this phone, though the server may not know yet. */
  removed: string[];
  /** Everything that would be lost if this phone's storage were emptied. */
  unsaved: number;
};

/** What still has to be sent, worked out from what is stored, so nothing can fall out of step. */
export async function findWork(db: LocalDb): Promise<Work> {
  const extras = new Set<string>();
  const sendable = new Set<string>();
  const problems: Problem[] = [];
  const removed: string[] = [];
  const drafts = await db.getAll("drafts");
  const homeless = new Set(drafts.filter((d) => !d.jobId).map((d) => d.id));

  for (const item of await db.getAll("outbox")) {
    if (item.type === "decide" && item.done) continue;
    extras.add(item.extraId);
    if (item.type === "discard_draft") removed.push(item.extraId);
    if (item.problem) problems.push({ extraId: item.extraId, message: item.problem, ...(item.type === "decide" && { signed: item }) });
    else sendable.add(item.extraId);
  }
  for (const draft of drafts) {
    if (!isSendable(draft) || (isEmpty(draft) && !draft.syncedRev)) continue;
    extras.add(draft.id);
    if (draft.problem) problems.push({ extraId: draft.id, message: draft.problem });
    else sendable.add(draft.id);
  }

  let photos = 0;
  // Keys only: the pictures themselves would be megabytes.
  const index = db.transaction("photos").store.index("state");
  for (let cursor = await index.openKeyCursor(); cursor; cursor = await cursor.continue()) {
    const [state, extraId] = cursor.key as unknown as [string, string];
    if (state === "uploaded" || homeless.has(extraId)) continue;
    if (state === "refused") {
      problems.push({ extraId, message: "A photo couldn't be saved. Remove it and take it again." });
      continue;
    }
    photos++;
    extras.add(extraId);
    if (state === "ready") sendable.add(extraId);
  }
  const homelessWork = drafts.filter((d) => !d.jobId && !d.awaitingPhoto && !isEmpty(d)).length;
  return { waiting: { extras: extras.size, photos }, problems, extraIds: [...sendable], removed, unsaved: extras.size + homelessWork };
}

async function run(): Promise<void> {
  const d = deps;
  if (!d) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  again = false;
  let sent = 0;
  let failed = false;
  try {
    const mine = await withSendLock(d.db, `extranod-send-${d.userId}`, async (stillMine) => {
      const { extraIds } = await findWork(d.db);
      if (extraIds.length) d.report({ sending: true });
      for (const extraId of extraIds) {
        try {
          sent += await sendExtra(d, extraId, stillMine);
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          if (error.status === 401) {
            paused = true;
            d.report({ signedOut: true, reachable: true });
            return;
          }
          failed = true;
          // One extra failing doesn't hold up the others, but no signal does.
          d.report({ reachable: !error.offline });
          if (error.offline) return;
        }
      }
    });
    if (!mine) again = true;
  } catch {
    // The phone's storage was closed, for example by a newer version in another tab.
    failed = true;
  } finally {
    running = false;
    d.report({ sending: false });
  }
  if (d !== deps) return;
  if (sent) {
    if (!failed) d.report({ reachable: true, signedOut: false });
    await d.saved();
  }
  if (failed) {
    const delay = Math.min(LAST_RETRY_MS, FIRST_RETRY_MS * 2 ** failures++);
    kick(delay * (0.75 + Math.random() / 2));
  } else if (again && !paused) kick(1_000);
  else failures = 0;
}

/** Sends one extra now and waits for it, for when the next step needs it on the server. */
export async function sendNow(extraId: string): Promise<void> {
  const d = deps;
  if (!d) throw new ApiError(0, "offline", "ExtraNod is still opening. Try again.");
  for (let tries = 0; tries < 40; tries++) {
    if (!running) {
      running = true;
      try {
        if (await withSendLock(d.db, `extranod-send-${d.userId}`, async (stillMine) => void (await sendExtra(d, extraId, stillMine)))) return;
      } catch (error) {
        if (error instanceof ApiError && error.offline) d.report({ reachable: false });
        if (error instanceof ApiError && error.status === 401) d.report({ signedOut: true });
        throw error;
      } finally {
        running = false;
        if (again) kick(1_000);
      }
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new ApiError(0, "busy", "ExtraNod is still sending something else. Try again in a moment.");
}

/** Runs one call. A refusal that trying again can't fix is written down and stops this extra. */
async function attempt<T>(call: () => Promise<T>, refused: (message: string) => Promise<unknown>): Promise<T | null> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const passing = error.status === 0 || error.status >= 500 || [401, 408, 429].includes(error.status);
    if (passing) throw error;
    await refused(error.message);
    return null;
  }
}

/** Stores a draft on the server. Returns the version id the server uses, or null if it refused. */
async function sendDraft(draft: LocalDraft, refused: (problem: string) => Promise<unknown>): Promise<string | null> {
  const { id, versionId, jobId, rev, content, cancels } = draft;
  const body: SaveDraftInput = { type: "save_draft", extraId: id, versionId, jobId: jobId!, rev, cancels, content: content as SaveDraftInput["content"] };
  const done = await attempt(() => callApi<{ versionId: string }>("/api/sync", { body }), refused);
  return done?.versionId ?? null;
}

async function sendPhotos({ db, changed }: Deps, extraId: string, stillMine: () => Promise<void>): Promise<number> {
  let sent = 0;
  for (const id of await db.getAllKeysFromIndex("photos", "state", ["ready", extraId])) {
    const photo = await db.get("photos", id);
    if (!photo) continue;
    await stillMine();
    const patch = async (change: { state: "uploaded" | "refused"; problem: string | null }) => {
      const tx = db.transaction("photos", "readwrite");
      const now = await tx.store.get(id);
      if (now) await tx.store.put({ ...now, ...change });
      await tx.done;
    };
    const done = await attempt(
      () => callApi(`/api/photos/${id}?extraId=${extraId}`, { method: "PUT", raw: photo.bytes, timeoutMs: PHOTO_TIMEOUT_MS }),
      (problem) => patch({ state: "refused", problem }),
    );
    if (done) await patch({ state: "uploaded", problem: null });
    await changed();
    if (done) sent++;
  }
  return sent;
}

/** The extra, then its photos, then the answer, because the server only locks what it holds in full. */
async function sendSigned(d: Deps, item: SignedItem, stillMine: () => Promise<void>): Promise<boolean> {
  const { db } = d;
  const patch = async (change: Partial<SignedItem>) => {
    const next = { ...((await db.get("outbox", item.opId)) as SignedItem), ...change };
    await db.put("outbox", next);
    return next;
  };
  const refused = (problem: string) => patch({ problem });
  let now = item;
  for (let round = 0; round < 2; round++) {
    if (now.draft.syncedRev !== now.draft.rev) {
      const versionId = await sendDraft(now.draft, refused);
      if (!versionId) return false;
      now = await patch({ draft: { ...now.draft, versionId, syncedRev: now.draft.rev }, body: { ...now.body, versionId } });
    }
    await sendPhotos(d, item.extraId, stillMine);
    try {
      await callApi("/api/sync", { body: now.body });
    } catch (error) {
      if (round === 0 && error instanceof ApiError && error.status === 404) {
        // Deleted from another phone in the meantime. What the client signed comes first, so put it back.
        now = await patch({ draft: { ...now.draft, syncedRev: 0 } });
        const tx = db.transaction("photos", "readwrite");
        for (const photo of await tx.store.index("extra").getAll(item.extraId)) {
          if (photo.state === "uploaded") await tx.store.put({ ...photo, state: "ready" });
        }
        await tx.done;
        continue;
      }
      return !!(await attempt(() => Promise.reject(error), refused));
    }
    await patch({ done: true, problem: null });
    return true;
  }
  return false;
}

/** In order for one extra: what was signed or deleted, then the current draft and its photos. */
async function sendExtra(d: Deps, extraId: string, stillMine: () => Promise<void>): Promise<number> {
  const { db } = d;
  let sent = 0;

  const items = (await db.getAllFromIndex("outbox", "extra", extraId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const item of items) {
    if (item.type === "decide" && item.done) continue;
    if (item.problem) return sent;
    let done: boolean;
    if (item.type === "decide") done = await sendSigned(d, item, stillMine);
    else {
      done = !!(await attempt(
        () => callApi("/api/sync", { body: { type: "discard_draft", extraId } }),
        (problem) => db.put("outbox", { ...item, problem }),
      ));
      if (done) await db.delete("outbox", item.opId);
    }
    await d.changed();
    if (!done) return sent;
    sent++;
  }

  const draft = await db.get("drafts", extraId);
  let onServer = (draft?.syncedRev ?? 0) > 0;
  if (draft && isSendable(draft) && !draft.problem && !(isEmpty(draft) && !draft.syncedRev)) {
    const patch = async (change: Partial<LocalDraft>) => {
      const tx = db.transaction("drafts", "readwrite");
      const now = await tx.store.get(extraId);
      if (now) await tx.store.put({ ...now, ...change });
      await tx.done;
    };
    const versionId = await sendDraft(draft, (problem) => patch({ problem }));
    if (versionId) await patch({ syncedRev: draft.rev, versionId });
    await d.changed();
    if (!versionId) return sent;
    onServer = true;
    sent++;
  }
  return onServer ? sent + (await sendPhotos(d, extraId, stillMine)) : sent;
}
