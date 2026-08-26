/** Lightweight narrative markup ↔ safe HTML for card rich text. */

export const NARRATIVE_COLORS = [
  'blue',
  'cyan',
  'navy',
  'purple',
  'green',
  'orange',
  'danger',
  'muted',
] as const;

export type NarrativeColor = (typeof NARRATIVE_COLORS)[number];

export const NARRATIVE_COLOR_HEX: Record<NarrativeColor, string> = {
  blue: '#f8914f',
  cyan: '#f8914f',
  navy: '#041043',
  purple: '#642a91',
  green: '#459606',
  orange: '#f8914f',
  danger: '#a32011',
  muted: '#3c4b75',
};

const COLOR_SET = new Set<string>(NARRATIVE_COLORS);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colorSpanHtml(key: string, inner: string): string {
  if (!COLOR_SET.has(key)) return inner;
  const hex = NARRATIVE_COLOR_HEX[key as NarrativeColor];
  // Inline style so the color still shows when Angular encapsulation or a
  // parent `strong { color }` rule would otherwise ignore `.rt-c-*` classes.
  return `<span class="rt-c-${key}" style="color: ${hex}">${inner}</span>`;
}

function formatInline(raw: string): string {
  let html = escapeHtml(raw);

  // Named colors: {blue}text{/blue} or {blue}text{/}
  html = html.replace(/\{([a-z]+)\}([\s\S]*?)\{\/\1\}/gi, (_match, name: string, inner: string) => {
    return colorSpanHtml(name.toLowerCase(), inner);
  });
  html = html.replace(/\{([a-z]+)\}([\s\S]*?)\{\/\}/gi, (_match, name: string, inner: string) => {
    return colorSpanHtml(name.toLowerCase(), inner);
  });

  // Bold: **text**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  return html;
}

/**
 * Converts plain narrative text with lightweight markup into HTML.
 * Supports:
 * - `**bold**`
 * - `- bullet` / `* bullet` lines
 * - `{blue}colored text{/}` (named brand colors)
 */
export function formatNarrativeToHtml(source: string): string {
  const text = source.replace(/\r\n/g, '\n');
  if (!text.trim()) return '';

  const lines = text.split('\n');
  const blocks: string[] = [];
  let listItems: string[] = [];

  const flushList = (): void => {
    if (listItems.length === 0) return;
    blocks.push(`<ul>${listItems.join('')}</ul>`);
    listItems = [];
  };

  for (const line of lines) {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      listItems.push(`<li>${formatInline(bullet[1])}</li>`);
      continue;
    }
    if (line.trim() === '') {
      flushList();
      continue;
    }
    flushList();
    blocks.push(`<p>${formatInline(line)}</p>`);
  }
  flushList();

  return blocks.join('');
}

function normalizeHex(color: string): string {
  const value = color.trim().toLowerCase();
  // Comma syntax (legacy) and space syntax (modern css Color 4), optional alpha.
  const rgb = value.match(
    /^rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)(?:\s*[,/]\s*[\d.]+%?)?\s*\)/i,
  );
  if (rgb) {
    const toHex = (n: string) => Number(n).toString(16).padStart(2, '0');
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return value;
}

function colorNameFromValue(color: string | null | undefined, className: string): NarrativeColor | null {
  const fromClass = className.match(/(?:^|\s)rt-c-([a-z]+)(?:\s|$)/i)?.[1]?.toLowerCase();
  if (fromClass && COLOR_SET.has(fromClass)) return fromClass as NarrativeColor;

  if (!color) return null;
  const hex = normalizeHex(color);
  // Legacy sky-blue primary still maps to the blue/cyan narrative token.
  if (hex === '#00b8ff') return 'blue';
  const entry = (Object.entries(NARRATIVE_COLOR_HEX) as [NarrativeColor, string][]).find(
    ([, value]) => value.toLowerCase() === hex,
  );
  return entry?.[0] ?? null;
}

function isBoldStyle(el: HTMLElement): boolean {
  const weight = el.style.fontWeight.trim().toLowerCase();
  if (!weight) return false;
  if (weight === 'bold' || weight === 'bolder') return true;
  const numeric = Number(weight);
  return !Number.isNaN(numeric) && numeric >= 600;
}

/**
 * @param inheritedBold  Whether an ancestor element already applied bold.
 * @param inheritedColor Which named color (if any) an ancestor already applied.
 */
function serializeInline(
  node: Node,
  inheritedBold = false,
  inheritedColor: NarrativeColor | null = null,
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '\n';

  // Bold and color don't always land on separate nested elements: depending on
  // the order the toolbar buttons were clicked, execCommand can merge both onto
  // the SAME tag (e.g. <b style="color: rgb(0,184,255)">text</b>) instead of
  // nesting <span style="color:..."><b>text</b></span>. Checking tag name and
  // inline style independently (rather than one-or-the-other) catches both.
  const isBoldHere = tag === 'strong' || tag === 'b' || isBoldStyle(el);
  const colorHere = colorNameFromValue(el.getAttribute('color') || el.style.color, el.className);

  // Re-selecting already-formatted text (e.g. re-clicking the same color
  // swatch on a sub-range) makes the browser nest a second identical
  // <span>/<strong> inside the first. Only emit a marker the first time a
  // style is introduced — repeating it for descendants that inherit the same
  // style produces unbalanced, un-parseable markup (mismatched {/} pairs).
  const activeBold = inheritedBold || isBoldHere;
  const activeColor = colorHere ?? inheritedColor;

  const inner = Array.from(el.childNodes)
    .map((child) => serializeInline(child, activeBold, activeColor))
    .join('');
  if (!inner) return '';

  let result = inner;
  if (isBoldHere && !inheritedBold) {
    result = `**${result}**`;
  }
  if (colorHere && colorHere !== inheritedColor) {
    result = `{${colorHere}}${result}{/}`;
  }
  return result;
}

function serializeBlocks(root: ParentNode): string {
  const parts: string[] = [];

  const walk = (nodes: NodeListOf<ChildNode> | ChildNode[]): void => {
    for (const node of Array.from(nodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent ?? '').replace(/\u00a0/g, ' ');
        if (text.trim()) parts.push(text);
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;

      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === 'ul' || tag === 'ol') {
        for (const li of Array.from(el.children)) {
          if (li.tagName.toLowerCase() !== 'li') continue;
          const item = serializeInline(li).trim();
          if (item) parts.push(`- ${item}`);
        }
        continue;
      }

      if (tag === 'li') {
        const item = serializeInline(el).trim();
        if (item) parts.push(`- ${item}`);
        continue;
      }

      if (tag === 'p' || tag === 'div') {
        // Nested lists inside a div/p
        const hasBlockList = Array.from(el.children).some((child) =>
          ['ul', 'ol'].includes(child.tagName.toLowerCase()),
        );
        if (hasBlockList) {
          walk(el.childNodes);
          continue;
        }
        // serializeInline keeps color/bold on the block itself (execCommand
        // often paints the <p>, not a child span).
        const line = serializeInline(el).trim();
        if (line) parts.push(line);
        continue;
      }

      if (tag === 'br') {
        parts.push('');
        continue;
      }

      const inline = serializeInline(el).trim();
      if (inline) parts.push(inline);
    }
  };

  walk(root.childNodes);
  return parts
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Convert editor/HTML output back to lightweight narrative markup. */
export function htmlToNarrativeMarkup(html: string): string {
  if (typeof document !== 'undefined') {
    const root = document.createElement('div');
    root.innerHTML = html;
    return serializeBlocks(root);
  }
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
    const root = doc.getElementById('root');
    return root ? serializeBlocks(root) : '';
  }
  return html.replace(/<[^>]+>/g, '').trim();
}

/**
 * Serialize a live contenteditable. Also keeps a color that execCommand
 * sometimes paints onto the editor host (which is not part of innerHTML).
 */
export function elementToNarrativeMarkup(el: HTMLElement): string {
  const inner = serializeBlocks(el);
  const hostColor = colorNameFromValue(el.getAttribute('color') || el.style.color, el.className);
  if (!hostColor || !inner || /\{[a-z]+\}/.test(inner)) return inner;
  return `{${hostColor}}${inner}{/}`;
}

function expandCollapsedRangeToBlock(editor: HTMLElement): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!range.collapsed || !editor.contains(range.commonAncestorContainer)) return;

  let node: Node | null = range.startContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentNode;
  let block = node as HTMLElement | null;
  while (block && block !== editor) {
    const tag = block.tagName?.toLowerCase();
    if (tag === 'p' || tag === 'li' || tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const next = document.createRange();
      next.selectNodeContents(block);
      sel.removeAllRanges();
      sel.addRange(next);
      return;
    }
    block = block.parentElement;
  }

  const next = document.createRange();
  next.selectNodeContents(editor);
  sel.removeAllRanges();
  sel.addRange(next);
}

function wrapRangeWithColor(range: Range, color: NarrativeColor): void {
  const span = document.createElement('span');
  span.className = `rt-c-${color}`;
  span.style.color = NARRATIVE_COLOR_HEX[color];
  try {
    range.surroundContents(span);
  } catch {
    span.appendChild(range.extractContents());
    range.insertNode(span);
  }
  const sel = window.getSelection();
  if (!sel) return;
  const next = document.createRange();
  next.selectNodeContents(span);
  sel.removeAllRanges();
  sel.addRange(next);
}

/**
 * Paint the current selection (or the current paragraph) with a named color.
 * Uses an explicit `rt-c-*` span so Save can round-trip the color; execCommand
 * often only styles the host or next typed character.
 */
export function applyNarrativeColor(editor: HTMLElement, color: NarrativeColor): void {
  editor.focus();
  expandCollapsedRangeToBlock(editor);
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== editor) {
    return;
  }
  wrapRangeWithColor(range, color);
}

/** Wrap selected text (or placeholder) with a marker pair. */
export function wrapWithMarkers(
  value: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
  emptyPlaceholder = 'text',
): { next: string; selectStart: number; selectEnd: number } {
  const selected = value.slice(start, end);
  const inner = selected || emptyPlaceholder;
  const next = value.slice(0, start) + prefix + inner + suffix + value.slice(end);
  const selectStart = start + prefix.length;
  const selectEnd = selectStart + inner.length;
  return { next, selectStart, selectEnd };
}

/** Prefix each selected line with `- `, or insert a bullet at the caret line. */
export function toggleBulletLines(
  value: string,
  start: number,
  end: number,
): { next: string; selectStart: number; selectEnd: number } {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = value.indexOf('\n', end);
  const blockEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const block = value.slice(lineStart, blockEnd);
  const lines = block.split('\n');
  const allBulleted = lines.every((line) => /^\s*[-*]\s+/.test(line) || line.trim() === '');

  const transformed = lines
    .map((line) => {
      if (line.trim() === '') return line;
      if (allBulleted) return line.replace(/^\s*[-*]\s+/, '');
      if (/^\s*[-*]\s+/.test(line)) return line;
      return `- ${line}`;
    })
    .join('\n');

  const next = value.slice(0, lineStart) + transformed + value.slice(blockEnd);
  return {
    next,
    selectStart: lineStart,
    selectEnd: lineStart + transformed.length,
  };
}
