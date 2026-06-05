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

    // ======== Documentation ========
    const docs = containerEl.createEl("div", { cls: "paper-connector-docs" });
    docs.style.marginTop = "32px";
    docs.style.padding = "16px";
    docs.style.border = "1px solid var(--background-modifier-border)";
    docs.style.borderRadius = "8px";
    docs.style.backgroundColor = "var(--background-secondary)";

    docs.createEl("h2", { text: "Usage Guide" });

    // Usage
    docs.createEl("h3", { text: "Quick Start" });
    const ol = docs.createEl("ol");
    ol.createEl("li").innerHTML = "Install the <strong>Paper Connector</strong> browser extension for Edge/Chrome (see project README)";
    ol.createEl("li").innerHTML = "Browse any supported academic paper page (arXiv, IEEE, ACM, PubMed, etc.)";
    ol.createEl("li").innerHTML = "Click the Paper Connector icon in the browser toolbar";
    ol.createEl("li").innerHTML = "Review the detected metadata and click <strong>Save to Vault</strong>";
    ol.createEl("li").innerHTML = "The paper is saved to your vault with a note and (if available) the PDF";

    // Supported Sources
    docs.createEl("h3", { text: "Supported Sources" });
    const sourcesTable = docs.createEl("table", { cls: "paper-connector-table" });
    sourcesTable.style.width = "100%";
    sourcesTable.style.borderCollapse = "collapse";
    sourcesTable.style.fontSize = "13px";

    const sources = [
      ["arXiv", "arxiv.org/abs/*, arxiv.org/pdf/*", "Meta tags + API"],
      ["IEEE Xplore", "ieeexplore.ieee.org/document/*", "JSON-LD + Meta tags"],
      ["ACM DL", "dl.acm.org/doi/*", "JSON-LD + Meta tags"],
      ["PubMed", "pubmed.ncbi.nlm.nih.gov/*", "Meta tags"],
      ["Semantic Scholar", "semanticscholar.org/paper/*", "JSON-LD + DOM"],
      ["DBLP", "dblp.org/rec/*", "DOM parsing"],
      ["Google Scholar", "scholar.google.com/*", "Meta tags + DOM"],
      ["Generic (any site)", "Any academic page", "OpenGraph + Citation meta + JSON-LD"],
    ];

    const theadRow = sourcesTable.createEl("tr");
    ["Source", "URL Pattern", "Method"].forEach(h => {
      const th = theadRow.createEl("th");
      th.textContent = h;
      th.style.padding = "4px 8px";
      th.style.borderBottom = "2px solid var(--background-modifier-border)";
      th.style.textAlign = "left";
    });

    sources.forEach(([name, pattern, method]) => {
      const row = sourcesTable.createEl("tr");
      [name, pattern, method].forEach((cell, i) => {
        const td = row.createEl("td");
        td.textContent = cell;
        td.style.padding = "3px 8px";
        td.style.borderBottom = "1px solid var(--background-modifier-border)";
        if (i === 0) td.style.fontWeight = "600";
      });
    });

    // File Organization
    docs.createEl("h3", { text: "File Organization" });
    docs.createEl("p").innerHTML = "Papers are saved under the configured <strong>Papers directory</strong> (default: <code>papers/</code>) with this structure:";
    const pre = docs.createEl("pre");
    pre.style.background = "var(--background-primary)";
    pre.style.padding = "12px";
    pre.style.borderRadius = "6px";
    pre.style.fontFamily = "monospace";
    pre.style.fontSize = "12px";
    pre.textContent = `papers/
├── 2023/
│   └── schmidt-multiagent-reinforcement-learning-dynamic/
│       ├── note.md          # YAML frontmatter + Abstract + Notes template
│       └── paper.pdf        # Downloaded PDF (if available)
├── 2022/
│   └── wang-deep-learning-medical-image/
│       └── note.md
└── references.bib            # Global BibTeX file`;

    docs.createEl("p").innerHTML = "Slug format: <code>LastName-First4TitleWords</code> (configurable).";

    // API Reference
    docs.createEl("h3", { text: "HTTP API" });
    docs.createEl("p").innerHTML = "The plugin runs a local HTTP server for the browser extension to communicate with. Endpoints:";

    const apiTable = docs.createEl("table", { cls: "paper-connector-table" });
    apiTable.style.width = "100%";
    apiTable.style.borderCollapse = "collapse";
    apiTable.style.fontSize = "13px";

    const apiHeader = apiTable.createEl("tr");
    ["Method", "Path", "Description"].forEach(h => {
      const th = apiHeader.createEl("th");
      th.textContent = h;
      th.style.padding = "4px 8px";
      th.style.borderBottom = "2px solid var(--background-modifier-border)";
      th.style.textAlign = "left";
    });

    [
      ["GET", "/api/health", "Health check, returns server status and port"],
      ["GET", "/api/settings", "Returns plugin configuration (read-only)"],
      ["POST", "/api/paper", "Save a paper from metadata JSON"],
      ["POST", "/api/enrich", "Trigger post-save enrichment (arXiv + citations)"],
    ].forEach(([method, path, desc]) => {
      const row = apiTable.createEl("tr");
      [method, path, desc].forEach((cell, i) => {
        const td = row.createEl("td");
        td.textContent = cell;
        td.style.padding = "3px 8px";
        td.style.borderBottom = "1px solid var(--background-modifier-border)";
        if (i === 0) { td.style.fontFamily = "monospace"; td.style.fontWeight = "600"; }
        if (i === 1) td.style.fontFamily = "monospace";
      });
    });

    docs.createEl("p").innerHTML = "Example: <code>curl -X POST http://127.0.0.1:58730/api/paper -H 'Content-Type: application/json' -d '{...}'</code>";

    // Enrichment
    docs.createEl("h3", { text: "Post-Save Enrichment" });
    const enrichUl = docs.createEl("ul");
    enrichUl.createEl("li").innerHTML = "<strong>arXiv matching</strong>: Searches arXiv API by title to find arXiv ID and PDF link if not provided by the source page";
    enrichUl.createEl("li").innerHTML = "<strong>Citation count</strong>: Queries Semantic Scholar API for citation counts (updates <code>citation_count</code> in frontmatter)";
    enrichUl.createEl("li").innerHTML = "Enrichment runs asynchronously after the initial save — your note appears immediately";

    // Notes about limitations
    docs.createEl("h3", { text: "Notes" });
    const notesUl = docs.createEl("ul");
    notesUl.createEl("li").textContent = "PDF download requires open access. Paywalled papers (e.g., many IEEE/ACM papers) will save metadata only";
    notesUl.createEl("li").textContent = "The browser extension and Obsidian must be running on the same machine (localhost communication)";
    notesUl.createEl("li").textContent = "If the port is blocked, change it in settings above and in the browser extension options";
    notesUl.createEl("li").textContent = "Duplicate detection prevents saving the same paper twice (checks DOI, source ID, URL, and title similarity)";
  }
}
