import type PaperConnectorPlugin from "./main";
import { PaperMetadata } from "./types";

export class DuplicateChecker {
  private plugin: PaperConnectorPlugin;

  constructor(plugin: PaperConnectorPlugin) {
    this.plugin = plugin;
  }

  async check(
    meta: PaperMetadata,
    folder: string
  ): Promise<{ slug: string; path: string; pdfPath?: string } | null> {
    const adapter = this.plugin.app.vault.adapter;
    const papersDir = this.plugin.settings.papersDir;

    if (!(await adapter.exists(papersDir))) return null;

    // Collect all note.md files under papersDir recursively
    const noteFiles = await this.collectNoteFiles(papersDir);

    for (const notePath of noteFiles) {
      try {
        const content = await adapter.read(notePath);
        if (this.matchByDOI(content, meta.doi)) {
          const dir = notePath.replace(/\/note\.md$/, "");
          return { slug: this.slugFromPath(dir), path: notePath, pdfPath: this.pdfInDir(dir) };
        }
        if (this.matchBySourceId(content, meta.source, meta.source_id)) {
          const dir = notePath.replace(/\/note\.md$/, "");
          return { slug: this.slugFromPath(dir), path: notePath, pdfPath: this.pdfInDir(dir) };
        }
        if (this.matchByUrl(content, meta.url)) {
          const dir = notePath.replace(/\/note\.md$/, "");
          return { slug: this.slugFromPath(dir), path: notePath, pdfPath: this.pdfInDir(dir) };
        }
      } catch {
        // Skip unreadable files
      }
    }

    return null;
  }

  // Fuzzy title matching — checks if a slug exists in the expected year folder
  async checkBySlug(year: number, slug: string): Promise<boolean> {
    const adapter = this.plugin.app.vault.adapter;
    const expectedPath = `${this.plugin.settings.papersDir}/${year}/${slug}/note.md`;
    return await adapter.exists(expectedPath);
  }

  private matchByDOI(content: string, doi?: string): boolean {
    if (!doi) return false;
    const normalized = doi.toLowerCase().trim();
    return content.includes(`doi: "${normalized}"`) ||
           content.includes(`doi: '${normalized}'`) ||
           content.includes(normalized);
  }

  private matchBySourceId(content: string, source: string, sourceId: string): boolean {
    const pattern = `source_id: "${sourceId}"`;
    return content.includes(pattern);
  }

  private matchByUrl(content: string, url: string): boolean {
    return content.includes(`url: "${url}"`) || content.includes(`url: ${url}`);
  }

  private async collectNoteFiles(dir: string): Promise<string[]> {
    const adapter = this.plugin.app.vault.adapter;
    const results: string[] = [];

    try {
      const entries = await adapter.list(dir);
      for (const f of entries.files) {
        if (f.endsWith("note.md")) {
          results.push(f);
        }
      }
      for (const d of entries.folders) {
        const sub = await this.collectNoteFiles(d);
        results.push(...sub);
      }
    } catch {
      // Directory doesn't exist yet or can't be listed
    }

    return results;
  }

  private slugFromPath(dir: string): string {
    return dir.split("/").pop() || "";
  }

  private pdfInDir(dir: string): string | undefined {
    return `${dir}/paper.pdf`;
  }
}
