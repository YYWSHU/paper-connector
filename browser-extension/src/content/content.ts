// =============================================================================
// Paper Connector - Content Script
// Detects paper pages and extracts metadata from supported academic sources.
// =============================================================================

interface PaperMetadata {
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

// =============================================================================
// URL Matcher - Determine which parser to use based on URL
// =============================================================================

function detectSource(url: string): string | null {
  const u = new URL(url);

  if (u.hostname === "arxiv.org" && u.pathname.startsWith("/abs/")) return "arxiv";
  if (u.hostname === "arxiv.org" && u.pathname.startsWith("/pdf/")) return "arxiv-pdf";
  if (u.hostname === "ieeexplore.ieee.org" && u.pathname.startsWith("/document/")) return "ieee";
  if (u.hostname === "dl.acm.org" && u.pathname.startsWith("/doi/")) return "acm";
  if (u.hostname === "pubmed.ncbi.nlm.nih.gov") return "pubmed";
  if (u.hostname === "www.semanticscholar.org" && u.pathname.startsWith("/paper/")) return "semanticscholar";
  if (u.hostname === "dblp.org" && u.pathname.startsWith("/rec/")) return "dblp";
  if (u.hostname === "scholar.google.com" || u.hostname === "scholar.google.com.hk") return "googlescholar";
  if (u.hostname === "doi.org") return "generic";

  return null;
}

// =============================================================================
// DOM Helpers
// =============================================================================

function getMetaContent(doc: Document, name: string): string | null {
  const el = doc.querySelector(`meta[name="${name}"], meta[property="${name}"]`);
  return el?.getAttribute("content") || null;
}

function cleanText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// =============================================================================
// arXiv Parser
// =============================================================================

function parseArxiv(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const arxivId = url.split("/abs/")[1]?.split("v")[0]?.split("?")[0]?.split("#")[0] || "";

  let title = getMetaContent(doc, "citation_title");
  if (!title) {
    const h1 = doc.querySelector("h1.title");
    title = h1?.textContent?.replace(/^Title:\s*/i, "").trim() || null;
  }
  if (!title) return null;

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });
  if (authors.length === 0) {
    doc.querySelectorAll(".authors a").forEach((a) => {
      const name = a.textContent?.trim();
      if (name) authors.push(name);
    });
  }

  const date = getMetaContent(doc, "citation_date");
  const year = date ? new Date(date).getFullYear() : parseInt(getMetaContent(doc, "citation_year") || "0") || new Date().getFullYear();

  let abstract = "";
  const abstractBlock = doc.querySelector("blockquote.abstract");
  if (abstractBlock) {
    abstract = abstractBlock.textContent?.replace(/^Abstract:\s*/i, "").trim() || "";
  }
  if (!abstract) {
    abstract = getMetaContent(doc, "citation_abstract") || getMetaContent(doc, "description") || "";
  }

  const doi = getMetaContent(doc, "citation_doi");
  const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;

  return {
    source: "arxiv",
    source_id: arxivId,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    pdf_url: pdfUrl,
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// arXiv PDF Page Parser (fetches metadata via arXiv API since PDF has no DOM)
// =============================================================================

async function parseArxivPdf(): Promise<PaperMetadata | null> {
  const url = window.location.href;
  const arxivId = url.match(/\/pdf\/(.+?)(?:\.pdf)?$/)?.[1] || "";
  if (!arxivId) return null;

  try {
    const apiUrl = `https://export.arxiv.org/api/query?id_list=${arxivId}&max_results=1`;
    const resp = await fetch(apiUrl);
    const xml = await resp.text();

    const titleMatch = xml.match(/<title>([\s\S]*?)<\/title>/);
    const title = titleMatch ? cleanText(titleMatch[1].replace(/\s+/g, " ")) : "";

    const authorMatches = xml.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g);
    const authors: string[] = [];
    for (const m of authorMatches) {
      authors.push(cleanText(m[1]));
    }

    const summaryMatch = xml.match(/<summary>([\s\S]*?)<\/summary>/);
    const abstract = summaryMatch ? cleanText(summaryMatch[1].replace(/\s+/g, " ")) : "";

    const publishedMatch = xml.match(/<published>([\s\S]*?)<\/published>/);
    const date = publishedMatch ? publishedMatch[1].trim() : "";
    const year = date ? new Date(date).getFullYear() : new Date().getFullYear();

    const doiMatch = xml.match(/<arxiv:doi>([\s\S]*?)<\/arxiv:doi>/);
    const doi = doiMatch ? doiMatch[1].trim() : undefined;

    return {
      source: "arxiv",
      source_id: arxivId,
      title,
      authors,
      year,
      date: date || undefined,
      abstract,
      pdf_url: `https://arxiv.org/pdf/${arxivId}.pdf`,
      url,
      doi,
    };
  } catch {
    return null;
  }
}

// =============================================================================
// IEEE Parser
// =============================================================================

function parseIEEE(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const doi = getMetaContent(doc, "citation_doi");
  const docId = url.match(/\/document\/(\d+)/)?.[1] || doi || url;

  const title = getMetaContent(doc, "citation_title");
  if (!title) {
    const h1 = doc.querySelector("h1.document-title") || doc.querySelector("h1");
    const t = h1?.textContent?.trim();
    if (!t) return null;
  }

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });

  const date = getMetaContent(doc, "citation_date");
  const year = date ? new Date(date).getFullYear() : 0;

  const abstract = getMetaContent(doc, "citation_abstract") ||
    getMetaContent(doc, "description") ||
    doc.querySelector(".abstract-text")?.textContent?.trim() || "";

  const pdfUrl = getMetaContent(doc, "citation_pdf_url") || undefined;

  return {
    source: "ieee",
    source_id: String(docId),
    title: cleanText(title || doc.title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    pdf_url: pdfUrl,
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// ACM Parser
// =============================================================================

function parseACM(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const doi = getMetaContent(doc, "citation_doi") || url.match(/\/doi\/([^?]+)/)?.[1] || url;

  let title = getMetaContent(doc, "citation_title");
  if (!title) {
    const h1 = doc.querySelector("h1.citation__title") || doc.querySelector("h1");
    title = h1?.textContent?.trim() || null;
  }
  if (!title) return null;

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });

  const date = getMetaContent(doc, "citation_date") || getMetaContent(doc, "citation_publication_date");
  const year = date ? new Date(date).getFullYear() : 0;

  const abstract = getMetaContent(doc, "citation_abstract") ||
    getMetaContent(doc, "description") || "";

  const pdfUrl = getMetaContent(doc, "citation_pdf_url") || undefined;

  return {
    source: "acm",
    source_id: String(doi),
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    pdf_url: pdfUrl,
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// PubMed Parser
// =============================================================================

function parsePubMed(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const pmid = url.match(/\/(\d+)\/?$/)?.[1] || "";

  const title = getMetaContent(doc, "citation_title");
  if (!title) return null;

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });

  const date = getMetaContent(doc, "citation_date");
  const year = date ? new Date(date).getFullYear() : 0;
  const doi = getMetaContent(doc, "citation_doi");
  const abstract = getMetaContent(doc, "citation_abstract") || getMetaContent(doc, "description") || "";

  return {
    source: "pubmed",
    source_id: pmid,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// Semantic Scholar Parser
// =============================================================================

function parseSemanticScholar(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const paperId = url.match(/\/paper\/([^/?]+)/)?.[1] || "";

  const title = getMetaContent(doc, "citation_title") ||
    doc.querySelector("h1[data-selenium-selector='paper-detail-title']")?.textContent?.trim() || null;
  if (!title) return null;

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });
  if (authors.length === 0) {
    doc.querySelectorAll("[data-selenium-selector='author-list'] span").forEach((el) => {
      const name = el.textContent?.trim();
      if (name) authors.push(name);
    });
  }

  const date = getMetaContent(doc, "citation_publication_date") || getMetaContent(doc, "citation_date");
  const year = date ? new Date(date).getFullYear() : 0;
  const doi = getMetaContent(doc, "citation_doi");
  const abstract = getMetaContent(doc, "description") || getMetaContent(doc, "citation_abstract") || "";
  const pdfUrl = getMetaContent(doc, "citation_pdf_url") || undefined;

  return {
    source: "semanticscholar",
    source_id: paperId,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    pdf_url: pdfUrl,
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// DBLP Parser
// =============================================================================

function parseDBLP(doc: Document): PaperMetadata | null {
  const url = window.location.href;
  const dblpId = url.match(/\/rec\/([^/?]+)/)?.[1] || "";

  const heading = doc.querySelector("h1") || doc.querySelector(".headline");
  const titleEl = doc.querySelector(".title");
  const title = (heading?.textContent?.trim() || titleEl?.textContent?.trim() || doc.title);
  if (!title || title === "dblp") return null;

  const authors: string[] = [];
  doc.querySelectorAll("[itemprop='author'] span[itemprop='name']").forEach((el) => {
    const name = el.textContent?.trim();
    if (name) authors.push(name);
  });
  if (authors.length === 0) {
    doc.querySelectorAll(".auths a span[itemprop='name']").forEach((el) => {
      const name = el.textContent?.trim();
      if (name && !authors.includes(name)) authors.push(name);
    });
  }

  const yearEl = doc.querySelector("[itemprop='datePublished']");
  const yearText = yearEl?.textContent?.trim() || "";
  const year = parseInt(yearText) || 0;

  const doiEl = doc.querySelector("a[href*='doi.org']");
  const doi = doiEl?.getAttribute("href")?.replace(/https?:\/\/doi\.org\//, "") || undefined;

  return {
    source: "dblp",
    source_id: dblpId,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    url,
    doi,
  };
}

// =============================================================================
// Google Scholar Parser
// =============================================================================

function parseGoogleScholar(doc: Document): PaperMetadata | null {
  const url = window.location.href;

  // Try meta tags first
  let title = getMetaContent(doc, "citation_title");
  if (!title) {
    const heading = doc.querySelector("#gsc_oci_title") || doc.querySelector("h3.gs_rt a");
    title = heading?.textContent?.trim() || null;
  }

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });
  if (authors.length === 0) {
    const authorDiv = doc.querySelector("#gsc_oci_table .gsc_oci_value");
    if (authorDiv) {
      const text = authorDiv.textContent?.trim() || "";
      text.split(",").forEach((a) => {
        const name = a.trim();
        if (name) authors.push(name);
      });
    }
  }

  const date = getMetaContent(doc, "citation_date") || getMetaContent(doc, "citation_publication_date");
  const year = date ? new Date(date).getFullYear() : 0;

  const abstract = getMetaContent(doc, "description") || "";
  const doi = getMetaContent(doc, "citation_doi") || undefined;

  if (!title || authors.length === 0) return null;

  return {
    source: "googlescholar",
    source_id: doi || url,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    url,
    doi,
  };
}

// =============================================================================
// Generic Parser (fallback: Open Graph + citation_* meta + JSON-LD)
// =============================================================================

function parseGeneric(doc: Document): PaperMetadata | null {
  const url = window.location.href;

  // Try citation_* meta tags first
  let title = getMetaContent(doc, "citation_title");
  if (!title) title = getMetaContent(doc, "og:title");
  if (!title) title = getMetaContent(doc, "twitter:title");
  if (!title) {
    // Try JSON-LD
    const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      try {
        const data = JSON.parse(script.textContent || "");
        if (data["@type"] === "ScholarlyArticle" || data["@type"] === "Article") {
          title = data.headline || data.name || title;
        } else if (data.name && !title) {
          title = data.name;
        }
      } catch {}
    }
  }
  if (!title) return null;

  const authors: string[] = [];
  doc.querySelectorAll('meta[name="citation_author"]').forEach((el) => {
    const name = el.getAttribute("content");
    if (name) authors.push(name);
  });

  const date = getMetaContent(doc, "citation_date") || getMetaContent(doc, "citation_publication_date");
  const year = date ? new Date(date).getFullYear() : 0;

  const doi = getMetaContent(doc, "citation_doi");
  const pdfUrl = getMetaContent(doc, "citation_pdf_url") || undefined;
  const abstract = getMetaContent(doc, "citation_abstract") || getMetaContent(doc, "description") || "";

  return {
    source: "generic",
    source_id: doi || url,
    title: cleanText(title),
    authors: authors.map(cleanText).filter((a) => a.length > 0),
    year,
    date: date || undefined,
    abstract: cleanText(abstract),
    pdf_url: pdfUrl,
    url,
    doi: doi || undefined,
  };
}

// =============================================================================
// Main Extractor - Dispatcher
// =============================================================================

async function extractMetadata(doc: Document): Promise<PaperMetadata | null> {
  const url = window.location.href;
  const source = detectSource(url);

  if (!source) return parseGeneric(doc);

  let result: PaperMetadata | null = null;

  switch (source) {
    case "arxiv":
      result = parseArxiv(doc);
      break;
    case "arxiv-pdf":
      result = await parseArxivPdf();
      break;
    case "ieee":
      result = parseIEEE(doc);
      break;
    case "acm":
      result = parseACM(doc);
      break;
    case "pubmed":
      result = parsePubMed(doc);
      break;
    case "semanticscholar":
      result = parseSemanticScholar(doc);
      break;
    case "dblp":
      result = parseDBLP(doc);
      break;
    case "googlescholar":
      result = parseGoogleScholar(doc);
      break;
    default:
      result = parseGeneric(doc);
  }

  // Fallback to generic if site-specific parser failed
  if (!result || !result.title) {
    result = parseGeneric(doc);
  }

  return result;
}

// =============================================================================
// Content Script Entry Point
// =============================================================================

async function onPageLoad(): Promise<void> {
  const metadata = await extractMetadata(document);
  if (metadata && metadata.title) {
    chrome.runtime.sendMessage({
      type: "PAPER_DETECTED",
      metadata,
    }).catch(() => {
      // Background may not be ready yet - that's OK
    });
  }
}

// Listen for manual metadata refresh requests from popup
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_METADATA") {
    extractMetadata(document).then((metadata) => {
      sendResponse({ metadata });
    });
  }
  return true;
});

// Auto-detect on page load
if (document.readyState === "complete") {
  onPageLoad();
} else {
  window.addEventListener("load", onPageLoad);
}
