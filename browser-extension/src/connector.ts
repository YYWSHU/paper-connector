export interface PaperMetadata {
  source: string;
  source_id: string;
  title: string;
  authors: string[];
  year: number;
  month?: number;
  date?: string;
  abstract?: string;
  pdf_url?: string;
  url: string;
  doi?: string;
  tags?: string[];
}

export interface SaveResult {
  success: boolean;
  slug: string;
  path: string;
  pdf_path?: string;
  existing: boolean;
  error?: string;
}

export class ObsidianConnector {
  private baseUrl: string;

  constructor(port = 58730) {
    this.baseUrl = `http://127.0.0.1:${port}`;
  }

  async checkHealth(): Promise<boolean> {
    try {
      const resp = await fetch(`${this.baseUrl}/api/health`);
      return resp.ok;
    } catch {
      return false;
    }
  }

  async savePaper(metadata: PaperMetadata): Promise<SaveResult> {
    const resp = await fetch(`${this.baseUrl}/api/paper`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metadata),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ error: "Unknown error" }));
      throw new Error(err.error || `HTTP ${resp.status}`);
    }
    return resp.json();
  }

  async enrichPaper(slug: string, arxivId?: string): Promise<any> {
    const resp = await fetch(`${this.baseUrl}/api/enrich`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, arxiv_id: arxivId }),
    });
    return resp.json();
  }

  async getSettings(): Promise<any> {
    const resp = await fetch(`${this.baseUrl}/api/settings`);
    return resp.json();
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }
}
