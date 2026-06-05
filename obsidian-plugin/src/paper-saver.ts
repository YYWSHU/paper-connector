import * as https from "https";
import * as http from "http";
import { PaperMetadata, SaveResult } from "./types";
import { BibtexGenerator } from "./bibtex";
import { DuplicateChecker } from "./duplicate-checker";
import type PaperConnectorPlugin from "./main";

export class PaperSaver {
  private plugin: PaperConnectorPlugin;

  constructor(plugin: PaperConnectorPlugin) {
    this.plugin = plugin;
  }

  async save(meta: PaperMetadata): Promise<SaveResult> {
    const adapter = this.plugin.app.vault.adapter;

    // 1. Generate slug
    const slug = this.makeSlug(meta);

    // 2. Construct paths
    const year = String(meta.year || new Date().getFullYear());
    const folder = `${this.plugin.settings.papersDir}/${year}/${slug}`;
    const notePath = `${folder}/note.md`;

    // 3. Ensure papersDir exists
    if (!(await adapter.exists(this.plugin.settings.papersDir))) {
      await adapter.mkdir(this.plugin.settings.papersDir);
    }

    // 4. Check duplicates
    const dupChecker = new DuplicateChecker(this.plugin);
    const existing = await dupChecker.check(meta, folder);
    if (existing) {
      return {
        success: true,
        slug: existing.slug,
        path: existing.path,
        pdf_path: existing.pdfPath,
        existing: true,
      };
    }

    // Check by slug too
    if (await dupChecker.checkBySlug(meta.year, slug)) {
      return {
        success: true,
        slug,
        path: notePath,
        pdf_path: `${folder}/paper.pdf`,
        existing: true,
      };
    }

    // 5. Ensure directory exists
    if (!(await adapter.exists(folder))) {
      await adapter.mkdir(folder);
    }

    // 6. Write note.md
    const noteContent = this.buildNoteContent(meta);
    await adapter.write(notePath, noteContent);

    // 7. Download PDF
    let pdfPath: string | undefined;
    if (meta.pdf_url && this.plugin.settings.autoDownloadPdf) {
      try {
        pdfPath = await this.downloadPdf(meta.pdf_url, folder);
      } catch (err) {
        console.warn("Paper Connector: PDF download failed:", err);
      }
    }

    // 8. Append to BibTeX
    if (this.plugin.settings.autoGenerateBib) {
      try {
        await this.appendToBibtex(meta, slug);
      } catch (err) {
        console.warn("Paper Connector: BibTeX append failed:", err);
      }
    }

    return { success: true, slug, path: notePath, pdf_path: pdfPath, existing: false };
  }

  makeSlug(meta: PaperMetadata): string {
    if (this.plugin.settings.slugStyle === "firstauthor-year-title") {
      return this.makeSlugAlt(meta);
    }

    const firstAuthor = meta.authors[0] || "unknown";
    // Handle "LastName, FirstName" and "FirstName LastName" formats
    let lastName: string;
    if (firstAuthor.includes(",")) {
      lastName = firstAuthor.split(",")[0].trim();
    } else {
      lastName = firstAuthor.split(/\s+/).pop() || "unknown";
    }
    const lastNameClean = lastName.toLowerCase().replace(/[^a-z]/g, "") || "unknown";

    const stopWords = new Set([
      "the", "and", "for", "with", "from", "that", "this", "are", "was",
      "has", "had", "not", "its", "but", "all", "can", "may", "been",
      "which", "their", "were", "have", "also", "into", "more", "some",
      "than", "when", "will", "each", "what", "about", "over",
    ]);

    const titleWords = meta.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w))
      .slice(0, 4)
      .join("-");

    const slug = `${lastNameClean}-${titleWords}`;
    return slug.substring(0, 80).replace(/-+$/, "") || `${lastNameClean}-paper`;
  }

  private makeSlugAlt(meta: PaperMetadata): string {
    const firstAuthor = meta.authors[0] || "unknown";
    const firstClean = firstAuthor.split(/[\s,]+/)[0].toLowerCase().replace(/[^a-z]/g, "") || "unknown";
    const year = meta.year || 0;
    const firstWords = meta.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 3)
      .join("-");
    return `${firstClean}-${year}-${firstWords}`.substring(0, 80).replace(/-+$/, "");
  }

  buildNoteContent(meta: PaperMetadata): string {
    const lines: string[] = [];

    // YAML frontmatter
    lines.push("---");
    lines.push(`title: "${this.escapeYaml(meta.title)}"`);
    lines.push("authors:");
    for (const a of meta.authors) {
      lines.push(`  - "${this.escapeYaml(a)}"`);
    }
    lines.push(`year: ${meta.year}`);
    if (meta.date) lines.push(`date: "${meta.date}"`);
    lines.push(`source: ${meta.source}`);
    lines.push(`source_id: "${meta.source_id}"`);
    if (meta.doi) lines.push(`doi: "${meta.doi}"`);
    lines.push(`url: "${meta.url}"`);
    if (meta.pdf_url) lines.push(`pdf_url: "${meta.pdf_url}"`);
    if (meta.tags && meta.tags.length > 0) {
      lines.push("tags:");
      for (const t of meta.tags) {
        lines.push(`  - ${t}`);
      }
    } else {
      lines.push("tags: []");
    }
    lines.push("citation_count: 0");
    lines.push("---");
    lines.push("");

    // Title
    lines.push(`# ${meta.title}`);
    lines.push("");

    // Meta section
    const authorList = meta.authors.join(", ");
    lines.push(`**Authors**: ${authorList}`);
    lines.push("");
    lines.push(`**Year**: ${meta.year}${meta.date ? ` | **Date**: ${meta.date}` : ""}`);
    if (meta.doi) {
      lines.push("");
      lines.push(`**DOI**: [${meta.doi}](https://doi.org/${meta.doi})`);
    }
    lines.push("");
    lines.push(`**Source**: ${meta.source} | **ID**: \`${meta.source_id}\``);
    lines.push("");
    lines.push(`**URL**: [${meta.url}](${meta.url})`);
    if (meta.pdf_url) {
      lines.push("");
      lines.push(`**PDF**: [Open](${meta.pdf_url})`);
    }
    lines.push("");

    // Abstract
    if (meta.abstract) {
      lines.push("## Abstract");
      lines.push("");
      lines.push(meta.abstract);
      lines.push("");
    }

    // Notes template
    lines.push("## Notes");
    lines.push("");
    lines.push("### Key Points");
    lines.push("");
    lines.push("### Methods");
    lines.push("");
    lines.push("### Results");
    lines.push("");
    lines.push("### Relevance");
    lines.push("");

    return lines.join("\n");
  }

  private escapeYaml(s: string): string {
    return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  private async downloadPdf(url: string, folder: string): Promise<string> {
    const pdfPath = `${folder}/paper.pdf`;
    const adapter = this.plugin.app.vault.adapter;

    const response = await this.fetchUrl(url);
    const buf = Buffer.concat(response.chunks);
    const arrayBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;

    await adapter.writeBinary(pdfPath, arrayBuf);
    return pdfPath;
  }

  private fetchUrl(
    url: string,
    redirectCount = 0
  ): Promise<{ chunks: Buffer[]; statusCode: number }> {
    return new Promise((resolve, reject) => {
      if (redirectCount > 10) {
        reject(new Error(`Too many redirects for ${url}`));
        return;
      }

      const client = url.startsWith("https") ? https : http;
      const req = client.get(
        url,
        { timeout: 60000 },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
          ) {
            // Resolve relative redirect URLs
            const redirectUrl = new URL(res.headers.location, url).href;
            this.fetchUrl(redirectUrl, redirectCount + 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          if (!res.statusCode || res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }

          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => resolve({ chunks, statusCode: res.statusCode || 200 }));
          res.on("error", reject);
        }
      );
      req.on("timeout", () => {
        req.destroy();
        reject(new Error(`Timeout fetching ${url}`));
      });
      req.on("error", reject);
    });
  }

  private async appendToBibtex(meta: PaperMetadata, slug: string): Promise<void> {
    const adapter = this.plugin.app.vault.adapter;
    const bibPath = this.plugin.settings.bibPath;
    const bibtex = new BibtexGenerator();

    let existing = "";
    if (await adapter.exists(bibPath)) {
      existing = await adapter.read(bibPath);
    }

    const citeKey = bibtex.citeKey(meta, slug);
    if (existing.includes(`{${citeKey},`)) {
      return;
    }

    const entry = bibtex.generate(meta, slug);
    const newContent = existing.trimEnd() + "\n\n" + entry + "\n";
    await adapter.write(bibPath, newContent);
  }
}
