import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "./errors";

/** Runs a lookup for a page and shows the normal 404 when it isn't theirs or doesn't exist. */
export function orNotFound<T>(lookup: () => T): T {
  try {
    return lookup();
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}
