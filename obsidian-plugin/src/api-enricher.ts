import * as https from "https";
import { EnrichedData } from "./types";

export class ApiEnricher {
  async enrichByTitle(title: string, arxivId?: string): Promise<EnrichedData> {
    const result: EnrichedData = {};

    // Try arXiv API if no arXiv ID provided
    if (!arxivId) {
      try {
        const arxivMatch = await this.searchArxivByTitle(title);
        if (arxivMatch) {
          result.arxiv_id = arxivMatch.id;
          result.pdf_url = `https://arxiv.org/pdf/${arxivMatch.id}.pdf`;
        }
      } catch {
        // ArXiv enrichment is best-effort
      }
    }

    // Try Semantic Scholar for citation count
    try {
      const searchId = arxivId || result.arxiv_id;
      const citationCount = await this.searchSemanticScholar(title, searchId);
      if (citationCount >= 0) {
        result.citation_count = citationCount;
      }
    } catch {
      // Citation lookup is best-effort
    }

    return result;
  }

  private async searchArxivByTitle(
    title: string
  ): Promise<{ id: string; score: number } | null> {
    const query = encodeURIComponent(`ti:"${title.replace(/[^a-zA-Z0-9\s-]/g, "")}"`);
    const url = `https://export.arxiv.org/api/query?search_query=${query}&max_results=3`;

    const xml = await this.httpGet(url);
    const entries = this.parseArxivXml(xml);

    if (entries.length === 0) return null;

    // Find best match by similarity
    const titleLower = title.toLowerCase().replace(/[^a-z0-9\s]/g, "");
    let best: { id: string; score: number } | null = null;

    for (const entry of entries) {
      const entryTitle = entry.title.toLowerCase().replace(/[^a-z0-9\s]/g, "");
      const score = this.titleSimilarity(titleLower, entryTitle);
      if (score >= 0.8 && (!best || score > best.score)) {
        best = { id: entry.id, score };
      }
    }

    return best;
  }

  private parseArxivXml(xml: string): { id: string; title: string }[] {
    const entries: { id: string; title: string }[] = [];
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    const idRegex = /<id>.*?\/([^/<]+)(?:v\d+)?<\/id>/;
    const titleRegex = /<title>([\s\S]*?)<\/title>/;

    let match;
    while ((match = entryRegex.exec(xml)) !== null) {
      const entryXml = match[1];
      const idMatch = entryXml.match(idRegex);
      const titleMatch = entryXml.match(titleRegex);
      if (idMatch && titleMatch) {
        entries.push({
          id: idMatch[1],
          title: titleMatch[1].replace(/\s+/g, " ").trim(),
        });
      }
    }

    return entries;
  }

  private titleSimilarity(a: string, b: string): number {
    // Simple bigram-based similarity
    const bigrams = (s: string) => {
      const result = new Set<string>();
      for (let i = 0; i < s.length - 1; i++) {
        result.add(s.substring(i, i + 2));
      }
      return result;
    };

    const setA = bigrams(a);
    const setB = bigrams(b);

    if (setA.size === 0 && setB.size === 0) return 1;
    const intersection = new Set([...setA].filter((x) => setB.has(x)));
    const union = new Set([...setA, ...setB]);

    return intersection.size / union.size;
  }

  private async searchSemanticScholar(
    title: string,
    arxivId?: string
  ): Promise<number> {
    let url: string;

    if (arxivId) {
      url = `https://api.semanticscholar.org/v1/paper/arXiv:${arxivId}?fields=citationCount`;
    } else {
      const query = encodeURIComponent(title);
      url = `https://api.semanticscholar.org/v1/paper/search?query=${query}&limit=1&fields=citationCount`;
    }

    const json = await this.httpGetJson(url);
    if (arxivId && json.citationCount !== undefined) {
      return json.citationCount;
    }
    if (json.data && json.data.length > 0 && json.data[0].citationCount !== undefined) {
      return json.data[0].citationCount;
    }

    return 0;
  }

  private httpGet(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      https
        .get(url, { timeout: 15000 }, (res) => {
          let body = "";
          res.on("data", (chunk: Buffer) => (body += chunk.toString()));
          res.on("end", () => resolve(body));
          res.on("error", reject);
        })
        .on("error", reject)
        .on("timeout", function (this: any) {
          this.destroy();
          reject(new Error("Timeout"));
        });
    });
  }

  private httpGetJson(url: string): Promise<any> {
    return this.httpGet(url).then((body) => JSON.parse(body));
  }
}
