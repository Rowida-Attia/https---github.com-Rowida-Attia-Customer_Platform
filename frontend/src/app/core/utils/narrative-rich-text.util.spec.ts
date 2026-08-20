/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import {
  formatNarrativeToHtml,
  htmlToNarrativeMarkup,
  elementToNarrativeMarkup,
  toggleBulletLines,
  wrapWithMarkers,
} from './narrative-rich-text.util';

describe('formatNarrativeToHtml', () => {
  it('renders bold, bullets, and named colors', () => {
    const html = formatNarrativeToHtml('- **Win** with {blue}Nafath{/}\nKeep growing');
    expect(html).toContain('<ul>');
    expect(html).toContain('<span class="rt-c-blue" style="color: #00b8ff">Nafath</span>');
    expect(html).toContain('<p>Keep growing</p>');
  });

  it('escapes HTML before formatting', () => {
    const html = formatNarrativeToHtml('**<script>x</script>**');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('htmlToNarrativeMarkup', () => {
  it('round-trips bullets, bold, and color spans', () => {
    const html =
      '<ul><li><strong>Win</strong> with <span class="rt-c-blue">Nafath</span></li></ul><p>Keep growing</p>';
    expect(htmlToNarrativeMarkup(html)).toBe('- **Win** with {blue}Nafath{/}\nKeep growing');
  });

  it('maps inline color styles back to named colors', () => {
    const html = '<p><span style="color: #00b8ff">Nafath</span></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{blue}Nafath{/}');
  });

  it('recognizes CSS-styled bold spans (styleWithCSS mode), not just <b>/<strong>', () => {
    const html = '<p><span style="font-weight: 700">Win</span></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('**Win**');
  });

  it('keeps both bold and color when a span carries both inline styles', () => {
    const html = '<p><span style="font-weight: bold; color: #00b8ff">Nafath</span></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{blue}**Nafath**{/}');
  });

  it('keeps color when execCommand merges it onto the same <b> tag as bold (bold-then-color click order)', () => {
    const html = '<p><b style="color: rgb(0, 184, 255)">Nafath</b></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{blue}**Nafath**{/}');
  });

  it('keeps color when execCommand paints the paragraph itself', () => {
    const html = '<p style="color: rgb(163, 32, 17)">good</p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{danger}good{/}');
  });

  it('maps modern space-separated rgb() colors', () => {
    const html = '<p><span style="color: rgb(163 32 17)">good</span></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{danger}good{/}');
  });

  it('keeps color on a top-level span with no wrapping paragraph', () => {
    const html = '<span style="color: #a32011">good</span>';
    expect(htmlToNarrativeMarkup(html)).toBe('{danger}good{/}');
  });

  it('collapses a re-applied color into a single balanced marker instead of nesting duplicates', () => {
    // Re-selecting part of already-colored text and clicking the same swatch
    // again makes the browser nest a second identical span inside the first.
    const html =
      '<p><span class="rt-c-danger"><strong><span class="rt-c-danger"> Digital Docum</span>ent</strong></span></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{danger}** Digital Document**{/}');
  });

  it('collapses re-applied bold the same way (nested <strong> inside <strong>)', () => {
    const html = '<p><strong>Win <strong>big</strong> today</strong></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('**Win big today**');
  });

  it('keeps color when execCommand merges it onto the same <strong> tag as bold', () => {
    const html = '<p><strong style="color: rgb(163, 32, 17)">Risk</strong></p>';
    expect(htmlToNarrativeMarkup(html)).toBe('{danger}**Risk**{/}');
  });
});

describe('elementToNarrativeMarkup', () => {
  it('keeps a color painted on the editor host itself', () => {
    const root = document.createElement('div');
    root.className = 'rt-c-danger';
    root.style.color = '#a32011';
    root.innerHTML = '<p>res</p>';
    expect(elementToNarrativeMarkup(root)).toBe('{danger}res{/}');
  });
});

describe('wrapWithMarkers', () => {
  it('wraps a selection', () => {
    const result = wrapWithMarkers('hello world', 6, 11, '**', '**');
    expect(result.next).toBe('hello **world**');
  });
});

describe('toggleBulletLines', () => {
  it('adds and removes bullets', () => {
    const added = toggleBulletLines('one\ntwo', 0, 7);
    expect(added.next).toBe('- one\n- two');
    const removed = toggleBulletLines(added.next, 0, added.next.length);
    expect(removed.next).toBe('one\ntwo');
  });
});
