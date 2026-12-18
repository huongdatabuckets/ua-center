// Builds artifacts/compare/index.html: each app screenshot (written by the Playwright specs into artifacts/step*/)
// next to the Cost Center reference it copies (docs/SPEC.md "Kiểm số · Giao diện"). Run after `npm run e2e`.
// Reference images are linked, never copied or changed (CLAUDE.md: không sửa reference/).
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "artifacts", "compare");

/** [app screenshot under artifacts/, reference file, what to look at, known differences (docs/OPEN-QUESTIONS.md)] */
const PAIRS = [
  ["step5/form.png", "01-form-truoc-khi-chay.jpg", "Form before Run Report", ""],
  ["step6/02-group-by-date.png", "02-ket-qua-group-theo-ngay.jpg", "Group by Date (Row Groups: Date first)", "#21: View shows no preset for a custom grouping"],
  ["step6/expanded.png", "05-mo-campaign-ra-country.png", "Campaign opened to Country, data bars", ""],
  ["step6/view-country.png", "09-view-country.jpg", "View: Country", ""],
  ["step7/10-mini-chart.png", "10-mini-chart-popover.jpg", "Mini chart popover", ""],
  ["step7/13-full-screen.png", "13-full-screen-total-pagination.jpg", "Full screen with Total and pagination", ""],
  ["step7/15-ai-chat.png", "15-ai-chat-panel.jpg", "AI Chat panel", "Chat itself is Phase 2 (input disabled)"],
  ["step6/dark.png", "17-dark-mode.jpg", "Dark mode", "#22: dark bar colour chosen by us"],
  ["step6/network-level.png", "18-view-default-network-level.jpg", "Default view, network level", ""],
];

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function main() {
  await mkdir(join(OUT, "app"), { recursive: true });
  const missing = [];
  const rows = [];
  for (const [shot, ref, title, note] of PAIRS) {
    const source = join(ROOT, "artifacts", shot);
    if (!existsSync(source)) {
      missing.push(shot);
      continue;
    }
    if (!existsSync(join(ROOT, "reference", "screenshots", ref))) throw new Error(`reference/screenshots/${ref} is missing`);
    const name = shot.replace("/", "-");
    await copyFile(source, join(OUT, "app", name));
    rows.push(`<section>
  <h2>${escape(title)}${note ? ` <small>${escape(note)}</small>` : ""}</h2>
  <div class="pair">
    <figure><img src="app/${name}" alt="UA Center: ${escape(title)}"><figcaption>UA Center · ${escape(shot)}</figcaption></figure>
    <figure><img src="../../reference/screenshots/${ref}" alt="Reference: ${escape(title)}"><figcaption>Reference · ${escape(ref)}</figcaption></figure>
  </div>
</section>`);
  }
  if (missing.length > 0) throw new Error(`Run npm run e2e first; missing screenshots: ${missing.join(", ")}`);
  await writeFile(join(OUT, "index.html"), page(rows), "utf8");
  console.log(`artifacts/compare/index.html: ${rows.length} pairs`);
}

const page = (rows) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>UA Center · side by side with references</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 24px; color: #1f1f1f; background: #fafafa; }
  h1 { font-size: 20px; } h2 { font-size: 15px; margin: 28px 0 8px; } small { color: #8c8c8c; font-weight: normal; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  figure { margin: 0; background: white; border: 1px solid #e5e5e5; }
  img { width: 100%; display: block; cursor: zoom-in; } img:active { position: fixed; inset: 0; width: auto; max-width: 100vw; max-height: 100vh; margin: auto; z-index: 1; cursor: zoom-out; }
  figcaption { font-size: 12px; color: #595959; padding: 6px 8px; }
</style></head><body>
<h1>UA Center vs reference screenshots (viewport 1920×1080, synthetic data)</h1>
${rows.join("\n")}
</body></html>
`;

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
