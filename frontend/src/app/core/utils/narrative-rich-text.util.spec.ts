/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import {
  formatNarrativeToHtml,
  htmlToNarrativeMarkup,
  toggleBulletLines,
  wrapWithMarkers,
} from './narrative-rich-text.util';

describe('formatNarrativeToHtml', () => {
  it('renders bold, bullets, and named colors', () => {
    const html = formatNarrativeToHtml('- **Win** with {blue}Nafath{/}\nKeep growing');
    expect(html).toContain('<ul>');
    expect(html).toContain('<li><strong>Win</strong> with <span class="rt-c-blue">Nafath</span></li>');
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
