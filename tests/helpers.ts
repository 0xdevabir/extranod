import { eq } from "drizzle-orm";
import sharp from "sharp";
import { GET as bootRoute } from "@/app/api/bootstrap/route";
import { PUT as putPhoto } from "@/app/api/photos/[id]/route";
import { POST as syncRoute } from "@/app/api/sync/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as postJob } from "@/app/api/jobs/route";
import { newId } from "@/lib/id";
import type { Bootstrap } from "@/server/bootstrap";
import { getDb } from "@/server/db";
import { users } from "@/server/schema";

export const ORIGIN = "http://localhost:3105";
let n = 0;

export function req(path: string, options: { method?: string; body?: unknown; raw?: BodyInit; cookie?: string; headers?: Record<string, string> } = {}): Request {
  const method = options.method ?? (options.body !== undefined || options.raw !== undefined ? "POST" : "GET");
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { ...(method === "GET" ? {} : { origin: ORIGIN }), ...(options.cookie ? { cookie: options.cookie } : {}), ...options.headers },
    body: options.raw ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
}

export const ctx = <P extends object>(params: P = {} as P) => ({ params: Promise.resolve(params) });
export const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0]!;

export type Account = { cookie: string; userId: string; email: string; password: string };

export async function makeAccount(businessName = "Harbour Tiling"): Promise<Account> {
  const email = `owner${++n}-${Date.now()}@example.com`;
  const password = "correct horse battery";
  const response = await registerRoute(req("/api/auth/register", { body: { businessName, email, password, currency: "GBP" } }), ctx());
  if (response.status !== 201) throw new Error(await response.text());
  const { userId } = (await response.json()) as { userId: string };
  return { cookie: cookieOf(response), userId, email, password };
}

export async function makeJob(account: Account, over: object = {}): Promise<string> {
  const id = newId();
  const body = { id, name: "Bathroom", clientName: "Anna", address: "", originalMinor: 1_200_000, plannedFinish: "2027-03-10", ...over };
  const response = await postJob(req("/api/jobs", { cookie: account.cookie, body }), ctx());
  if (response.status !== 201) throw new Error(await response.text());
  return id;
}

export const businessIdOf = (account: Account) => getDb().select().from(users).where(eq(users.id, account.userId)).get()!.businessId;

/** One line of 100.00 with 20% tax on top: 120.00. */
export const draftBody = (jobId: string, over: Record<string, unknown> = {}) => ({
  type: "save_draft",
  extraId: newId(),
  versionId: newId(),
  jobId,
  rev: 1,
  content: {
    description: "Move the drain",
    reason: "client_asked",
    addedDays: 1,
    money: { currency: "GBP", taxMode: "exclusive", taxName: "VAT", taxRateMilliPct: 20_000 },
    lines: [{ id: "a", description: "Move the drain", unit: "each", qtyMilli: 1000, unitMinor: 10_000 as number | null, markupMilliPct: 0, taxable: true }],
    photoIds: [] as string[],
    ...over,
  },
});

export const scribble: { kind: "drawn"; strokes: [number, number][][] } = {
  kind: "drawn",
  strokes: [Array.from({ length: 20 }, (_, i): [number, number] => [100 + i * 30, i % 2 ? 300 : 600])],
};

/** What a phone sends when a client answers `draft` in person. The job starts at 12,000.00. */
export const decideBody = (draft: ReturnType<typeof draftBody>, over: Record<string, unknown> = {}, shown: Record<string, unknown> = {}) => ({
  type: "decide",
  opId: newId(),
  extraId: draft.extraId,
  versionId: draft.versionId,
  cancels: false,
  content: draft.content,
  shown: {
    businessName: "Harbour Tiling",
    businessPhone: null,
    jobName: "Bathroom",
    clientName: "Anna",
    netMinor: 10_000,
    taxMinor: 2_000,
    totalMinor: 12_000,
    jobTotalMinor: 1_212_000,
    ...shown,
  },
  decision: "approved",
  declineReason: null,
  signerName: "Anna Kowalska",
  signature: scribble,
  deviceAt: "2027-01-05T10:00:00.000Z",
  ...over,
});

export async function addPhoto(account: Account, extraId: string, background = "#888"): Promise<string> {
  const id = newId();
  const raw = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background } }).jpeg().toBuffer());
  const put = await putPhoto(req(`/api/photos/${id}?extraId=${extraId}`, { method: "PUT", cookie: account.cookie, raw }), ctx({ id }));
  if (!put.ok) throw new Error(await put.text());
  return id;
}

export const sync = (account: Account, body: unknown) => syncRoute(req("/api/sync", { cookie: account.cookie, body }), ctx());
export const boot = async (account: Account) =>
  (await (await bootRoute(req("/api/bootstrap", { cookie: account.cookie }), ctx())).json()) as Bootstrap;
