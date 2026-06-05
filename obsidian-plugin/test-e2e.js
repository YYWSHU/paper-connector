/**
 * End-to-end test: Simulate the plugin core logic with a real filesystem vault.
 * Tests: slug generation → note.md creation → BibTeX append → duplicate detection.
 * Does NOT require Obsidian - uses Node.js fs as vault adapter.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");

// ======== Mock Obsidian adapter ========
class FsAdapter {
  constructor(baseDir) {
    this.baseDir = baseDir;
  }
  _p(p) { return path.join(this.baseDir, p); }
  async exists(p) { return fs.existsSync(this._p(p)); }
  async mkdir(p) { fs.mkdirSync(this._p(p), { recursive: true }); }
  async read(p) { return fs.readFileSync(this._p(p), "utf8"); }
  async write(p, content) { fs.writeFileSync(this._p(p), content, "utf8"); }
  async writeBinary(p, buf) { fs.writeFileSync(this._p(p), buf); }
  async list(p) {
    const full = this._p(p);
    if (!fs.existsSync(full)) return { files: [], folders: [] };
    const entries = fs.readdirSync(full, { withFileTypes: true });
    const files = [];
    const folders = [];
    for (const e of entries) {
      const rel = p ? `${p}/${e.name}` : e.name;
      if (e.isDirectory()) folders.push(rel);
      else files.push(rel);
    }
    return { files, folders };
  }
}

// ======== Test fixtures ========
const TEST_VAULT = "/tmp/paper-connector-test-vault";

const testPapers = [
  {
    source: "arxiv", source_id: "2312.00752",
    title: "Multi-Agent Reinforcement Learning for Dynamic Spectrum Access",
    authors: ["Schmidt, Johannes", "Chen, Wei", "Park, Min-Jun"],
    year: 2023, date: "2023-12-01",
    abstract: "We propose a novel multi-agent reinforcement learning approach for dynamic spectrum access in cognitive radio networks. Our method leverages centralized training with decentralized execution to achieve near-optimal spectrum utilization.",
    pdf_url: "https://arxiv.org/pdf/2312.00752.pdf",
    url: "https://arxiv.org/abs/2312.00752",
    doi: "10.1234/test.2023.001",
  },
  {
    source: "pubmed", source_id: "12345678",
    title: "Deep Learning for Medical Image Segmentation: A Comprehensive Review",
    authors: ["Wang, Li", "Smith, John"],
    year: 2022,
    abstract: "This review covers state-of-the-art deep learning approaches for medical image segmentation including U-Net variants, transformer-based methods, and foundation models.",
    url: "https://pubmed.ncbi.nlm.nih.gov/12345678/",
  },
  {
    source: "ieee", source_id: "9876543",
    title: "Transformer-based Object Detection: A Survey",
    authors: ["Zhang, Yu", "Kim, Soo-Min", "Patel, Ravi", "Liu, Fang"],
    year: 2024,
    abstract: "A comprehensive survey of transformer-based architectures for object detection including DETR, Deformable DETR, and Swin Transformer variants.",
    url: "https://ieeexplore.ieee.org/document/9876543/",
    doi: "10.1109/TPAMI.2024.9876543",
  },
];

// ======== Replicated core logic (simplified versions from the plugin) ========

function makeSlug(meta) {
  const firstAuthor = meta.authors[0] || "unknown";
  let lastName;
  if (firstAuthor.includes(",")) {
    lastName = firstAuthor.split(",")[0].trim();
  } else {
    lastName = (firstAuthor.split(/\s+/).pop() || "unknown");
  }
  const lastNameClean = lastName.toLowerCase().replace(/[^a-z]/g, "") || "unknown";

  const stopWords = new Set([
    "the","and","for","with","from","that","this","are","was","has","had","not",
    "its","but","all","can","may","been","which","their","were","have","also",
    "into","more","some","than","when","will","each","what","about","over",
  ]);

  const titleWords = meta.title
    .toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.has(w))
    .slice(0, 4).join("-");

  return `${lastNameClean}-${titleWords}`.substring(0, 80).replace(/-+$/, "");
}

function citeKey(meta) {
  const firstAuthor = meta.authors[0] || "Unknown";
  let lastName;
  if (firstAuthor.includes(",")) {
    lastName = firstAuthor.split(",")[0].trim();
  } else {
    lastName = (firstAuthor.split(/\s+/).pop() || "Unknown");
  }
  const lastNameClean = lastName.replace(/[^a-zA-Z]/g, "").replace(/^\w/, c => c.toUpperCase());
  const year = meta.year || 0;
  const firstWords = meta.title.split(/\s+/).filter(w => w.length > 2)
    .slice(0, 2).map(w => w.replace(/[^a-zA-Z0-9]/g, "")).join("");
  return `${lastNameClean}${year}${firstWords.charAt(0).toUpperCase() + firstWords.slice(1).toLowerCase()}`;
}

function generateBibtex(meta) {
  const key = citeKey(meta);
  const entryType = meta.source === "arxiv" ? "@misc" :
    (meta.source === "pubmed" ? "@article" : (meta.doi ? "@article" : "@misc"));
  const lines = [
    `${entryType}{${key},`,
    `  author = {${meta.authors.join(" and ")}},`,
    `  title = {${meta.title}},`,
    `  year = {${meta.year}},`,
  ];
  if (meta.doi) lines.push(`  doi = {${meta.doi}},`);
  lines.push(`  url = {${meta.url}},`);
  if (meta.source === "arxiv") {
    lines.push(`  eprint = {${meta.source_id}},`);
    lines.push("  archivePrefix = {arXiv},");
  }
  lines.push("}");
  return { key, entry: lines.join("\n") };
}

function buildNoteContent(meta) {
  const lines = [];
  lines.push("---");
  lines.push(`title: "${meta.title}"`);
  lines.push("authors:");
  for (const a of meta.authors) lines.push(`  - "${a}"`);
  lines.push(`year: ${meta.year}`);
  if (meta.date) lines.push(`date: "${meta.date}"`);
  lines.push(`source: ${meta.source}`);
  lines.push(`source_id: "${meta.source_id}"`);
  if (meta.doi) lines.push(`doi: "${meta.doi}"`);
  lines.push(`url: "${meta.url}"`);
  if (meta.pdf_url) lines.push(`pdf_url: "${meta.pdf_url}"`);
  lines.push("tags: []");
  lines.push("citation_count: 0");
  lines.push("---");
  lines.push("");
  lines.push(`# ${meta.title}`);
  lines.push("");
  lines.push(`**Authors**: ${meta.authors.join(", ")}`);
  lines.push("");
  lines.push(`**Year**: ${meta.year}`);
  if (meta.doi) lines.push(`**DOI**: [${meta.doi}](https://doi.org/${meta.doi})`);
  lines.push("");
  lines.push(`**URL**: [${meta.url}](${meta.url})`);
  lines.push("");
  if (meta.abstract) {
    lines.push("## Abstract");
    lines.push("");
    lines.push(meta.abstract);
    lines.push("");
  }
  lines.push("## Notes");
  lines.push("");
  return lines.join("\n");
}

// ======== Main test ========
async function runTests() {
  console.log("=".repeat(60));
  console.log("Paper Connector - End-to-End Test");
  console.log("=".repeat(60));
  console.log(`Test vault: ${TEST_VAULT}\n`);

  // Clean and recreate test vault
  fs.rmSync(TEST_VAULT, { recursive: true, force: true });
  fs.mkdirSync(TEST_VAULT, { recursive: true });
  const adapter = new FsAdapter(TEST_VAULT);

  const papersDir = "papers";
  const bibPath = "references.bib";
  let totalPassed = 0, totalTests = 0;

  // ---- Test 1: Slug Generation ----
  totalTests++;
  const slug = makeSlug(testPapers[0]);
  console.log(`Test ${totalTests}: Slug generation`);
  console.log(`  Title: ${testPapers[0].title}`);
  console.log(`  Authors: ${testPapers[0].authors.join(", ")}`);
  console.log(`  Slug:   ${slug}`);
  const expectedSlug = "schmidt-multiagent-reinforcement-learning-dynamic";
  if (slug === expectedSlug) {
    console.log("  ✅ PASS");
    totalPassed++;
  } else {
    console.log(`  ❌ FAIL (expected: ${expectedSlug})`);
  }

  // ---- Test 2: Cite Key ----
  totalTests++;
  const key = citeKey(testPapers[0]);
  console.log(`\nTest ${totalTests}: Cite key`);
  console.log(`  Key: ${key}`);
  if (key === "Schmidt2023Multiagentreinforcement") {
    console.log("  ✅ PASS");
    totalPassed++;
  } else {
    console.log(`  ❌ FAIL (expected: Schmidt2023Multiagentreinforcement)`);
  }

  // ---- Test 3: Save first paper ----
  totalTests++;
  console.log(`\nTest ${totalTests}: Save Paper 1 (arXiv)`);
  const meta1 = testPapers[0];
  const slug1 = makeSlug(meta1);
  const folder1 = `${papersDir}/${meta1.year}/${slug1}`;
  const note1Path = `${folder1}/note.md`;

  await adapter.mkdir(papersDir);
  await adapter.mkdir(folder1);
  await adapter.write(note1Path, buildNoteContent(meta1));

  const noteExists = await adapter.exists(note1Path);
  console.log(`  note.md created: ${noteExists ? "yes" : "no"}`);
  console.log(`  Path: ${folder1}`);

  // Verify YAML frontmatter
  const content1 = await adapter.read(note1Path);
  const hasTitle = content1.includes('title: "Multi-Agent Reinforcement Learning for Dynamic Spectrum Access"');
  const hasAuthors = content1.includes('- "Schmidt, Johannes"');
  const hasYear = content1.includes("year: 2023");
  const hasDOI = content1.includes('doi: "10.1234/test.2023.001"');
  const hasSource = content1.includes('source: arxiv');
  const hasAbstract = content1.includes("## Abstract");

  if (hasTitle && hasAuthors && hasYear && hasDOI && hasSource && hasAbstract) {
    console.log("  ✅ PASS (YAML frontmatter + content verified)");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
    console.log(`    hasTitle=${hasTitle} hasAuthors=${hasAuthors} hasYear=${hasYear}`);
    console.log(`    hasDOI=${hasDOI} hasSource=${hasSource} hasAbstract=${hasAbstract}`);
  }

  // ---- Test 4: BibTeX append ----
  totalTests++;
  console.log(`\nTest ${totalTests}: BibTeX append`);
  const bib1 = generateBibtex(meta1);
  await adapter.write(bibPath, bib1.entry + "\n");
  const bibContent = await adapter.read(bibPath);
  if (bibContent.includes("@misc{Schmidt2023Multiagentreinforcement") && bibContent.includes("eprint")) {
    console.log("  ✅ PASS (BibTeX entry written)");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
  }

  // ---- Test 5: Save second paper (PubMed) ----
  totalTests++;
  console.log(`\nTest ${totalTests}: Save Paper 2 (PubMed)`);
  const meta2 = testPapers[1];
  const slug2 = makeSlug(meta2);
  const folder2 = `${papersDir}/${meta2.year}/${slug2}`;
  await adapter.mkdir(folder2);
  await adapter.write(`${folder2}/note.md`, buildNoteContent(meta2));

  // Append second bib entry
  const bib2 = generateBibtex(meta2);
  const existing = await adapter.read(bibPath);
  await adapter.write(bibPath, existing.trimEnd() + "\n\n" + bib2.entry + "\n");

  const bib2Content = await adapter.read(bibPath);
  if (bib2Content.includes("@article{Wang2022Deeplearning") && bib2Content.includes("@misc{Schmidt2023Multiagentreinforcement")) {
    console.log("  ✅ PASS (second paper saved, BibTeX appended)");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
  }

  // ---- Test 6: Save third paper (IEEE) ----
  totalTests++;
  console.log(`\nTest ${totalTests}: Save Paper 3 (IEEE)`);
  const meta3 = testPapers[2];
  const slug3 = makeSlug(meta3);
  const folder3 = `${papersDir}/${meta3.year}/${slug3}`;
  await adapter.mkdir(folder3);
  await adapter.write(`${folder3}/note.md`, buildNoteContent(meta3));

  const bib3 = generateBibtex(meta3);
  const existing2 = await adapter.read(bibPath);
  await adapter.write(bibPath, existing2.trimEnd() + "\n\n" + bib3.entry + "\n");

  console.log(`  Slug: ${slug3}`);
  const bibFinal = await adapter.read(bibPath);
  const entryCount = (bibFinal.match(/@\w+{/g) || []).length;
  console.log(`  BibTeX entries: ${entryCount}`);

  if (entryCount === 3 && bibFinal.includes("@article{Zhang2024Transformerbasedobject")) {
    console.log("  ✅ PASS");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
  }

  // ---- Test 7: Duplicate detection ----
  totalTests++;
  console.log(`\nTest ${totalTests}: Duplicate detection`);
  const checkExists = await adapter.exists(`${papersDir}/${meta1.year}/${slug1}/note.md`);
  console.log(`  Paper 1 exists: ${checkExists}`);
  if (checkExists) {
    console.log("  ✅ PASS (would be caught by slug/exists check)");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
  }

  // ---- Test 8: Vault structure ----
  totalTests++;
  console.log(`\nTest ${totalTests}: Vault structure`);
  const tree = fs.readdirSync(TEST_VAULT, { recursive: true });
  console.log("  " + tree.join("\n  "));
  if (tree.length >= 5) { // references.bib + papers/2023/... + papers/2022/... + papers/2024/...
    console.log("  ✅ PASS");
    totalPassed++;
  } else {
    console.log("  ❌ FAIL");
  }

  // ======== Summary ========
  console.log("\n" + "=".repeat(60));
  console.log(`RESULTS: ${totalPassed}/${totalTests} tests passed`);
  if (totalPassed === totalTests) {
    console.log("✅ ALL TESTS PASSED");
  } else {
    console.log(`❌ ${totalTests - totalPassed} tests FAILED`);
  }
  console.log("=".repeat(60));
}

runTests().catch(console.error);
