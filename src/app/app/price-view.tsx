"use client";

import { useState } from "react";
import { BackIcon, ChevronIcon } from "@/components/icons";
import { Choices, Field } from "@/components/ui/field";
import type { LocalDraft } from "@/lib/offline/db";
import { discardDraft, updateDraft } from "@/lib/offline/store";
import { REASONS, type Reason } from "@/lib/types";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";
import { PhotoStrip } from "./photo-strip";

export function PriceView({ draft, job }: { draft: LocalDraft; job: JobView | null }) {
  const [description, setDescription] = useState(draft.content.description);
  return (
    <>
      <button className="-ml-2 inline-flex min-h-14 items-center gap-1 pr-3 font-bold text-chalk underline" onClick={() => go("home")}>
        <BackIcon /> Extras
      </button>
      <button className="mb-4 flex min-h-14 w-full items-center justify-between gap-2 border-y border-kerb text-left" onClick={() => go("jobs", draft.id)}>
        <span className="min-w-0 truncate">
          Job: <strong>{job?.name ?? "choose later"}</strong>
        </span>
        <ChevronIcon />
      </button>
      <PhotoStrip draft={draft} />
      <div className="mt-6 grid gap-6">
        <Field
          label="What is the extra?"
          value={description}
          maxLength={500}
          placeholder="Move the sink outlet 40 cm"
          onChange={(event) => {
            const text = event.target.value;
            setDescription(text);
            void updateDraft(draft.id, (content) => ({ ...content, description: text }));
          }}
        />
        <Choices<Reason>
          legend="Why"
          value={draft.content.reason}
          onChange={(reason) => void updateDraft(draft.id, (content) => ({ ...content, reason }))}
          options={(Object.keys(REASONS) as Reason[]).map((value) => ({ value, label: REASONS[value] }))}
        />
        <button className="btn btn-quiet" onClick={() => void discardDraft(draft.id).then(() => go("home", null, { replace: true }))}>
          Delete this draft
        </button>
      </div>
    </>
  );
}
