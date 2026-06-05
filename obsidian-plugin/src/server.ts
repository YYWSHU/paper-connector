import * as http from "http";
import { PaperMetadata, SaveResult } from "./types";
import type PaperConnectorPlugin from "./main";

export class PaperServer {
  private server: http.Server | null = null;
  private plugin: PaperConnectorPlugin;

  constructor(plugin: PaperConnectorPlugin) {
    this.plugin = plugin;
  }

  async start(): Promise<void> {
    const port = this.plugin.settings.port;

    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");

        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
        const path = url.pathname;

        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk.toString()));
        req.on("end", async () => {
          try {
            await this.route(req.method || "GET", path, body, res);
          } catch (err) {
            const message = err instanceof Error ? err.message : "Unknown error";
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: message }));
          }
        });
      });

      this.server.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE") {
          console.warn(`Paper Connector: Port ${port} is already in use.`);
        }
        reject(err);
      });

      this.server.listen(port, "127.0.0.1", () => {
        console.log(`Paper Connector: Server listening on http://127.0.0.1:${port}`);
        resolve();
      });
    });
  }

  private async route(
    method: string,
    path: string,
    body: string,
    res: http.ServerResponse
  ): Promise<void> {
    if (method === "GET" && path === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          version: "1.0.0",
          port: this.plugin.settings.port,
        })
      );
      return;
    }

    if (method === "GET" && path === "/api/settings") {
      const s = this.plugin.settings;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          port: s.port,
          papers_dir: s.papersDir,
          bib_path: s.bibPath,
          auto_download_pdf: s.autoDownloadPdf,
          auto_generate_bib: s.autoGenerateBib,
        })
      );
      return;
    }

    if (method === "POST" && path === "/api/paper") {
      const metadata: PaperMetadata = JSON.parse(body);
      const result: SaveResult = await this.plugin.savePaper(metadata);
      res.writeHead(result.success ? 200 : 400, {
        "Content-Type": "application/json",
      });
      res.end(JSON.stringify(result));
      return;
    }

    if (method === "POST" && path === "/api/enrich") {
      const { slug, arxiv_id } = JSON.parse(body);
      const result = await this.plugin.enrichPaper(slug, arxiv_id);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          this.server = null;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  isRunning(): boolean {
    return this.server !== null && this.server.listening;
  }
}
