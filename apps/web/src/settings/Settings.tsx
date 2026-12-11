"use client";

import { useEffect, useState } from "react";
import { ArrowSquareOut, CaretLeft, Check, Copy, SignOut } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Input } from "@curio/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@curio/ui/components/select";
import { Switch } from "@curio/ui/components/switch";
import { Curio } from "@curio/ui/components/curio/mascot";
import { toast } from "@curio/ui/components/toast";
import { SegmentedControl } from "@curio/ui/components/ui/segmented-control";
import { cn } from "@curio/ui/lib/utils";
import { isDark, setDark } from "@/shell/theme";
import {
  useApiKeys,
  useCreateApiKey,
  useDeleteApiKey,
  usePlan,
  useRefreshPlan,
  useSignOut,
  useUpdateMe,
  useUpdatePlanSettings,
} from "@/data/queries";
import { TextSizeStepper } from "@/reader/TextSizeStepper";
import { ProfileSettings } from "@/social/ProfileSettings";
import { ROW } from "@/library/LibraryList";
import { READER_THEMES, type Appearance } from "@/reader/ReaderAppearance";
import type { ApiKey, Me } from "@/data/api";
import { deleteAccount, exportLibrary } from "@/data/api";

/**
 * Settings, as the pane system: an index and a room.
 *
 * Every other destination is a list in the left pane — Settings is too. The
 * index is that pane: the sidebar surface, the fixed header strip, the same
 * `ROW` shape and selection tint as the library list. The room (reading knobs,
 * the briefing's controls, keys, the account) takes the reading surface beside
 * it. On a phone they take turns on one screen: the index, then the room it
 * opened, with a back row between them.
 *
 * A row is a label and its control, separated by hairlines. Two things are not
 * rows and do not pretend to be: the account identity, and the way out —
 * sign-out is a full-width outline button at the bottom of the Account room,
 * red on hover only.
 */
export function SettingsIndex({
  pane,
  onPick,
}: {
  pane: SettingsRoomId;
  onPick: (pane: SettingsRoomId) => void;
}) {
  return (
    <aside className="flex h-full min-w-0 flex-col bg-sidebar">
      <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h1 className="type-heading min-w-0 truncate">Settings</h1>
      </header>
      <nav
        className="flex min-h-0 flex-1 flex-col overflow-y-auto scroll-contain pb-6"
        aria-label="Settings sections"
      >
        {PANES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={pane === item.id}
            onClick={() => onPick(item.id)}
            className={cn(ROW, "hover:bg-foreground/[0.03]", pane === item.id && "bg-foreground/5")}
          >
            <span
              className={cn(
                "type-body",
                pane === item.id ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
          </button>
        ))}
        <span className="type-caption mt-auto pl-3 pt-6 text-faint-foreground">Curio 0.1.0</span>
      </nav>
    </aside>
  );
}

/** One room's controls, on the reading surface. `onBack` is the phone's way out. */
export function SettingsRoom({
  pane,
  user,
  appearance,
  onAppearance,
  onBack,
}: {
  pane: SettingsRoomId;
  user: Me;
  appearance: Appearance;
  onAppearance: (value: Appearance) => void;
  onBack: () => void;
}) {
  const signOut = useSignOut();
  const updateMe = useUpdateMe();
  const [dark, setDarkState] = useState(true);
  const [signedOut, setSignedOut] = useState(false);

  const planState = usePlan();
  const updateSettings = useUpdatePlanSettings();
  const refreshPlan = useRefreshPlan();
  const settings = planState.data?.settings;
  const agentAddress = planState.data?.agentAddress ?? null;
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);

  const keys = useApiKeys();
  const createKey = useCreateApiKey();
  const deleteKey = useDeleteApiKey();
  /** The key itself, held only long enough to copy it. The server keeps a hash. */
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /** Take the whole library as one JSON file. */
  async function downloadLibrary() {
    setExporting(true);
    try {
      const data = await exportLibrary();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "curio-library.json";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Library downloaded.");
    } catch {
      toast.error("Could not export your library. Try again.");
    } finally {
      setExporting(false);
    }
  }

  /** Delete the account, then leave. The session dies with the user row. */
  async function deleteAccountAndLeave() {
    const yes = window.confirm(
      "Delete your account and everything in it? This cannot be undone.",
    );
    if (!yes) return;
    setDeleting(true);
    try {
      await deleteAccount();
      window.location.assign("/");
    } catch {
      setDeleting(false);
      toast.error("Could not delete the account. Try again.");
    }
  }

  function create() {
    setCopied(false);
    createKey.mutate("", {
      onSuccess: (created) => setFresh(created.key),
      onError: () => {
        setFresh(null);
        toast.error("Could not create a key. Try again.");
      },
    });
  }

  function copyKey() {
    if (!fresh) return;
    void navigator.clipboard
      .writeText(fresh)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  }

  function copyAddress() {
    if (!agentAddress) return;
    void navigator.clipboard
      .writeText(agentAddress)
      .then(() => setCopiedAddress(true))
      .catch(() => setCopiedAddress(false));
  }

  useEffect(() => {
    setEmail(settings?.email ?? "");
  }, [settings?.email]);

  /**
   * The hour is local, so the zone has to be too. A reader who has never touched
   * the control is sitting on the server default, UTC, which is the wrong 7am
   * almost everywhere; adopt the browser's zone once, silently.
   */
  useEffect(() => {
    if (!settings || settings.timezone !== "UTC") return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && zone !== "UTC") updateSettings.mutate({ timezone: zone });
    // Once per visit is enough; the mutation flips the stored zone off "UTC".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.timezone]);

  useEffect(() => {
    setDarkState(isDark());
  }, []);

  /**
   * Write today's plan and email it.
   *
   * The wait is a model call, so the button says what it is doing, and the answer
   * says where the plan went. Without it, "no email arrived" and "it was never
   * sent" look exactly the same from here.
   */
  function sendNow() {
    setStatus(null);
    refreshPlan.mutate(true, {
      onSuccess: (state) => {
        const to = state.settings.email ?? user.email;
        setStatus(
          state.delivery === "email"
            ? { ok: true, text: `Sent to ${to}.` }
            : state.plan
              ? { ok: false, text: "Written, but not sent. Email needs a Resend key." }
              : { ok: false, text: "Nothing to plan: no unread pieces and no highlights due." },
        );
      },
      onError: (error) =>
        setStatus({
          ok: false,
          text: error instanceof Error ? error.message : "Could not write the plan.",
        }),
    });
  }

  function chooseTheme(next: boolean) {
    setDark(next);
    setDarkState(next);
  }

  async function leave() {
    setSignedOut(true);
    await signOut.mutateAsync();
  }

  const current = PANES.find((item) => item.id === pane)!;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* A way back, on the phone; on larger screens the index does that job. */}
      <header className="header-bar flex shrink-0 items-center gap-1 border-b border-border px-2 sm:hidden">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Back to all settings"
          onClick={onBack}
        >
          <CaretLeft className="h-4 w-4" />
        </Button>
        <h1 className="type-heading min-w-0 flex-1 truncate">{current.label}</h1>
      </header>

      <div key={pane} className="min-h-0 min-w-0 flex-1 overflow-y-auto scroll-contain">
        <div className="mx-auto flex max-w-[600px] flex-col gap-9 px-6 py-8 sm:px-10 sm:py-10">
          {pane === "reading" ? (
            <Section title={current.label}>
              <Row label="Typeface" description="Serif is the default.">
                <SegmentedControl
                  label="Typeface"
                  value={appearance.font}
                  onChange={(font) => onAppearance({ ...appearance, font })}
                  options={[
                    { value: "serif", label: "Serif" },
                    { value: "sans", label: "Sans" },
                  ]}
                />
              </Row>
              <Row label="Text size">
                <TextSizeStepper
                  value={appearance.scale}
                  onChange={(scale) => onAppearance({ ...appearance, scale })}
                />
              </Row>
              <Row label="Theme" description="The paper the text sits on.">
                <SegmentedControl
                  label="Theme"
                  value={appearance.theme}
                  onChange={(theme) => onAppearance({ ...appearance, theme })}
                  options={READER_THEMES}
                />
              </Row>
              <Row label="Column width" description="Narrow keeps the line shorter.">
                <SegmentedControl
                  label="Column width"
                  value={appearance.width}
                  onChange={(width) => onAppearance({ ...appearance, width })}
                  options={[
                    { value: "narrow", label: "Narrow" },
                    { value: "wide", label: "Wide" },
                  ]}
                />
              </Row>
            </Section>
          ) : null}

          {pane === "appearance" ? (
            <Section title={current.label}>
              <Row label="Theme" description="Chosen once, kept across visits.">
                <SegmentedControl
                  label="Theme"
                  value={dark ? "dark" : "light"}
                  onChange={(value) => chooseTheme(value === "dark")}
                  options={[
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]}
                />
              </Row>
            </Section>
          ) : null}

          {pane === "briefing" ? (
            <Section title={current.label}>
              {agentAddress ? (
                <Row
                  label="Your agent's address"
                  description="Newsletters and forwards mailed here become reading. A question mailed here gets an answer — from your library."
                >
                  <div className="flex items-center gap-1.5">
                    <code className="type-caption font-mono text-foreground">{agentAddress}</code>
                    <button
                      type="button"
                      onClick={copyAddress}
                      aria-label="Copy the agent's address"
                      className="grid h-6 w-6 flex-none place-items-center rounded-[var(--radius-control)] text-muted-foreground hover:bg-[var(--hover)] hover:text-foreground"
                    >
                      {copiedAddress ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </Row>
              ) : null}
              <Row
                label="Daily briefing"
                description="One piece to read and one to remember, written for you each day."
              >
                <Switch
                  aria-label="Daily briefing"
                  checked={settings?.enabled ?? true}
                  disabled={!settings}
                  onCheckedChange={(enabled) => updateSettings.mutate({ enabled })}
                />
              </Row>
              <Row label="Time" description="In your own timezone.">
                <Select
                  value={String(settings?.hour ?? 7)}
                  disabled={!settings}
                  onValueChange={(value) =>
                    updateSettings.mutate({
                      hour: Number(value),
                      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    })
                  }
                >
                  <SelectTrigger
                    aria-label="Briefing time"
                    className="h-7 w-[104px] flex-none rounded-[var(--radius-row)] border border-border bg-background px-2.5 text-[12.5px] font-medium tabular-nums text-foreground hover:bg-foreground/[0.03] focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-ring/40 [&>span]:line-clamp-none"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOURS.map((hour) => (
                      <SelectItem key={hour} value={String(hour)}>
                        {hourLabel(hour)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row label="Send to" description="Where the briefing is emailed.">
                <Input
                  type="email"
                  inputMode="email"
                  aria-label="Briefing email address"
                  value={email}
                  placeholder={user.email}
                  onChange={(event) => setEmail(event.target.value)}
                  onBlur={() => {
                    const next = email.trim();
                    if (next !== (settings?.email ?? ""))
                      updateSettings.mutate({ email: next || null });
                  }}
                  className="h-7 w-[180px] text-[12.5px]"
                />
              </Row>
              <Row label="Send one now" description="Instead of waiting for tomorrow.">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!settings || refreshPlan.isPending}
                  onClick={sendNow}
                  className="flex-none"
                >
                  {refreshPlan.isPending ? "Sending…" : "Send"}
                </Button>
              </Row>
              {status ? (
                <p
                  role="status"
                  className={`pb-3.5 type-caption ${status.ok ? "text-foreground" : "text-destructive"}`}
                >
                  {status.text}
                </p>
              ) : null}
            </Section>
          ) : null}

          {pane === "agents" ? (
            <Section title={current.label}>
              <Row
                label="API keys"
                description="Connect Claude, ChatGPT, Cursor or another agent to this library."
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={createKey.isPending}
                  onClick={create}
                  className="flex-none"
                >
                  {createKey.isPending ? "Creating…" : "Create key"}
                </Button>
              </Row>

              {fresh ? (
                <div className="pb-3.5">
                  <div className="flex items-start gap-2 rounded-[var(--radius-card)] border border-border bg-card p-3">
                    <code className="type-caption min-w-0 flex-1 break-all font-mono text-foreground">
                      {fresh}
                    </code>
                    <button
                      type="button"
                      onClick={copyKey}
                      aria-label="Copy the key"
                      className="grid h-6 w-6 flex-none place-items-center rounded-[var(--radius-control)] text-muted-foreground hover:bg-[var(--hover)] hover:text-foreground"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <p className="type-caption mt-2 text-muted-foreground">
                    Copy it now. You will not see it again.
                  </p>
                </div>
              ) : null}

              {keys.data?.length ? (
                <div className="divide-y divide-border">
                  {keys.data.map((key) => (
                    <div key={key.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="type-caption truncate font-mono text-foreground">
                          {key.prefix}…
                        </p>
                        <p className="type-meta text-muted-foreground">{keyAge(key)}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deleteKey.isPending}
                        onClick={() =>
                          deleteKey.mutate(key.id, {
                            onSuccess: () => toast.success("Key deleted."),
                            onError: () => toast.error("Could not delete the key."),
                          })
                        }
                        className="flex-none text-muted-foreground hover:text-destructive"
                      >
                        Delete
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="type-caption pb-3.5 text-muted-foreground">No keys yet.</p>
              )}

              <a href="/docs" className="group flex items-center justify-between gap-4 py-3.5">
                <span className="min-w-0">
                  <span className="block type-body text-foreground">The API and the harness</span>
                  <span className="mt-0.5 block type-caption text-faint-foreground">
                    Your library, available to the agents you already run.
                  </span>
                </span>
                <ArrowSquareOut className="h-4 w-4 flex-none text-faint-foreground transition-colors group-hover:text-foreground" />
              </a>
            </Section>
          ) : null}

          {pane === "account" ? (
            <>
              <ProfileSettings user={user} />

              <Section title="Reader highlights">
                <Row
                  label="Share my highlights"
                  description="Let other readers see the lines you marked, as a count. Your notes are never shared, and your name appears only where you have published."
                >
                  <Switch
                    aria-label="Share my highlights"
                    checked={user.shareHighlights !== false}
                    onCheckedChange={(shareHighlights) =>
                      updateMe.mutate(
                        { shareHighlights },
                        {
                          onSuccess: () =>
                            toast.success(
                              shareHighlights
                                ? "Your highlights are shared."
                                : "Your highlights are private.",
                            ),
                          onError: () => toast.error("Could not save that. Try again."),
                        },
                      )
                    }
                  />
                </Row>
              </Section>

              <Section title="Account">
                <div className="flex items-center gap-3 py-3.5">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-muted text-green-600 dark:text-green-500">
                    <Curio size={20} still />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="type-body truncate text-foreground">{user.name || "Reader"}</p>
                    <p className="type-caption truncate text-faint-foreground">{user.email}</p>
                  </div>
                </div>
                <div className="py-3.5">
                  <Button
                    variant="outline"
                    onClick={() => void leave()}
                    disabled={signedOut}
                    className="w-full text-muted-foreground hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive"
                  >
                    <SignOut className="h-4 w-4" />
                    {signedOut ? "Signing out…" : "Sign out"}
                  </Button>
                </div>
              </Section>

              <Section title="Your data">
                <Row
                  label="Download your library"
                  description="Every document and highlight, as one JSON file."
                >
                  <Button variant="outline" onClick={() => void downloadLibrary()} disabled={exporting}>
                    {exporting ? "Preparing…" : "Download"}
                  </Button>
                </Row>
                <Row
                  label="Delete account"
                  description="Removes your library and everything in it. Cannot be undone."
                >
                  <Button
                    variant="outline"
                    onClick={() => void deleteAccountAndLeave()}
                    disabled={deleting}
                    className="text-muted-foreground hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive"
                  >
                    {deleting ? "Deleting…" : "Delete account"}
                  </Button>
                </Row>
              </Section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** "Last used 2 hours ago", or when it was made if it has never been used. */
function keyAge(key: ApiKey): string {
  return key.lastUsedAt ? `Last used ${ago(key.lastUsedAt)}` : `Created ${ago(key.createdAt)}`;
}

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** The hours a briefing can run at, as the picker lists them. */
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** 7 → "7:00 AM". The reader's hour, not a 24-hour clock. */
function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const clock = hour % 12 === 0 ? 12 : hour % 12;
  return `${clock}:00 ${suffix}`;
}

/** The rooms. The rail's order — reading first; account last, with the way out inside. */
const PANES = [
  { id: "reading", label: "Reading" },
  { id: "appearance", label: "Appearance" },
  { id: "briefing", label: "Briefing" },
  { id: "agents", label: "Agents" },
  { id: "account", label: "Account" },
] as const;

export type SettingsRoomId = (typeof PANES)[number]["id"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="type-label">{title}</h2>
      <div className="mt-1.5 divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <p className="type-body text-foreground">{label}</p>
        {description ? (
          <p className="type-caption mt-0.5 text-faint-foreground">{description}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}
