import {
  Books,
  Cards,
  Compass,
  GearSix,
  Highlighter,
  MagnifyingGlass,
  Question,
  Sparkle,
  SunHorizon,
  Tag,
  UserPlus,
} from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Kbd } from "@curio/ui/components/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@curio/ui/components/tooltip";
import { keyFor } from "@/shell/shortcuts";
import { ThemeToggle } from "./ThemeToggle";
import { Curio } from "@curio/ui/components/curio/mascot";
import { cn } from "@curio/ui/lib/utils";

/**
 * The rail's destinations. Each one is a surface the app actually has — the
 * library and its ways in (search your own, discover everyone else's), the
 * marks you left, and the agent. A destination that is a dead end is worse than
 * no destination.
 */
const ITEMS = [
  { id: "today", label: "Today", Icon: SunHorizon, keys: keyFor("today") },
  { id: "library", label: "Library", Icon: Books, keys: keyFor("library") },
  { id: "search", label: "Search", Icon: MagnifyingGlass, keys: keyFor("search") },
  { id: "discover", label: "Discover", Icon: Compass, keys: keyFor("discover") },
  { id: "curio", label: "Ask", Icon: Sparkle, keys: keyFor("curio") },
  { id: "highlights", label: "Highlights", Icon: Highlighter, keys: keyFor("highlights") },
  { id: "review", label: "Review", Icon: Cards, keys: keyFor("review") },
  { id: "topics", label: "Topics", Icon: Tag, keys: keyFor("topics") },
] as const;

/**
 * A guest's rail: the same order as everyone's, with Discover promoted to the
 * front. Nothing is hidden — a guest should see what Curio is — and the surfaces
 * that need an account are gated in place.
 */
const GUEST_ITEMS = [
  { id: "discover", label: "Discover", Icon: Compass, keys: keyFor("discover") },
  { id: "today", label: "Today", Icon: SunHorizon, keys: keyFor("today") },
  { id: "library", label: "Library", Icon: Books, keys: keyFor("library") },
  { id: "search", label: "Search", Icon: MagnifyingGlass, keys: keyFor("search") },
  { id: "curio", label: "Ask", Icon: Sparkle, keys: keyFor("curio") },
  { id: "highlights", label: "Highlights", Icon: Highlighter, keys: keyFor("highlights") },
  { id: "review", label: "Review", Icon: Cards, keys: keyFor("review") },
  { id: "topics", label: "Topics", Icon: Tag, keys: keyFor("topics") },
] as const;

/** The global rail. Destinations are Curio's; the frame is the app's. */
export function NavRail({
  view,
  onView,
  guest = false,
  onSignIn,
  showSignInHint = false,
}: {
  view: string;
  onView: (view: string) => void;
  /** A visitor with no account: two destinations, and an invitation. */
  guest?: boolean;
  onSignIn?: () => void;
  /** Quiet mark on the invitation while the guest has something worth keeping. */
  showSignInHint?: boolean;
}) {
  // A guest gets the room and their own pile, nothing that needs an account.
  const items = guest ? GUEST_ITEMS : ITEMS;
  return (
    <nav
      aria-label="Primary"
      className="relative z-20 flex w-16 shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-3"
    >
      <div className="mb-3 text-green-600 dark:text-green-500" title="Curio">
        <Curio size={30} still />
      </div>

      {items.map(({ id, label, Icon, keys }) => (
        <RailButton
          key={id}
          id={id}
          label={label}
          keys={keys}
          active={view === id}
          onClick={() => onView(id)}
        >
          <Icon className="h-[18px] w-[18px]" weight={view === id ? "fill" : "regular"} />
        </RailButton>
      ))}

      <div className="flex-1" />

      <ThemeToggle />

      {guest ? (
        <RailButton
          id="signin"
          label="Create an account"
          active={false}
          hint={showSignInHint}
          onClick={() => onSignIn?.()}
        >
          <UserPlus className="h-[18px] w-[18px]" />
        </RailButton>
      ) : null}
      <RailButton
        id="settings"
        label="Settings"
        keys={keyFor("settings")}
        active={view === "settings"}
        onClick={() => onView("settings")}
      >
        <GearSix className="h-[18px] w-[18px]" weight={view === "settings" ? "fill" : "regular"} />
      </RailButton>

      {/* Help is a real page, so it is a real link — not a button that does nothing. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Help and API docs"
            className="h-9 w-9 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <a href="/docs">
              <Question className="h-[18px] w-[18px]" />
            </a>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Help & API</TooltipContent>
      </Tooltip>
    </nav>
  );
}

function RailButton({
  id,
  label,
  keys,
  active,
  hint = false,
  onClick,
  children,
}: {
  id: string;
  label: string;
  keys?: string;
  active: boolean;
  /** A small dot: there is something here worth the tap. */
  hint?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-current={active}
          onClick={onClick}
          className={cn(
            "relative h-9 w-9 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            active && "bg-sidebar-accent text-sidebar-accent-foreground",
          )}
        >
          {children}
          {hint ? (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-green-600 dark:bg-green-500"
            />
          ) : null}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right" data-id={id} className="flex items-center gap-2">
        {label}
        {keys ? <Kbd>{keys}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
