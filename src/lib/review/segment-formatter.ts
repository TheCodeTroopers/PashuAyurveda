import type {
  DocumentSegment,
  EntrySection,
  SectionSourceRef,
  StagedEntryPayload,
} from "../types";

export interface StructuredExtractionBlock {
  type?: string | null;
  text?: string | null;
  rows?: unknown;
  heading_level?: number | null;
  list_style?: string | null;
}

export type SegmentWithStructured = Pick<
  DocumentSegment,
  | "id"
  | "source_document_id"
  | "segment_order"
  | "detected_heading"
  | "extracted_text"
  | "start_page"
  | "end_page"
  | "detected_concept"
> & {
  structured_extraction?: Record<string, unknown> | null;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeCompareText(value: string): string {
  return value
    .replace(/^\d+(?:\.\d+)*[.)]?\s*/, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-zA-Z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function extractParentheticalSanskrit(heading?: string | null): string {
  if (!heading) return "";
  const match = heading.match(/\(([^)]+)\)/);
  return match ? match[1].trim() : "";
}

export function isStubProposalSections(
  sections?: Array<{ title?: string; html?: string }> | null
): boolean {
  if (!sections || sections.length === 0) return true;
  if (sections.length === 1) {
    const title = String(sections[0]?.title ?? "").trim();
    if (/^Extracted Proposal\b/i.test(title) || /^Clinical Note$/i.test(title)) {
      return true;
    }
  }
  return false;
}

export function doesSegmentFocusOnProposal(
  segment: Pick<SegmentWithStructured, "detected_heading" | "detected_concept"> | null,
  proposedTitle: string,
  originalTerm?: string | null
): boolean {
  if (!segment) return false;
  const headingNorm = normalizeCompareText(segment.detected_heading || "");
  const conceptNorm = normalizeCompareText(segment.detected_concept || "");
  const candidates = [proposedTitle, originalTerm || ""]
    .map(normalizeCompareText)
    .filter((v) => v.length >= 3);

  for (const cand of candidates) {
    if (
      headingNorm === cand ||
      headingNorm.startsWith(cand + " ") ||
      headingNorm.includes(" " + cand + " ") ||
      headingNorm.includes(cand) ||
      conceptNorm === cand
    ) {
      return true;
    }
  }
  return false;
}

function renderTableHtml(rowsRaw: unknown): string {
  if (!Array.isArray(rowsRaw) || rowsRaw.length === 0) return "";
  const rows = rowsRaw
    .filter((r): r is unknown[] => Array.isArray(r) && r.length > 0)
    .map((r) => r.map((cell) => String(cell ?? "").trim()));
  if (rows.length === 0) return "";

  const hasHeader = rows.length >= 2;
  const headerCells = hasHeader ? rows[0] : [];
  const bodyRows = hasHeader ? rows.slice(1) : rows;

  const thead = hasHeader
    ? `<thead><tr>${headerCells
        .map((c) => `<th>${escapeHtml(c)}</th>`)
        .join("")}</tr></thead>`
    : "";
  const tbody = `<tbody>${bodyRows
    .map(
      (r) =>
        `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`
    )
    .join("")}</tbody>`;
  return `<table class="data-table">${thead}${tbody}</table>`;
}

function formatLabeledParagraph(text: string): string {
  const trimmed = text.trim();
  const labelMatch = trimmed.match(
    /^([A-Za-z][A-Za-z0-9\s/&()-]{1,42}):\s+([\s\S]+)$/
  );
  if (labelMatch) {
    return `<p><strong>${escapeHtml(labelMatch[1])}:</strong> ${escapeHtml(
      labelMatch[2]
    )}</p>`;
  }
  return `<p>${escapeHtml(trimmed)}</p>`;
}

function isSubheadingParagraph(
  block: StructuredExtractionBlock,
  nextBlock: StructuredExtractionBlock | undefined
): boolean {
  if (block.type === "heading") return true;
  if (block.type !== "paragraph" || !block.text) return false;
  const text = block.text.trim();
  if (!text || text.length > 60 || text.includes(":") || /[.!?]$/.test(text)) {
    return false;
  }
  const wordCount = text.split(/\s+/).length;
  if (wordCount > 7) return false;
  if (!nextBlock) return false;
  return (
    nextBlock.type === "table" ||
    nextBlock.type === "paragraph" ||
    nextBlock.type === "list_item"
  );
}

function parsePlainTextToBlocks(
  extractedText: string
): StructuredExtractionBlock[] {
  const chunks = extractedText
    .split(/\r?\n\s*\r?\n/)
    .map((c) => c.trim())
    .filter(Boolean);

  const blocks: StructuredExtractionBlock[] = [];
  for (const chunk of chunks) {
    const lines = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 2 && lines.every((l) => l.includes("|"))) {
      blocks.push({
        type: "table",
        rows: lines.map((l) =>
          l
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim())
        ),
      });
    } else if (lines.length >= 2 && lines.every((l) => /^[-*•]\s+/.test(l))) {
      for (const l of lines) {
        blocks.push({
          type: "list_item",
          text: l.replace(/^[-*•]\s+/, "").trim(),
        });
      }
    } else {
      blocks.push({
        type: "paragraph",
        text: lines.join(" "),
      });
    }
  }
  return blocks;
}

function getSegmentBlocks(
  segment: SegmentWithStructured
): StructuredExtractionBlock[] {
  const rawStructured = segment.structured_extraction;
  if (
    rawStructured &&
    typeof rawStructured === "object" &&
    Array.isArray((rawStructured as { blocks?: unknown }).blocks)
  ) {
    return (rawStructured as { blocks: StructuredExtractionBlock[] }).blocks;
  }
  return parsePlainTextToBlocks(segment.extracted_text || "");
}

function buildAttributesHtml(payload?: Partial<StagedEntryPayload> | null): string {
  if (!payload) return "";
  const parts: string[] = [];
  const attrs = payload.attributes ?? {};
  const plantPart = attrs.plant_part ? String(attrs.plant_part).trim() : "";
  const dosage = attrs.stated_dosage ? String(attrs.stated_dosage).trim() : "";
  const notes = attrs.notes ? String(attrs.notes).trim() : "";
  const doshas = Array.isArray(attrs.dosha_involvement)
    ? attrs.dosha_involvement.map(String).filter(Boolean)
    : [];
  const species = Array.isArray(attrs.species)
    ? attrs.species.map(String).filter(Boolean)
    : [];

  if (plantPart) {
    parts.push(`<p><strong>Useful / Plant Part:</strong> ${escapeHtml(plantPart)}</p>`);
  }
  if (dosage) {
    parts.push(`<p><strong>Stated Dosage:</strong> ${escapeHtml(dosage)}</p>`);
  }
  if (doshas.length > 0) {
    parts.push(`<p><strong>Dosha Involvement:</strong> ${escapeHtml(doshas.join(", "))}</p>`);
  }
  if (species.length > 0) {
    parts.push(`<p><strong>Target Species:</strong> ${escapeHtml(species.join(", "))}</p>`);
  }
  if (notes) {
    parts.push(`<p><strong>Clinical Notes:</strong> ${escapeHtml(notes)}</p>`);
  }

  if (Array.isArray(payload.related_concepts) && payload.related_concepts.length > 0) {
    const items = payload.related_concepts
      .filter((rc) => rc && rc.term)
      .map((rc) => {
        const rel = rc.relationship_type
          ? ` (${String(rc.relationship_type).replace(/_/g, " ")})`
          : "";
        return `<li><strong>${escapeHtml(String(rc.term))}</strong>${escapeHtml(rel)}</li>`;
      });
    if (items.length > 0) {
      parts.push(`<p><strong>Related Concepts:</strong></p><ul>${items.join("")}</ul>`);
    }
  }
  return parts.join("");
}

/**
 * Formats full `document_segments` blocks (headings, definitions, root concepts,
 * HTML tables, lists, applications, context) into structured `EntrySection[]`.
 */
export function formatSegmentBlocksToSections(params: {
  segment: SegmentWithStructured;
  summary?: string;
  sourceRef?: SectionSourceRef;
}): EntrySection[] {
  const blocks = getSegmentBlocks(params.segment);
  const topHeadingNorm = normalizeCompareText(
    params.segment.detected_heading || ""
  );

  const grouped: Array<{ title: string; htmlParts: string[] }> = [];
  let currentTitle = "Definition & Overview";
  let currentParts: string[] = [];
  let listBuffer: string[] = [];

  const flushList = () => {
    if (listBuffer.length > 0) {
      currentParts.push(
        `<ul>${listBuffer.map((li) => `<li>${escapeHtml(li)}</li>`).join("")}</ul>`
      );
      listBuffer = [];
    }
  };

  const flushSection = () => {
    flushList();
    if (currentParts.length > 0) {
      grouped.push({ title: currentTitle, htmlParts: currentParts });
      currentParts = [];
    }
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const bText = String(block.text ?? "").trim();

    // Skip duplicating the overall section heading as an empty sub-heading
    if (
      block.type === "heading" &&
      i === 0 &&
      normalizeCompareText(bText) === topHeadingNorm
    ) {
      continue;
    }

    if (isSubheadingParagraph(block, blocks[i + 1])) {
      flushSection();
      currentTitle = bText || "Clinical Details";
      continue;
    }

    if (block.type === "table") {
      flushList();
      const tbl = renderTableHtml(block.rows);
      if (tbl) currentParts.push(tbl);
      continue;
    }

    if (block.type === "list_item" && bText) {
      listBuffer.push(bText);
      continue;
    }

    if (bText) {
      flushList();
      currentParts.push(formatLabeledParagraph(bText));
    }
  }
  flushSection();

  if (grouped.length === 0 && params.summary) {
    grouped.push({
      title: "Definition & Overview",
      htmlParts: [`<p>${escapeHtml(params.summary)}</p>`],
    });
  }

  return grouped.map((g) => ({
    title: g.title,
    html: g.htmlParts.join("\n"),
    ...(params.sourceRef ? { sources: [params.sourceRef] } : {}),
  }));
}

function buildTargetedSegmentExcerptSection(params: {
  segment: SegmentWithStructured;
  proposalTitle: string;
  originalTerm: string;
  payload: Partial<StagedEntryPayload>;
  sourceRef?: SectionSourceRef;
}): EntrySection | null {
  const blocks = getSegmentBlocks(params.segment);
  const terms = Array.from(
    new Set(
      [params.proposalTitle, params.originalTerm]
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 3)
    )
  );
  const htmlParts: string[] = [];

  const desc = (params.payload.summary ?? params.payload.description ?? "").trim();
  if (desc) {
    htmlParts.push(`<p>${escapeHtml(desc)}</p>`);
  }

  for (const block of blocks) {
    if (block.type === "table" && Array.isArray(block.rows) && block.rows.length > 0) {
      const header = block.rows[0];
      const matchingRows = block.rows.slice(1).filter((r) => {
        if (!Array.isArray(r)) return false;
        const rowText = r.map((c) => String(c ?? "")).join(" ").toLowerCase();
        return terms.some((t) => rowText.includes(t));
      });
      if (matchingRows.length > 0) {
        htmlParts.push(renderTableHtml([header, ...matchingRows]));
      }
    } else if (block.text) {
      const txt = String(block.text).trim();
      const lower = txt.toLowerCase();
      if (terms.some((t) => lower.includes(t)) && txt.length > 12) {
        const formatted = formatLabeledParagraph(txt);
        if (!desc || txt !== desc) {
          htmlParts.push(formatted);
        }
      }
    }
  }

  const attrsHtml = buildAttributesHtml(params.payload);
  if (attrsHtml) {
    htmlParts.push(attrsHtml);
  }

  if (htmlParts.length === 0) return null;

  return {
    title: `${params.originalTerm || params.proposalTitle} — Extracted Details`,
    html: htmlParts.join("\n"),
    ...(params.sourceRef ? { sources: [params.sourceRef] } : {}),
  };
}

/**
 * Hydrates full sections (and Sanskrit term if available) from the linked
 * `document_segments` record when `extracted_payload.sections` only contains the
 * generic 1-line Stage 5A stub.
 */
export function hydrateRichProposalSections(params: {
  proposalTitle: string;
  originalTerm?: string | null;
  summary?: string;
  extractedPayload?: Partial<StagedEntryPayload> | null;
  segment?: SegmentWithStructured | null;
  sourceRef?: SectionSourceRef;
}): {
  sections: EntrySection[];
  sanskritNameSuggested: string;
} {
  const payload = params.extractedPayload ?? {};
  const existing = Array.isArray(payload.sections) ? payload.sections : [];
  const origTerm = (params.originalTerm || payload.original_term || "").trim();

  const sanskritNameSuggested =
    (payload.sanskrit_name || "").trim() ||
    extractParentheticalSanskrit(params.segment?.detected_heading);

  if (!isStubProposalSections(existing) || !params.segment) {
    return { sections: existing, sanskritNameSuggested };
  }

  if (
    doesSegmentFocusOnProposal(
      params.segment,
      params.proposalTitle,
      origTerm
    )
  ) {
    const richSections = formatSegmentBlocksToSections({
      segment: params.segment,
      summary: params.summary ?? payload.summary ?? payload.description ?? "",
      sourceRef: params.sourceRef,
    });
    const attrsHtml = buildAttributesHtml(payload);
    if (attrsHtml && richSections.length > 0) {
      richSections.push({
        title: "Clinical Attributes & Related Concepts",
        html: attrsHtml,
        ...(params.sourceRef ? { sources: [params.sourceRef] } : {}),
      });
    }
    if (richSections.length > 0) {
      return { sections: richSections, sanskritNameSuggested };
    }
  } else {
    const targeted = buildTargetedSegmentExcerptSection({
      segment: params.segment,
      proposalTitle: params.proposalTitle,
      originalTerm: origTerm || params.proposalTitle,
      payload,
      sourceRef: params.sourceRef,
    });
    if (targeted) {
      return { sections: [targeted], sanskritNameSuggested };
    }
  }

  return { sections: existing, sanskritNameSuggested };
}
