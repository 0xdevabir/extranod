import { jobPatch } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { jobView, updateJob } from "@/server/jobs";

export const PATCH = ownerRoute<{ id: string }>(async ({ request, session, params }) => ({
  job: jobView(updateJob(session.businessId, params.id, await readJson(request, jobPatch))),
}));
