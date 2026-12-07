import { TextAa } from "@phosphor-icons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import { Button } from "@curio/ui/components/button";
import { SegmentedControl } from "@curio/ui/components/ui/segmented-control";
import { cn } from "@curio/ui/lib/utils";
import { TextSizeStepper } from "./TextSizeStepper";
import { TOOLBAR_BUTTON } from "./toolbar";

/**
 * The reader's Appearance panel.
 *
 * An article changes in three ways: the face, the size, the line length. A book
 * changes in more, because it is a page rather than a column: the colour of the
 * paper, whether it reads as one column or a spread, and how wide the margins
 * are. Those three are offered only while a book is open.
 *
 * It lives in the reader's header rather than in a settings page, because the
 * thing being changed is on screen. The choices stick across documents.
 */

export interface Appearance {
  font: "sans" | "serif";
  /** percentage of the base text size */
  scale: number;
  width: "narrow" | "wide";
  /** A book's paper. "system" follows the app's light or dark theme. */
  theme: "system" | "light" | "sepia" | "dark";
  /** A book's columns on a wide screen. */
  columns: "single" | "two";
  /** A book's side margins. */
  margin: "narrow" | "medium" | "wide";
}

export const APPEARANCE_DEFAULT: Appearance = {
  font: "serif",
  scale: 100,
  width: "wide",
  theme: "system",
  columns: "two",
  margin: "medium",
};

/** A stored setting from before a field existed still reads. */
export function withDefaults(value: Partial<Appearance> | null | undefined): Appearance {
  return { ...APPEARANCE_DEFAULT, ...value };
}

/** Inter, loaded by `next/font` on the body as `--font-inter`. */
const SANS = "var(--font-inter), ui-sans-serif, system-ui, sans-serif";

/**
 * The face and size the text is set in, as inline style.
 *
 * Both faces are named: an unset sans case falls through to `.reader-prose`'s
 * `--font-reading`. The size is the face's own base times the scale, not a bare
 * percentage — a percentage resolves against the parent.
 */
export function appearanceStyle(value: Appearance): React.CSSProperties {
  const serif = value.font === "serif";
  return {
    fontFamily: serif ? "var(--font-reading)" : SANS,
    fontSize: `calc(var(${serif ? "--text-reading-serif" : "--text-reading"}) * ${value.scale / 100})`,
  };
}

/** The colours of a book's page. `system` takes the app's own paper. */
export const BOOK_THEMES: Record<Appearance["theme"], { label: string; swatch: string }> = {
  system: {
    label: "Follow the app",
    swatch: "linear-gradient(135deg, #ffffff 0 50%, #1a1a1a 50% 100%)",
  },
  light: { label: "Light", swatch: "#ffffff" },
  sepia: { label: "Sepia", swatch: "#f6ecd6" },
  dark: { label: "Dark", swatch: "#1a1a1a" },
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-9 items-center justify-between gap-3">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export function ReaderAppearance({
  value,
  onChange,
  onOpenChange,
  book = false,
}: {
  value: Appearance;
  onChange: (value: Appearance) => void;
  /** Lets the toolbar stand its tooltips down while this is open. */
  onOpenChange?: (open: boolean) => void;
  /** A book adds paper, columns and margins to the panel. */
  book?: boolean;
}) {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Appearance"
          title="Appearance"
          className={TOOLBAR_BUTTON}
        >
          <TextAa />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-3">
        <h2 className="mb-1.5 text-[13px] font-semibold text-foreground">Appearance</h2>

        <Row label="Font">
          <SegmentedControl<Appearance["font"]>
            label="Font"
            value={value.font}
            onChange={(font) => onChange({ ...value, font })}
            options={[
              { value: "sans", label: "Sans" },
              { value: "serif", label: "Serif" },
            ]}
          />
        </Row>

        <Row label="Text size">
          <TextSizeStepper
            value={value.scale}
            onChange={(scale) => onChange({ ...value, scale })}
          />
        </Row>

        {book ? (
          <>
            <Row label="Page">
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Page colour">
                {(Object.keys(BOOK_THEMES) as Appearance["theme"][]).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    role="radio"
                    aria-checked={value.theme === theme}
                    aria-label={BOOK_THEMES[theme].label}
                    onClick={() => onChange({ ...value, theme })}
                    style={{ background: BOOK_THEMES[theme].swatch }}
                    className={cn(
                      "h-6 w-6 rounded-full border transition-shadow",
                      value.theme === theme
                        ? "border-foreground ring-2 ring-foreground/30 ring-offset-1 ring-offset-popover"
                        : "border-black/20 hover:ring-2 hover:ring-foreground/15 hover:ring-offset-1 hover:ring-offset-popover dark:border-white/25",
                    )}
                  />
                ))}
              </div>
            </Row>

            <Row label="Columns">
              <SegmentedControl<Appearance["columns"]>
                label="Columns"
                value={value.columns}
                onChange={(columns) => onChange({ ...value, columns })}
                options={[
                  { value: "single", label: "One" },
                  { value: "two", label: "Two" },
                ]}
              />
            </Row>

            <Row label="Margin">
              <SegmentedControl<Appearance["margin"]>
                label="Margin"
                value={value.margin}
                onChange={(margin) => onChange({ ...value, margin })}
                options={[
                  { value: "narrow", label: "Narrow" },
                  { value: "medium", label: "Medium" },
                  { value: "wide", label: "Wide" },
                ]}
              />
            </Row>
          </>
        ) : (
          <Row label="Width">
            <SegmentedControl<Appearance["width"]>
              label="Width"
              value={value.width}
              onChange={(width) => onChange({ ...value, width })}
              options={[
                { value: "narrow", label: "Narrow" },
                { value: "wide", label: "Wide" },
              ]}
            />
          </Row>
        )}
      </PopoverContent>
    </Popover>
  );
}
