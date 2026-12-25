import { eq } from "drizzle-orm";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as postJob } from "@/app/api/jobs/route";
import { newId } from "@/lib/id";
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
