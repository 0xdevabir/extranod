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
