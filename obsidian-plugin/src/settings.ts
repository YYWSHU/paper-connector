import { App, PluginSettingTab, Setting } from "obsidian";
import type PaperConnectorPlugin from "./main";

export const DEFAULT_SETTINGS = {
  port: 58730,
  papersDir: "papers",
  bibPath: "references.bib",
  autoDownloadPdf: true,
  autoGenerateBib: true,
  enrichCitations: true,
  enrichArxiv: true,
  slugStyle: "lastname-firstwords" as const,
};

export class PaperConnectorSettingTab extends PluginSettingTab {
  plugin: PaperConnectorPlugin;

  constructor(app: App, plugin: PaperConnectorPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Paper Connector Settings" });

    new Setting(containerEl)
      .setName("Server port")
      .setDesc("Port for the local HTTP server. Must match the port in the browser extension options.")
      .addText((text) =>
        text
          .setPlaceholder("58730")
          .setValue(String(this.plugin.settings.port))
          .onChange(async (value) => {
            const port = parseInt(value, 10);
            if (isNaN(port) || port < 1024 || port > 65535) return;
            this.plugin.settings.port = port;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Papers directory")
      .setDesc("Vault-relative path where paper folders will be created.")
      .addText((text) =>
        text
          .setPlaceholder("papers")
          .setValue(this.plugin.settings.papersDir)
          .onChange(async (value) => {
            this.plugin.settings.papersDir = value.trim() || "papers";
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("BibTeX file")
      .setDesc("Vault-relative path to the global BibTeX file.")
      .addText((text) =>
        text
          .setPlaceholder("references.bib")
          .setValue(this.plugin.settings.bibPath)
          .onChange(async (value) => {
            this.plugin.settings.bibPath = value.trim() || "references.bib";
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Auto-download PDF")
      .setDesc("Automatically download PDF from arXiv or open-access links when saving a paper.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoDownloadPdf)
          .onChange(async (value) => {
            this.plugin.settings.autoDownloadPdf = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Auto-generate BibTeX")
      .setDesc("Automatically append a BibTeX entry to the global .bib file on each save.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoGenerateBib)
          .onChange(async (value) => {
            this.plugin.settings.autoGenerateBib = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Enrich with Semantic Scholar")
      .setDesc("Fetch citation counts from Semantic Scholar after saving.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.enrichCitations)
          .onChange(async (value) => {
            this.plugin.settings.enrichCitations = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Enrich with arXiv")
      .setDesc("Match against arXiv API to find arXiv ID and PDF link if not present.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.enrichArxiv)
          .onChange(async (value) => {
            this.plugin.settings.enrichArxiv = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Slug style")
      .setDesc("How to format paper directory names.")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("lastname-firstwords", "LastName-FirstWords (e.g., schmidt-multi-agent-reinforcement)")
          .addOption("firstauthor-year-title", "FirstAuthor-Year-Title (e.g., john-2023-multi-agent-rl)")
          .setValue(this.plugin.settings.slugStyle)
          .onChange(async (value) => {
            this.plugin.settings.slugStyle = value as "lastname-firstwords" | "firstauthor-year-title";
            await this.plugin.saveSettings();
          })
      );
  }
}
