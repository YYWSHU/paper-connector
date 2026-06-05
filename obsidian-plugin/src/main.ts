import { Notice, Plugin } from "obsidian";
import { PluginSettings, PaperMetadata, SaveResult, EnrichedData } from "./types";
import { DEFAULT_SETTINGS, PaperConnectorSettingTab } from "./settings";
import { PaperServer } from "./server";
import { PaperSaver } from "./paper-saver";
import { ApiEnricher } from "./api-enricher";

export default class PaperConnectorPlugin extends Plugin {
  settings!: PluginSettings;
  server!: PaperServer;
  private saver!: PaperSaver;
  private enricher!: ApiEnricher;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.saver = new PaperSaver(this);
    this.enricher = new ApiEnricher();
    this.server = new PaperServer(this);

    // Start HTTP server
    try {
      await this.server.start();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      console.warn("Paper Connector: Failed to start server:", msg);
      new Notice(`Paper Connector: Server failed to start on port ${this.settings.port}. Check settings.`, 0);
    }

    // Ribbon icon
    this.addRibbonIcon("book-open-check", "Paper Connector", async () => {
      if (this.server.isRunning()) {
        new Notice(`Paper Connector server running on port ${this.settings.port}`);
      } else {
        try {
          await this.server.start();
          new Notice(`Paper Connector server started on port ${this.settings.port}`);
        } catch (err) {
          new Notice("Paper Connector: Failed to start server. Check port in settings.", 0);
        }
      }
    });

    // Commands
    this.addCommand({
      id: "toggle-paper-connector-server",
      name: "Toggle server on/off",
      callback: async () => {
        if (this.server.isRunning()) {
          await this.server.stop();
          new Notice("Paper Connector server stopped");
        } else {
          try {
            await this.server.start();
            new Notice(`Paper Connector server started on port ${this.settings.port}`);
          } catch (err) {
            new Notice("Paper Connector: Failed to start server.", 0);
          }
        }
      },
    });

    this.addCommand({
      id: "rebuild-bibtex",
      name: "Rebuild BibTeX from all papers",
      callback: async () => {
        new Notice("Paper Connector: BibTeX rebuild not yet implemented");
      },
    });

    // Settings tab
    this.addSettingTab(new PaperConnectorSettingTab(this.app, this));
  }

  async onunload(): Promise<void> {
    await this.server?.stop();
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /**
   * Core: Save a paper from metadata. Called by the HTTP server.
   */
  async savePaper(meta: PaperMetadata): Promise<SaveResult> {
    const result = await this.saver.save(meta);

    if (result.success && !result.existing) {
      new Notice(`Paper saved: ${meta.title.substring(0, 60)}...`);

      // Trigger async enrichment
      if (this.settings.enrichCitations || this.settings.enrichArxiv) {
        const arxivId = meta.source === "arxiv" ? meta.source_id : undefined;
        this.enrichPaper(result.slug, arxivId).catch((err) =>
          console.warn("Paper Connector: Enrichment failed:", err)
        );
      }
    } else if (result.existing) {
      new Notice(`Paper already in vault: ${meta.title.substring(0, 60)}...`);
    }

    return result;
  }

  /**
   * Async enrichment: fetch arXiv ID and citation count.
   */
  async enrichPaper(slug: string, arxivId?: string): Promise<EnrichedData> {
    // Read existing note to get title
    const adapter = this.app.vault.adapter;
    const papersDir = this.settings.papersDir;

    // Find the note file by searching for the slug
    const listResult = await adapter.list(papersDir);
    let notePath: string | null = null;

    for (const folder of listResult.folders) {
      if (folder.endsWith(`/${slug}`)) {
        notePath = `${folder}/note.md`;
        break;
      }
      // Check nested year folders
      try {
        const subList = await adapter.list(folder);
        for (const sub of subList.folders) {
          if (sub.endsWith(`/${slug}`)) {
            notePath = `${sub}/note.md`;
            break;
          }
        }
      } catch {
        // Skip
      }
      if (notePath) break;
    }

    if (!notePath || !(await adapter.exists(notePath))) {
      return {};
    }

    const content = await adapter.read(notePath);
    const titleMatch = content.match(/^title: "(.+)"$/m);
    if (!titleMatch) return {};
    const title = titleMatch[1];

    const enriched = await this.enricher.enrichByTitle(title, arxivId);

    // Update the note with enriched data
    if (enriched.arxiv_id || enriched.citation_count !== undefined) {
      let updated = content;

      if (enriched.citation_count !== undefined && enriched.citation_count > 0) {
        updated = updated.replace(
          /citation_count: \d+/,
          `citation_count: ${enriched.citation_count}`
        );
      }

      if (enriched.pdf_url && !content.includes("pdf_url:")) {
        const urlLine = `url: "${titleMatch[0]}"`;
        // Actually let's just add the pdf_url near other metadata
        updated = updated.replace(
          /^citation_count: \d+$/m,
          `citation_count: ${enriched.citation_count || 0}\npdf_url: "${enriched.pdf_url}"`
        );
      }

      await adapter.write(notePath, updated);
    }

    return enriched;
  }
}
