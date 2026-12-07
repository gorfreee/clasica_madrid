/** Shorten plain text at a word boundary when possible. */
export function compactText(value: string, limit: number): string {
  const text = value.trim().replace(/\s+/g, ' ');
  if (text.length <= limit) return text;
  if (limit <= 1) return '…';
  const prefix = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/u, '');
  const boundary = prefix.lastIndexOf(' ');
  return `${(boundary > limit / 2 ? prefix.slice(0, boundary) : prefix).trimEnd()}…`;
}

/** Close a metadata fragment without stacking a full stop and an ellipsis. */
export function metadataSentence(value: string): string {
  const text = value.trim().replace(/[.,;:!?]+\s*…$/u, '…');
  if (!text) return '';
  return /[.!?…]$/u.test(text) ? text : `${text}.`;
}
