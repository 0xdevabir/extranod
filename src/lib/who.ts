const KEY = "extranod-user";

/** Remembers whose drafts this phone holds, so the app can open them without signal. */
export const rememberUser = (userId: string) => {
  try {
    localStorage.setItem(KEY, userId);
  } catch {}
};
export const rememberedUser = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const forgetUser = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {}
};

const JOB_KEY = "extranod-job";

/** The job this phone is on. Kept here so switching works without signal. */
export const rememberJob = (id: string) => {
  try {
    localStorage.setItem(JOB_KEY, JSON.stringify({ id, at: new Date().toISOString() }));
  } catch {}
};
/** The most recently used active job, whether chosen on this phone or another one. */
export function currentJob<T extends { id: string; lastUsedAt: string }>(jobs: T[]): T | null {
  const newest = jobs.reduce<T | null>((a, b) => (a && a.lastUsedAt >= b.lastUsedAt ? a : b), null);
  try {
    const saved = JSON.parse(localStorage.getItem(JOB_KEY) ?? "null") as { id: string; at: string } | null;
    const local = saved && jobs.find((job) => job.id === saved.id);
    if (local && newest && saved.at >= newest.lastUsedAt) return local;
  } catch {}
  return newest;
}
