import { stdout } from "node:process";

/**
 * The terminal look, with no dependency.
 *
 * Color is on only for a real terminal and off when `NO_COLOR` is set, which is
 * the convention every good CLI follows. Nothing here writes a newline of its
 * own, so a caller stays in charge of the shape.
 */

const on = Boolean(stdout.isTTY) && !process.env.NO_COLOR;

const wrap = (code: string) => (text: string) => (on ? `\x1b[${code}m${text}\x1b[0m` : text);

export const c = {
  bold: wrap("1"),
  dim: wrap("2"),
  red: wrap("31"),
  green: wrap("32"),
  yellow: wrap("33"),
  blue: wrap("34"),
  magenta: wrap("35"),
  cyan: wrap("36"),
  gray: wrap("90"),
};

/** A green check and the message. */
export function success(message: string): void {
  console.log(`${c.green("✓")} ${message}`);
}

/** A dim note, for the line after a result. */
export function note(message: string): void {
  console.log(c.gray(message));
}

/** A red cross on stderr, and a non-zero exit for the caller to set. */
export function fail(message: string): never {
  console.error(`${c.red("✗")} ${message}`);
  process.exit(1);
}

/**
 * A one-line spinner for work with no output yet.
 *
 * Returns `stop`, which clears the line. It writes only to a TTY; piped output
 * stays clean. Frame timing is deliberately slow; a fast spinner reads as
 * flicker.
 */
export function spinner(label: string): { stop: (final?: string) => void } {
  if (!on) {
    return { stop: (final) => final && console.log(final) };
  }
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const timer = setInterval(() => {
    stdout.write(`\r${c.cyan(frames[i]!)} ${c.gray(label)}`);
    i = (i + 1) % frames.length;
  }, 80);
  return {
    stop(final) {
      clearInterval(timer);
      stdout.write("\r\x1b[2K");
      if (final) console.log(final);
    },
  };
}

/** "1 document" / "3 documents". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
