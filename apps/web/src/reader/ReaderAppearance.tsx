import { TextAa } from "@phosphor-icons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import { Button } from "@curio/ui/components/button";
import { SegmentedControl } from "@curio/ui/components/ui/segmented-control";
import { TextSizeStepper } from "./TextSizeStepper";
import { TOOLBAR_BUTTON } from "./toolbar";

/**
 * The reader's Appearance panel.
 *
 * A row per setting: the label at the left, the control at the right. Every
 * control is as wide as its own content and shares one right edge, so the panel
 * reads as a column of settings rather than a stack of stretched bars. The
 * panel is as wide as its widest control — three margins opposite a label —
 * and no wider.
 *
 * An article changes in three ways: the face, the size, the line length. A book
 * changes in more, because it is a page rather than a column: the colour of the
 * paper, one column or a spread, and the margins. Those three appear only while
 * a book is open, under a divider.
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

/**
 * The papers a book can be set on, as one choice.
 *
 * Four options in one control, the way a theme picker is normally built: Auto
 * follows the app, and the other three are colours. Auto is a word, not a
 * colour, so it cannot be a swatch — and it is not a second step either, or
 * choosing a colour and then overriding it becomes a two-part decision.
 */
export const BOOK_THEMES: { value: Appearance["theme"]; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "sepia", label: "Sepia" },
  { value: "dark", label: "Dark" },
];

/** One setting: the label at the left, the control at the right. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-9 items-center justify-between gap-3">
      <span className="text-[13px] leading-none text-muted-foreground">{label}</span>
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
      <PopoverContent align="end" sideOffset={8} className="w-[18rem] p-3">
        <h2 className="mb-1 px-0.5 text-[13px] font-semibold leading-none text-foreground">
          Appearance
        </h2>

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
            <div className="my-1.5 h-px bg-border" />

            <Row label="Page">
              <SegmentedControl<Appearance["theme"]>
                label="Page colour"
                value={value.theme}
                onChange={(theme) => onChange({ ...value, theme })}
                options={BOOK_THEMES}
              />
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
