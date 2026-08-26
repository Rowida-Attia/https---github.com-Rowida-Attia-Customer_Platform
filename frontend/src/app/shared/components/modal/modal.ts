import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  AfterViewInit,
  Component,
  ContentChild,
  DOCUMENT,
  Directive,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

export type ModalSize = 'sm' | 'md' | 'lg';
export type ModalTone = 'default' | 'danger';

/** A small icon + text row shown under the subtitle, e.g. contact email/phone. */
export interface ModalSubtitleMetaItem {
  icon: string;
  text: string;
  /** Set to `ltr` for values like phone numbers that must not mirror in RTL locales. */
  dir?: 'ltr' | 'rtl';
  /** Native tooltip (`title`). Prefer `titleKey` when the label is translated. */
  title?: string;
  /** i18n key for the native tooltip; rendered via the translate pipe. */
  titleKey?: string;
  /** When set, the item is rendered as a link (e.g. `mailto:…`). */
  href?: string;
  /** When set, the item is rendered as an in-app route link. */
  routerLink?: string[];
  /** When `copy`, clicking the item copies `text` to the clipboard. */
  action?: 'copy';
}

/**
 * Marks the controls the shell docks in the footer. Put it on the buttons
 * themselves so they land as direct children of the footer row.
 */
@Directive({ selector: '[modalFooter]' })
export class ModalFooter {}

let nextTitleId = 0;

@Component({
  selector: 'app-modal',
  imports: [CdkTrapFocus, RouterLink, TranslateModule],
  templateUrl: './modal.html',
  styleUrl: './modal.scss',
})
export class Modal implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) title!: string;
  /** When set, the title is rendered as a link to this route (e.g. a business entity profile). */
  @Input() titleLink: string[] | null = null;
  @Input() subtitle: string | null = null;
  /** Optional icon + text rows shown under the subtitle, e.g. contact email/phone. */
  @Input() subtitleMeta: ModalSubtitleMetaItem[] | null = null;
  /** PrimeIcons class for the header ornament, e.g. `pi-users`. Omit for none. */
  @Input() icon: string | null = null;
  /** Tints the header icon to match a communication type. */
  @Input() iconTone: 'MEETING' | 'CALL' | 'MESSAGE' | null = null;
  @Input() size: ModalSize = 'md';
  /** `danger` tints the header icon red for destructive confirmations. */
  @Input() tone: ModalTone = 'default';
  /** Grow with content instead of scrolling the body (no inner scrollbar). */
  @Input() fitContent = false;
  /** Raise z-index when this dialog sits on top of another open modal. */
  @Input() stacked = false;
  /** Header X close icon. Off by default — use the footer Cancel/Close button instead. */
  @Input() showClose = false;

  @Output() closed = new EventEmitter<void>();

  @ContentChild(ModalFooter) protected footerAction?: ModalFooter;
  @ViewChild('modalBody') private modalBody?: ElementRef<HTMLElement>;

  protected readonly titleId = `modal-title-${nextTitleId++}`;

  private readonly document = inject(DOCUMENT);
  private previousOverflow = '';

  ngOnInit(): void {
    this.previousOverflow = this.document.body.style.overflow;
    this.document.body.style.overflow = 'hidden';
  }

  ngAfterViewInit(): void {
    // Left alone, the trap captures the close button because it comes first in the
    // DOM. Marking the first field redirects it there, which is the useful landing
    // spot on a form; read-only overlays have no field and keep the default.
    const field = this.modalBody?.nativeElement.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    field?.setAttribute('cdkFocusInitial', '');
  }

  ngOnDestroy(): void {
    this.document.body.style.overflow = this.previousOverflow;
  }

  protected onEscape(event: Event): void {
    // Scoped to this dialog so a nested modal does not close the one behind it.
    event.stopPropagation();
    this.close();
  }

  close(): void {
    this.closed.emit();
  }

  protected async copyMeta(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for environments where the Clipboard API is blocked.
      const input = this.document.createElement('textarea');
      input.value = text;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      this.document.body.appendChild(input);
      input.select();
      this.document.execCommand('copy');
      this.document.body.removeChild(input);
    }
  }
}
