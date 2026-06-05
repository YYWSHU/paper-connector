import { PaperMetadata } from "./types";

export class BibtexGenerator {
  generate(meta: PaperMetadata, slug: string): string {
    const key = this.citeKey(meta, slug);
    const entryType = this.entryType(meta);
    const lines: string[] = [];

    lines.push(`${entryType}{${key},`);
    lines.push(`  author = {${meta.authors.join(" and ")}},`);
    lines.push(`  title = {${this.escapeBibtex(meta.title)}},`);
    lines.push(`  year = {${meta.year}},`);
    if (meta.month) lines.push(`  month = {${this.monthName(meta.month)}},`);
    if (meta.doi) lines.push(`  doi = {${meta.doi}},`);
    lines.push(`  url = {${meta.url}},`);

    if (meta.source === "arxiv") {
      lines.push(`  eprint = {${meta.source_id}},`);
      lines.push(`  archivePrefix = {arXiv},`);
      lines.push(`  primaryClass = {cs.AI},`);
    }

    if (meta.source === "pubmed") {
      lines.push(`  pmid = {${meta.source_id}},`);
    }

    if (meta.abstract) {
      lines.push(`  abstract = {${this.escapeBibtex(meta.abstract)}},`);
    }

    lines.push("}");
    return lines.join("\n");
  }

  citeKey(meta: PaperMetadata, slug: string): string {
    const firstAuthor = meta.authors[0] || "Unknown";
    let lastName: string;
    if (firstAuthor.includes(",")) {
      lastName = firstAuthor.split(",")[0].trim();
    } else {
      lastName = firstAuthor.split(/\s+/).pop() || "Unknown";
    }
    const lastNameClean = lastName
      .replace(/[^a-zA-Z]/g, "")
      .replace(/^\w/, (c) => c.toUpperCase());
    const year = meta.year || 0;
    const firstWords = meta.title
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 2)
      .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
      .join("");
    const firstWordsCapital =
      firstWords.charAt(0).toUpperCase() + firstWords.slice(1).toLowerCase();
    return `${lastNameClean}${year}${firstWordsCapital}`;
  }

  private entryType(meta: PaperMetadata): string {
    if (meta.source === "arxiv") return "@misc";
    if (meta.source === "pubmed") return "@article";
    if (meta.doi) {
      const lower = meta.doi.toLowerCase();
      if (lower.includes("/conf.") || lower.includes("/cvpr") || lower.includes("/iccv")) {
        return "@inproceedings";
      }
      return "@article";
    }
    return "@misc";
  }

  private monthName(m: number): string {
    const names = [
      "jan", "feb", "mar", "apr", "may", "jun",
      "jul", "aug", "sep", "oct", "nov", "dec",
    ];
    return names[m - 1] || "";
  }

  escapeBibtex(s: string): string {
    return s.replace(/[&%$#_{}]/g, (m) => "\\" + m);
  }
}
