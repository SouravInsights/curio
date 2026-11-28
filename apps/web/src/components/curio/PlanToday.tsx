"use client";

import { usePlan, useRefreshPlan } from "@/lib/queries";
import type { AgentSource } from "@/lib/api";
import { PlanCard } from "./PlanCard";

/**
 * Today — the plan, in the reading column.
 *
 * The plan is the agent's whole output for the day, so it gets the whole
 * column. A sidebar squeezed a two-sentence message and two picks into 320px
 * while the reading column sat empty beside it.
 *
 * The library stays where it always is, on the left, so picking from the pile
 * is the same motion as picking from the plan. Opening a pick leaves this view
 * for the reader, which is the plan doing its job.
 */
export function PlanToday({ onOpen }: { onOpen: (source: AgentSource) => void }) {
  const plan = usePlan();
  const refresh = useRefreshPlan();

  return (
    <div className="scroll-contain h-full overflow-y-auto bg-background">
      {/* The phone starts at the top, under the notch, with the page's own
          margins; only a desk centres it and frames it. */}
      <div className="mx-auto flex min-h-full w-full max-w-[840px] flex-col px-5 pb-10 pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] md:justify-center md:px-10 md:py-16">
        {plan.data?.plan ? (
          <PlanCard
            plan={plan.data.plan}
            at={plan.data.at}
            onOpen={onOpen}
            onRefresh={() => refresh.mutate(false)}
            refreshing={refresh.isPending}
          />
        ) : (
          <p className="type-caption">
            {plan.isLoading
              ? "Reading your library…"
              : "No plan yet. The agent writes one a day, on its own."}
          </p>
        )}
      </div>
    </div>
  );
}
