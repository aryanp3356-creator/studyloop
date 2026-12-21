import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { chromium } from "playwright-core";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";

async function createSamplePdfBuffer() {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const p1 = pdfDoc.addPage([600, 400]);
  p1.drawText(
    "Deadlock Coffman Conditions: Four conditions must hold simultaneously for deadlock: mutual exclusion, hold and wait, no preemption, and circular wait.",
    { x: 40, y: 340, size: 11, font, maxWidth: 520 }
  );

  const p2 = pdfDoc.addPage([600, 400]);
  p2.drawText(
    "Banker Algorithm: Resource allocation can avoid deadlock by checking whether granting a request leaves the system in a safe execution sequence.",
    { x: 40, y: 340, size: 11, font, maxWidth: 520 }
  );

  return Buffer.from(await pdfDoc.save());
}

async function main() {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Load home page cleanly
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector("#btn-runtime-status");
    const runtimeText = await page.textContent("#btn-runtime-status");
    assert(
      runtimeText?.includes("Demo Mode"),
      `Expected Demo Mode badge, got: ${runtimeText}`
    );

    // 2. One-click Load Sample Lecture
    await page.click("#btn-empty-load-sample");
    await page.waitForSelector("#study-question-text");
    const firstTitle = await page.textContent("h1");
    assert(
      firstTitle?.includes("Demand Paging"),
      `Expected overdue Demand Paging card first, got: ${firstTitle}`
    );

    // Verify source citation toggle works
    await page.click('button:has-text("Source Quote")');
    await page.waitForSelector('blockquote:has-text("Source Excerpt")');

    // 3. Confidence Calibration + 1-Turn Socratic Repair Loop
    await page.click("#btn-confidence-5");
    await page.fill(
      "#textarea-student-answer",
      "A page fault is a hardware failure that causes a segfault and crashes the process."
    );
    await page.click("#btn-submit-answer");

    await page.waitForSelector("#socratic-repair-panel");
    const hintText = await page.textContent("#socratic-hint-text");
    assert(
      hintText && hintText.length > 10,
      `Expected non-empty Socratic hint, got: ${hintText}`
    );

    // Submit repaired conceptual answer
    await page.fill(
      "#textarea-repair-answer",
      "A page fault is a normal CPU trap into the kernel when a valid page is unmapped. The OS allocates a physical frame, loads the page from disk, updates the page table present bit, and restarts the instruction; only illegal accesses cause SIGSEGV."
    );
    await page.click("#btn-submit-repair");

    await page.waitForSelector("#final-review-panel");
    await page.waitForSelector("#repair-resolved-banner");

    // 4. Human-in-the-Loop Override + Save to SM-2
    await page.click("#btn-grade-3");
    await page.waitForSelector('span:has-text("Overridden")');
    const previewBeforeSave = await page.textContent("#sm2-preview-bar");
    assert(
      previewBeforeSave?.includes("1 day"),
      `Expected 1 day interval on grade 3 override, got: ${previewBeforeSave}`
    );
    await page.click("#btn-save-sm2-next");

    // 5. Trigger a Blind Spot (Confidence 5 + wrong answer + Reveal & Finish -> 6h urgent)
    await page.waitForSelector("#study-question-text");
    await page.click("#btn-confidence-5");
    await page.fill(
      "#textarea-student-answer",
      "It always requires swap disk only and never uses RAM frames."
    );
    await page.click("#btn-submit-answer");
    await page.waitForSelector("#socratic-repair-panel");
    await page.click("#btn-reveal-finish");

    await page.waitForSelector("#final-review-panel");
    const calText = await page.textContent("#calibration-result-card");
    assert(
      calText?.includes("Blind Spot"),
      `Expected Blind Spot classification, got: ${calText}`
    );
    const blindSpotPreview = await page.textContent("#sm2-preview-bar");
    assert(
      blindSpotPreview?.includes("6h (urgent)"),
      `Expected 6h (urgent) interval for Blind Spot, got: ${blindSpotPreview}`
    );
    await page.click("#btn-save-sm2-next");

    // 6. Test PDF Upload & Concept Extraction in Ingest tab
    await page.click("#nav-tab-ingest");
    const pdfBuf = await createSamplePdfBuffer();
    await page.setInputFiles("#input-pdf-upload", {
      name: "os-deadlocks.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });

    await page.waitForSelector('text="Extracted"');
    const notesVal = await page.inputValue("#textarea-lecture-notes");
    assert(notesVal.includes("[Page 1]") && notesVal.includes("[Page 2]"));

    await page.click("#btn-extract-concepts");
    await page.waitForSelector("#btn-commit-extracted-deck");
    await page.click("#btn-commit-extracted-deck");

    // Returned to study tab with newly added concepts
    await page.waitForSelector("#study-question-text");

    // 7. Verify Mastery Dashboard updates (Due count, Blind Spot count, Override count, Matrix)
    await page.click("#nav-tab-dashboard");
    await page.waitForSelector("#mastery-dashboard");
    await page.waitForSelector("#calibration-matrix-card");

    const overrideKpi = await page.textContent("#kpi-override-count");
    assert(
      overrideKpi?.trim().startsWith("1"),
      `Expected override count >= 1, got: ${overrideKpi}`
    );

    const blindSpotKpi = await page.textContent("#kpi-blind-spot-count");
    assert(
      !blindSpotKpi?.trim().startsWith("0"),
      `Expected blind spot count >= 1, got: ${blindSpotKpi}`
    );

    assert.equal(
      consoleErrors.length,
      0,
      `Console errors detected: ${consoleErrors.join(" | ")}`
    );
    assert.equal(
      pageErrors.length,
      0,
      `Uncaught page errors detected: ${pageErrors.join(" | ")}`
    );
    assert.equal(
      serverErrors.length,
      0,
      `HTTP 5xx errors detected: ${serverErrors.join(" | ")}`
    );

    console.log("E2E_SMOKE_PASSED: All StudyLoop flows verified with zero errors.");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("E2E_SMOKE_FAILED:", err);
  process.exit(1);
});
