export type TrackingHtmlTag = "script" | "meta" | "link" | "style" | "noscript" | "raw";

export interface TrackingHtmlNode {
  tag: TrackingHtmlTag;
  attrs: Record<string, string | boolean>;
  content: string;
  raw: string;
}

const HEAD_SAFE_TAGS = new Set<TrackingHtmlTag>(["script", "meta", "link", "style"]);

const BOOLEAN_ATTRS = new Set([
  "async",
  "defer",
  "nomodule",
  "disabled",
  "hidden",
  "itemscope",
]);

const REACT_ATTR_MAP: Record<string, string> = {
  charset: "charSet",
  class: "className",
  crossorigin: "crossOrigin",
  fetchpriority: "fetchPriority",
  for: "htmlFor",
  hreflang: "hrefLang",
  "http-equiv": "httpEquiv",
  imagesizes: "imageSizes",
  imagesrcset: "imageSrcSet",
  itemprop: "itemProp",
  itemscope: "itemScope",
  itemtype: "itemType",
  nomodule: "noModule",
  referrerpolicy: "referrerPolicy",
  tabindex: "tabIndex",
};

/**
 * Parse raw HTML attributes string into a React-compatible props record.
 * Drops inline `style` strings (React requires objects) and `on*` string handlers
 * to prevent React runtime/hydration errors.
 */
function parseAttributes(attrString: string): Record<string, string | boolean> {
  const attrs: Record<string, string | boolean> = {};
  if (!attrString || !attrString.trim()) return attrs;

  const attrRegex = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attrRegex.exec(attrString)) !== null) {
    const rawName = match[1];
    if (!rawName || rawName === "/") continue;

    const lowerName = rawName.toLowerCase();
    // Skip inline event handlers, raw string style, or React reserved props
    if (
      lowerName.startsWith("on") ||
      lowerName === "style" ||
      lowerName === "key" ||
      lowerName === "ref" ||
      lowerName === "dangerouslysetinnerhtml"
    ) {
      continue;
    }

    const reactName = lowerName.startsWith("data-") || lowerName.startsWith("aria-")
      ? lowerName
      : (REACT_ATTR_MAP[lowerName] || lowerName);

    const value = match[2] ?? match[3] ?? match[4];

    if (BOOLEAN_ATTRS.has(lowerName)) {
      attrs[reactName] = value === undefined ? true : value.toLowerCase() !== "false";
    } else if (value !== undefined) {
      attrs[reactName] = value;
    } else {
      attrs[reactName] = "";
    }
  }

  return attrs;
}

/**
 * Parse a raw HTML tracking snippet (from CMS `inject_head`, `inject_body_start`,
 * `inject_body_end`) into structured nodes suitable for SSR rendering in React 19.
 *
 * Handles:
 * - HTML comments (`<!-- ... -->`) — ignored cleanly
 * - `<script ...>...</script>` (both external `src` and inline JS, including `</script>` safety)
 * - `<noscript>...</noscript>`
 * - `<style ...>...</style>`
 * - `<meta ... />` and `<link ... />`
 * - Any other HTML elements preserved as `"raw"` blocks for body rendering
 */
export function parseTrackingHtml(html?: string | null): TrackingHtmlNode[] {
  if (!html || typeof html !== "string" || !html.trim()) {
    return [];
  }

  const nodes: TrackingHtmlNode[] = [];
  // Match HTML comments, paired script/noscript/style tags, void meta/link tags,
  // HTML5 void raw tags (e.g. <img ...> without trailing slash), or other paired/self-closing elements
  const tokenRegex =
    /<!--[\s\S]*?-->|<(script|noscript|style)(\s[^>]*)?>([\s\S]*?)<\/\1\s*>|<(meta|link)(\s[^>]*?)?\/?>|<(img|br|hr|input|source|embed|param|track|wbr)(\s[^>]*?)?\/?>|<([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*?)?>([\s\S]*?)<\/\8\s*>|<([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*?)?\/>/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    const fullMatch = match[0];

    // Skip HTML comments
    if (fullMatch.startsWith("<!--")) {
      continue;
    }

    // Paired <script>, <noscript>, <style>
    if (match[1]) {
      const tag = match[1].toLowerCase() as TrackingHtmlTag;
      const attrs = parseAttributes(match[2] || "");
      const content = match[3] || "";
      nodes.push({
        tag,
        attrs,
        content,
        raw: fullMatch,
      });
      continue;
    }

    // Void <meta>, <link>
    if (match[4]) {
      const tag = match[4].toLowerCase() as TrackingHtmlTag;
      const attrs = parseAttributes(match[5] || "");
      nodes.push({
        tag,
        attrs,
        content: "",
        raw: fullMatch,
      });
      continue;
    }

    // Any other HTML tag (e.g. <iframe>, <img>, <div>) -> preserve as raw body HTML
    nodes.push({
      tag: "raw",
      attrs: {},
      content: fullMatch,
      raw: fullMatch,
    });
  }

  return nodes;
}

/**
 * Returns true if the node is valid inside HTML `<head>` without causing the
 * browser's HTML5 parser to prematurely close `<head>` (which would trigger
 * React hydration mismatches).
 */
export function isHeadSafeNode(node: TrackingHtmlNode): boolean {
  if (HEAD_SAFE_TAGS.has(node.tag)) {
    return true;
  }
  if (node.tag === "noscript") {
    // HTML5 spec: inside <head>, <noscript> may ONLY contain <link>, <style>, <meta>,
    // HTML comments, and whitespace — any plain text or <img>/<iframe> prematurely closes <head>.
    const stripped = node.content
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
      .replace(/<(?:link|meta)\b[^>]*\/?>/gi, "")
      .trim();
    return stripped.length === 0;
  }
  return false;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripHtmlComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

/**
 * Detect whether a raw HTML snippet already loads `googletagmanager.com/gtag/js?id=<id>`
 */
export function htmlContainsGtagScript(html: string, id: string): boolean {
  if (!html || !id) return false;
  const activeHtml = stripHtmlComments(html);
  const escaped = escapeRegExp(id);
  const encoded = escapeRegExp(encodeURIComponent(id));
  const pattern = new RegExp(
    `googletagmanager\\.com\\/gtag\\/js\\?[^"'\\s>]*id=(?:${escaped}|${encoded})(?:[&"'\\s>]|$)`,
    "i"
  );
  return pattern.test(activeHtml);
}

/**
 * Detect whether a raw HTML snippet already invokes `gtag('config', '<id>')`
 */
export function htmlContainsGtagConfig(html: string, id: string): boolean {
  if (!html || !id) return false;
  const activeHtml = stripHtmlComments(html);
  const escaped = escapeRegExp(id);
  const pattern = new RegExp(
    `gtag\\s*\\(\\s*['"]config['"]\\s*,\\s*['"]${escaped}['"]`,
    "i"
  );
  return pattern.test(activeHtml);
}

/**
 * Detect whether a raw HTML snippet already loads a given GTM container ID
 */
export function htmlContainsGtmId(html: string, gtmId: string): boolean {
  if (!html || !gtmId) return false;
  const activeHtml = stripHtmlComments(html);
  const escaped = escapeRegExp(gtmId);
  return new RegExp(`['"]${escaped}['"]|id=${escaped}(?:[&"'\\s>]|$)`, "i").test(activeHtml);
}

/**
 * Detect whether a raw HTML snippet already initializes a given Facebook Pixel ID
 */
export function htmlContainsFbPixelId(html: string, pixelId: string): boolean {
  if (!html || !pixelId) return false;
  const activeHtml = stripHtmlComments(html);
  const escaped = escapeRegExp(pixelId);
  return new RegExp(`fbq\\s*\\(\\s*['"]init['"]\\s*,\\s*['"]${escaped}['"]`, "i").test(activeHtml);
}

/**
 * Detect whether a raw HTML snippet already loads a given TikTok Pixel ID
 */
export function htmlContainsTikTokPixelId(html: string, pixelId: string): boolean {
  if (!html || !pixelId) return false;
  const activeHtml = stripHtmlComments(html);
  const escaped = escapeRegExp(pixelId);
  return new RegExp(`ttq\\.load\\s*\\(\\s*['"]${escaped}['"]`, "i").test(activeHtml);
}
