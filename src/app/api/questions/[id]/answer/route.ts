import { answerInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { answerQuestion } from "@/server/links";

export const POST = ownerRoute<{ id: string }>(async ({ request, session, params }) =>
  answerQuestion(session.businessId, params.id, (await readJson(request, answerInput)).answer),
);
