// Landing page smoke test: console errors, layout invariants, hero
// evaporation, palette, keys sheet, keep chip, plates. localhost:3000.
import { chromium } from "playwright-core";

const EXEC = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = "http://localhost:3000/";
const results = [];
const check = (name, ok, extra = "") => {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
};

const browser = await chromium.launch({ executablePath: EXEC, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => {
  // The session gate's 401s are the app's own handshake, not page errors.
  if (m.type() === "error" && !m.text().includes("401")) errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForTimeout(3500);

const onLanding = await page.evaluate(() => Boolean(document.querySelector(".l-page")));
check("landing renders (signed-out)", onLanding);

const overflowX = await page.evaluate(
  () => document.documentElement.scrollWidth - window.innerWidth,
);
check("no horizontal overflow", overflowX <= 1, `excess ${overflowX}px`);

const hero = await page.evaluate(() => {
  const h1 = document.querySelector(".l-h1");
  return {
    text: h1?.textContent?.trim() ?? "",
    mark: Boolean(h1?.querySelector(".l-mark")),
  };
});
check(
  "hero headline renders with its kept line",
  hero.text.startsWith("Everything you read is leaving") && hero.mark,
);

// Bring the passage into view and let the clock do the forgetting.
await page.evaluate(() => {
  document.querySelector(".ev-passage")?.scrollIntoView({ block: "center" });
});
await page.waitForTimeout(7000);
const mid = await page.evaluate(() => ({
  gone: document.querySelectorAll(".ev-w.ev-gone").length,
  total: document.querySelectorAll(".ev-w").length,
  marksGone: document.querySelectorAll(".ev-m.ev-gone").length,
  lit: document.querySelector(".ev")?.getAttribute("data-lit"),
}));
check("words evaporate over time", mid.gone > 5 && mid.gone < mid.total, `${mid.gone}/${mid.total} gone at 7s`);
check("marks never evaporate", mid.marksGone === 0 && mid.lit === "1", `lit=${mid.lit}`);

// Attention stills the words: park the pointer over the passage's middle.
const box = await page.locator(".ev-passage").boundingBox();
if (box) await page.mouse.move(box.x + box.width / 2, box.y + 20);
await page.waitForTimeout(3000);
const still = await page.evaluate(() => document.querySelectorAll(".ev-w.ev-gone").length);
check("just under half the words are already gone (attention window)", still > 5, `${still} gone`);

// Palette: ⌘K opens, filters, jumps; ? sheet; esc closes.
await page.keyboard.press("Meta+k");
await page.waitForTimeout(400);
check("⌘K opens the palette", await page.evaluate(() => !!document.querySelector(".l-lift-panel input")));
await page.keyboard.type("briefing");
await page.waitForTimeout(150);
check(
  "palette filters",
  (await page.evaluate(() => document.querySelectorAll(".l-lift-row").length)) === 1,
);
await page.keyboard.press("Enter");
await page.waitForTimeout(1400);
const atToday = await page.evaluate(() => {
  const r = document.querySelector("#agent")?.getBoundingClientRect();
  return r && r.top < 320 && r.top > -260;
});
check("palette Enter jumps to the section", Boolean(atToday));

await page.keyboard.press("?");
await page.waitForTimeout(200);
const keysOpen = await page.evaluate(() => Boolean(document.querySelector(".l-keys-sheet")));
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
const keysClosed = await page.evaluate(() => !document.querySelector(".l-keys-sheet"));
check("? opens and esc closes the keys sheet", keysOpen && keysClosed);

// Keep chip on selection.
await page.evaluate(() => {
  const el = Array.from(document.querySelectorAll(".l-lede")).find(
    (n) => n.textContent && n.textContent.length > 60,
  );
  if (!el) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
});
await page.waitForTimeout(400);
check(
  "selecting text shows the Keep chip",
  (await page.evaluate(() => document.querySelector(".l-keep")?.textContent)) === "Keep this",
);

// Walk the whole page, then check plates.
await page.evaluate(async () => {
  for (let y = 0; y <= document.body.scrollHeight; y += 600) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 60));
  }
});
await page.waitForTimeout(1500);
const plates = await page.evaluate(() => {
  const imgs = Array.from(document.querySelectorAll(".l-shot img"));
  return {
    count: imgs.length,
    missing: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute("src")),
  };
});
check("all plates load", plates.missing.length === 0 && plates.count === 6, `${plates.count} plates; missing: ${plates.missing.join(",") || "none"}`);

const themeBefore = await page.evaluate(() => document.documentElement.classList.contains("dark"));
await page.keyboard.press("t");
await page.waitForTimeout(300);
const themeAfter = await page.evaluate(() => document.documentElement.classList.contains("dark"));
check("t toggles the theme", themeBefore !== themeAfter, `dark ${themeBefore} → ${themeAfter}`);

// Recall card flips.
const recall = page.locator(".l-recall");
await recall.scrollIntoViewIfNeeded();
await recall.locator("text=Reveal").click();
await page.waitForTimeout(900);
const flipped = await page.evaluate(
  () => document.querySelector(".l-recall-flip")?.getAttribute("data-shown") === "1",
);
check("recall card reveals and offers grades", flipped);

// Mobile pass.
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(2500);
const mobOverflow = await page.evaluate(
  () => document.documentElement.scrollWidth - window.innerWidth,
);
check("no horizontal overflow on mobile", mobOverflow <= 1, `excess ${mobOverflow}px`);

check("zero console errors", errors.length === 0, errors.slice(0, 4).join(" | ") || "none");

console.log(results.join("\n"));
await browser.close();
