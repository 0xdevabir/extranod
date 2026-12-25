import { POST as registerRoute } from "@/app/api/auth/register/route";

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
