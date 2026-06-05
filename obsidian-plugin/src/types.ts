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

export interface PluginSettings {
  port: number;
  papersDir: string;
  bibPath: string;
  autoDownloadPdf: boolean;
  autoGenerateBib: boolean;
  enrichCitations: boolean;
  enrichArxiv: boolean;
  slugStyle: "lastname-firstwords" | "firstauthor-year-title";
}

export interface EnrichedData {
  arxiv_id?: string;
  pdf_url?: string;
  citation_count?: number;
}

export interface ServerStatus {
  status: "ok" | "stopped";
  version: string;
  port: number;
}
