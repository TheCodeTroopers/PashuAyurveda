const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "table",
  "caption",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "div",
  "span",
  "h5",
  "h6",
  "blockquote",
  "code",
]);

const ALLOWED_ATTRS = new Set(["class", "style", "colspan", "rowspan"]);

const VOID_TAGS = new Set(["br"]);

/**
 * Strict allowlist-based HTML sanitizer for clinical monograph markup.
 * Strips scripts, iframes, event handlers, and dangerous URLs without requiring jsdom.
 */
export function sanitizeClinicalHtml(html: string): string {
  if (!html) return "";

  // Strip dangerous block tags and their inner contents
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?>/gi, "")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Filter every HTML tag against the allowlist
  cleaned = cleaned.replace(
    /<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g,
    (_match, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }
      if (slash === "/") {
        return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      }

      const safeAttrs: string[] = [];
      const attrRegex =
        /([a-zA-Z0-9-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = m[1].toLowerCase();
        const attrVal = m[2] ?? m[3] ?? m[4] ?? "";
        if (!ALLOWED_ATTRS.has(attrName)) continue;
        // Block CSS expressions or url() injections in inline styles
        if (
          attrName === "style" &&
          /expression|javascript:|vbscript:|url\s*\(/i.test(attrVal)
        ) {
          continue;
        }
        const escaped = attrVal.replace(/"/g, "&quot;");
        safeAttrs.push(`${attrName}="${escaped}"`);
      }

      const selfClose = VOID_TAGS.has(tag) ? " /" : "";
      const attrStr = safeAttrs.length > 0 ? " " + safeAttrs.join(" ") : "";
      return `<${tag}${attrStr}${selfClose}>`;
    }
  );

  return cleaned;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&rarr;/g, "→")
    .replace(/&middot;/g, "·")
    .replace(/&amp;/g, "&")
    .replace(/&plusmn;/g, "±")
    .replace(/&frac12;/g, "½")
    .replace(/&kappa;/g, "κ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function plainTextToClinicalHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/<(p|table|ul|ol|div|h[1-6])\b/i.test(trimmed)) {
    return sanitizeClinicalHtml(trimmed);
  }
  const paragraphs = trimmed.split(/\n{2,}/);
  const blocks = paragraphs.map((block) => {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.every((l) => l.startsWith("- ") || l.startsWith("* "))) {
      const items = lines
        .map((l) => `<li>${escapeBasicHtml(l.slice(2).trim())}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    }
    return `<p>${lines.map(escapeBasicHtml).join("<br />")}</p>`;
  });
  return blocks.join("\n");
}

function escapeBasicHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
