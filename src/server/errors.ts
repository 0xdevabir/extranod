import "server-only";

/** An error with a sentence meant for the person using the app. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = () => new AppError(404, "not_found", "We couldn't find that.");
