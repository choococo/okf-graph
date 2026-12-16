const BLOCKED_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "meta",
  "base",
  "link",
  "svg",
  "math",
  "template",
]);

const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction"]);

export function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isSafeUrl(raw: string): boolean {
  const cleaned = Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code > 0x20 && code !== 0x7f;
    })
    .join("")
    .toLowerCase();
  if (!cleaned) return true;
  if (
    cleaned.startsWith("#") ||
    cleaned.startsWith("/") ||
    cleaned.startsWith("./") ||
    cleaned.startsWith("../")
  ) {
    return true;
  }
  return (
    cleaned.startsWith("http://") || cleaned.startsWith("https://") || cleaned.startsWith("mailto:")
  );
}

function sanitizeViaRegexFallback(html: string): string {
  let out = html;
  for (const tag of BLOCKED_TAGS) {
    const paired = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi");
    const single = new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi");
    out = out.replace(paired, "").replace(single, "");
  }
  out = out.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(
    /\s+(href|src|xlink:href|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, attr: string, dq?: string, sq?: string) => {
      const val = dq ?? sq ?? "";
      return isSafeUrl(val) ? ` ${attr}="${escapeHtmlAttr(val)}"` : "";
    }
  );
  return out;
}

/**
 * Sanitize rendered Markdown HTML before passing to `v-html`.
 * Uses DOMParser in browsers (inert document, zero script execution) with a strict fallback in Node.
 */
export function sanitizeHtml(rawHtml: string): string {
  if (!rawHtml) return "";
  if (typeof DOMParser === "undefined") {
    return sanitizeViaRegexFallback(rawHtml);
  }

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const walk = (root: Element): void => {
    for (const child of Array.from(root.children)) {
      const tag = child.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        child.remove();
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "srcdoc") {
          child.removeAttribute(attr.name);
          continue;
        }
        if (URL_ATTRS.has(name) && !isSafeUrl(attr.value)) {
          child.removeAttribute(attr.name);
          continue;
        }
      }
      if (tag === "a") {
        const href = child.getAttribute("href") ?? "";
        if (href.startsWith("http://") || href.startsWith("https://")) {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
      }
      walk(child);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
