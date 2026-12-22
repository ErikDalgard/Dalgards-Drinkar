const FORMATTED_PARTS = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)/g;

function safeLinkHref(value) {
  const href = value.trim();
  if (/^\/(?!\/)/.test(href) || href.startsWith("#")) return { href, external: false };
  try {
    const url = new URL(href);
    if (url.protocol === "http:" || url.protocol === "https:") return { href: url.href, external: true };
  } catch { /* Invalid URLs remain ordinary text. */ }
  return null;
}

export function appendFormattedText(container, text) {
  const source = String(text ?? "");
  let cursor = 0;
  FORMATTED_PARTS.lastIndex = 0;
  for (const match of source.matchAll(FORMATTED_PARTS)) {
    const index = match.index ?? 0;
    if (index > cursor) container.appendChild(container.ownerDocument.createTextNode(source.slice(cursor, index)));
    if (match[3] !== undefined) {
      const link = safeLinkHref(match[4]);
      if (!link) {
        container.appendChild(container.ownerDocument.createTextNode(match[0]));
      } else {
        const anchor = container.ownerDocument.createElement("a");
        anchor.href = link.href;
        anchor.textContent = match[3];
        if (link.external) {
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
        }
        container.appendChild(anchor);
      }
    } else {
      const element = container.ownerDocument.createElement(match[1] !== undefined ? "strong" : "em");
      appendFormattedText(element, match[1] ?? match[2]);
      container.appendChild(element);
    }
    cursor = index + match[0].length;
  }
  if (cursor < source.length) container.appendChild(container.ownerDocument.createTextNode(source.slice(cursor)));
}

export function serializeFormattedText(container) {
  function serialize(node) {
    if (node.nodeType === 3) return node.nodeValue ?? "";
    if (node.nodeType !== 1) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return "\n";
    const children = [...node.childNodes].map(serialize).join("");
    if (tag === "strong" || tag === "b") return `**${children}**`;
    if (tag === "em" || tag === "i") return `*${children}*`;
    if (tag === "a") return `[${children}](${node.getAttribute("href") ?? ""})`;
    if (tag === "div" || tag === "p") return `\n${children}`;
    return children;
  }
  return [...container.childNodes].map(serialize).join("").replace(/\n{3,}/g, "\n\n").trim();
}
