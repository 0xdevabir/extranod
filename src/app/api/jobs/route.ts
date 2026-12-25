import { jobInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { createJob, jobView } from "@/server/jobs";

export const POST = ownerRoute(async ({ request, session }) =>
  Response.json({ job: jobView(createJob(session.businessId, await readJson(request, jobInput))) }, { status: 201 }),
);
