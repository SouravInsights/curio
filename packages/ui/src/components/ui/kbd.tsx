import { cn } from "@curio/ui/lib/utils";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      // A keycap is machined plastic, not a chip: the face is top-lit
      // (lightest at the rim, settling downwards), the top edge carries a
      // 1px light-line and the bottom a 1.5px chamfer of shade — the cap's
      // thickness, the part that would meet the switch. Then the elevation
      // doctrine, untouched: a 0.5px hairline ring and exactly one floor
      // blur. The insets are the key's topology, not elevation — they are
      // why the one-blur rule is honoured while a key still has a body.
      // No letterpress on the legend: at 12px, text-shadow is a dirty
      // glyph, not engraving.
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 select-none items-center justify-center gap-1 rounded-[var(--radius-sm)] bg-gradient-to-b from-white to-[#f5f5f8] px-1.5 font-sans text-xs font-medium text-foreground/85",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(16,16,24,0.07),0_0_0_0.5px_rgba(16,16,24,0.1),0_1px_1.5px_rgba(16,16,24,0.05)]",
        "dark:from-foreground/[0.085] dark:to-foreground/[0.045] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.09),inset_0_-1.5px_0_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.4)]",
        "[&_svg:not([class*='size-'])]:size-3",
        // In a tooltip the key is a 16px chip with a 1px inset ring at quarter
        // strength, 11px medium, in the label's own colour at 75% — bright
        // enough to read at a glance on a raised surface.
        "[[data-slot=tooltip-content]_&]:h-4 [[data-slot=tooltip-content]_&]:min-w-4 [[data-slot=tooltip-content]_&]:rounded-[4px] [[data-slot=tooltip-content]_&]:border-0 [[data-slot=tooltip-content]_&]:bg-none [[data-slot=tooltip-content]_&]:bg-transparent [[data-slot=tooltip-content]_&]:shadow-none [[data-slot=tooltip-content]_&]:px-[3px] [[data-slot=tooltip-content]_&]:text-[11px] [[data-slot=tooltip-content]_&]:leading-4 [[data-slot=tooltip-content]_&]:text-popover-foreground/75 [[data-slot=tooltip-content]_&]:ring-1 [[data-slot=tooltip-content]_&]:ring-inset [[data-slot=tooltip-content]_&]:ring-popover-foreground/25",
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
