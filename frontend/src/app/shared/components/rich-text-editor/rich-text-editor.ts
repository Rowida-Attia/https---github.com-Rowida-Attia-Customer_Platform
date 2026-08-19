import { AfterViewInit, Component, ElementRef, Input, ViewChild, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import {
  NARRATIVE_COLOR_HEX,
  formatNarrativeToHtml,
  htmlToNarrativeMarkup,
  type NarrativeColor,
} from '../../../core/utils/narrative-rich-text.util';

/** Toolbar swatches offered here — a compact subset of the full narrative palette. */
const EDITOR_COLORS: NarrativeColor[] = ['navy', 'green', 'orange', 'danger'];

/**
 * Lightweight rich-text field (bold, bullet lists, named colors) that plugs into
 * reactive/template forms like any other control. The value stored on the form
 * control is the same `**bold**` / `- bullet` / `{color}...{/}` markup used by
 * the business entity narrative cards, so it can be rendered later with
 * `formatNarrativeToHtml` wherever it's displayed read-only.
 */
@Component({
  selector: 'app-rich-text-editor',
  imports: [TranslateModule],
  templateUrl: './rich-text-editor.html',
  styleUrl: './rich-text-editor.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RichTextEditor),
      multi: true,
    },
  ],
})
export class RichTextEditor implements ControlValueAccessor, AfterViewInit {
  @Input() id = '';
  @Input() placeholder = '';
  @Input() ariaLabel = '';
  /** Optional helper line shown under the editor (e.g. formatting hint). */
  @Input() hint = '';

  @ViewChild('editorEl') editorEl?: ElementRef<HTMLDivElement>;

  readonly colorOptions = EDITOR_COLORS;

  protected disabled = false;
  private value = '';
  private viewReady = false;
  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.renderValue();
  }

  writeValue(value: string | null): void {
    this.value = value ?? '';
    this.renderValue();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  protected onInput(): void {
    this.emitChange();
  }

  protected onBlur(): void {
    this.onTouched();
  }

  protected formatBold(): void {
    this.runCommand('bold');
  }

  protected formatBullet(): void {
    this.runCommand('insertUnorderedList');
  }

  protected formatColor(color: NarrativeColor): void {
    this.focusEditor();
    this.expandCollapsedColorRange();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, NARRATIVE_COLOR_HEX[color]);
    this.emitChange();
  }

  private runCommand(command: string): void {
    this.focusEditor();
    document.execCommand(command);
    this.emitChange();
  }

  private focusEditor(): void {
    this.editorEl?.nativeElement.focus();
  }

  /** If nothing is selected, color the current paragraph so the swatch is visible. */
  private expandCollapsedColorRange(): void {
    const editor = this.editorEl?.nativeElement;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!range.collapsed || !editor.contains(range.commonAncestorContainer)) return;

    let node: Node | null = range.startContainer;
    if (node.nodeType === Node.TEXT_NODE) node = node.parentNode;
    let el = node as HTMLElement | null;
    while (el && el !== editor) {
      const tag = el.tagName?.toLowerCase();
      if (tag === 'p' || tag === 'li' || tag === 'h1' || tag === 'h2' || tag === 'h3') {
        const next = document.createRange();
        next.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(next);
        return;
      }
      el = el.parentElement;
    }

    const next = document.createRange();
    next.selectNodeContents(editor);
    sel.removeAllRanges();
    sel.addRange(next);
  }

  private renderValue(): void {
    if (!this.viewReady) return;
    const el = this.editorEl?.nativeElement;
    if (!el) return;
    // Re-hydrating while the user is actively typing would blow away the caret;
    // the editor never gets an external value push mid-edit in practice, but
    // guard against it anyway by only skipping when content already matches.
    const html = formatNarrativeToHtml(this.value);
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  private emitChange(): void {
    const html = this.editorEl?.nativeElement.innerHTML ?? '';
    this.value = htmlToNarrativeMarkup(html);
    this.onChange(this.value);
  }
}
