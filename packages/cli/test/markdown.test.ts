import { expect, test } from "bun:test";
import { excerpt, renderMarkdown } from "../src/markdown";

test("excerpt drops markdown markers", () => {
  const out = excerpt("## Heading\n\nSome **bold** text with [a link](https://example.com).");
  expect(out).toBe("Heading Some bold text with a link.");
});

test("excerpt collapses whitespace and truncates", () => {
  const out = excerpt("word ".repeat(100), 20);
  expect(out.length).toBeLessThanOrEqual(20);
  expect(out.endsWith("…")).toBe(true);
});

test("renderMarkdown keeps the words", () => {
  const out = renderMarkdown("# Title\n\nA paragraph.");
  expect(out).toContain("Title");
  expect(out).toContain("A paragraph.");
});
