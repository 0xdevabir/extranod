import "server-only";
import { z } from "zod";
import { MoneyError } from "@/lib/money";
import { renewSession, sessionFromRequest, type Session } from "./auth";
import { appUrl } from "./env";
import { AppError } from "./errors";

const MAX_JSON_BYTES = 512 * 1024;

type Context<P> = { params: Promise<P> };
type Result = Response | object;

/** Browsers always send Origin on writes, so a missing or foreign one is refused. */
export function checkOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  let host: string | undefined;
  try {
    host = origin ? new URL(origin).host : undefined;
  } catch {
    host = undefined;
  }
  const own = request.headers.get("host") ?? new URL(request.url).host;
  if (!host || (host !== own && host !== new URL(appUrl()).host)) {
    throw new AppError(403, "wrong_origin", "This request didn't come from ExtraNod. Reload the page and try again.");
  }
}

/** Reads a body and stops as soon as it passes the limit, whatever Content-Length says. */
export async function readBody(request: Request, limit: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  const body = await readBody(request, MAX_JSON_BYTES);
  if (!body) throw new AppError(413, "too_big", "That is too much to send at once.");
  let json: unknown;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    throw new AppError(400, "bad_request", "Something went wrong sending that. Try again.");
  }
  return parse(schema, json);
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const written = issue && !/^(Invalid|Too|Unrecognized)/.test(issue.message);
  throw new AppError(422, "check_details", written ? issue.message : `Check this field: ${issue?.path.join(".") || "details"}`);
}

function toResponse(result: Result): Response {
  return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  if (error instanceof MoneyError) {
    return Response.json({ error: { code: "too_big", message: `${error.message}.` } }, { status: 422 });
  }
  console.error("Request failed:", error instanceof Error ? error.stack : error);
  return Response.json({ error: { code: "server", message: "Something broke on our side. Try again in a minute." } }, { status: 500 });
}

const isWrite = (request: Request) => !["GET", "HEAD"].includes(request.method);

export function publicRoute<P = object>(handler: (c: { request: Request; params: P }) => Promise<Result> | Result) {
  return async (request: Request, context: Context<P>): Promise<Response> => {
    try {
      if (isWrite(request)) checkOrigin(request);
      return toResponse(await handler({ request, params: await context.params }));
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function ownerRoute<P = object>(
  handler: (c: { request: Request; params: P; session: Session }) => Promise<Result> | Result,
) {
  return async (request: Request, context: Context<P>): Promise<Response> => {
    try {
      if (isWrite(request)) checkOrigin(request);
      const session = sessionFromRequest(request);
      if (!session) throw new AppError(401, "signed_out", "Sign in to carry on.");
      const response = toResponse(await handler({ request, params: await context.params, session }));
      const cookie = renewSession(request, session);
      if (cookie && !response.headers.has("Set-Cookie")) response.headers.append("Set-Cookie", cookie);
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}
