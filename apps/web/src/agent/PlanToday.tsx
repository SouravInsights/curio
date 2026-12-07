"use client";

import { Compass, Plus } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import { usePlan, useRefreshPlan } from "@/data/queries";
import type { AgentSource } from "@/data/agent";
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
 *
 * With nothing in the library there is no plan to write, so the empty state is
 * a front door rather than a shrug: the two ways in are somebody else's list and
 * a link of your own.
 */
export function PlanToday({
  onOpen,
  onDiscover,
  onAddLink,
}: {
  onOpen: (source: AgentSource) => void;
  onDiscover?: () => void;
  onAddLink?: () => void;
}) {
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
        ) : plan.isPending ? (
          <p className="type-caption">Reading your library…</p>
        ) : (
          <EmptyToday onDiscover={onDiscover} onAddLink={onAddLink} />
        )}
      </div>
    </div>
  );
}

/** No plan yet, and the reason is usually an empty library. Say what to do. */
function EmptyToday({
  onDiscover,
  onAddLink,
}: {
  onDiscover?: () => void;
  onAddLink?: () => void;
}) {
  return (
    <div className="flex max-w-[440px] flex-col items-start">
      <span className="text-green-600 dark:text-green-500">
        <Curio size={34} still />
      </span>
      <h1 className="type-title mt-5">Nothing to plan yet</h1>
      <p className="type-body mt-2 text-muted-foreground">
        The agent writes a plan from what you have read, and it never reads for you. Give it
        something to work from: pick up a list another reader published, or add your first link.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {onDiscover ? (
          <Button onClick={onDiscover} className="gap-2">
            <Compass className="h-4 w-4" weight="bold" />
            Browse Discover
          </Button>
        ) : null}
        {onAddLink ? (
          <Button variant="outline" onClick={onAddLink} className="gap-2">
            <Plus className="h-4 w-4" />
            Add a link
          </Button>
        ) : null}
      </div>
    </div>
  );
}
