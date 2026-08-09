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
import { TranslateModule } from '@ngx-translate/core';

export type ModalSize = 'sm' | 'md' | 'lg';
export type ModalTone = 'default' | 'danger';

/**
 * Marks the controls the shell docks in the footer. Put it on the buttons
 * themselves so they land as direct children of the footer row.
 */
@Directive({ selector: '[modalFooter]' })
export class ModalFooter {}

let nextTitleId = 0;

@Component({
  selector: 'app-modal',
  imports: [CdkTrapFocus, TranslateModule],
  templateUrl: './modal.html',
  styleUrl: './modal.scss',
})
export class Modal implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) title!: string;
  @Input() subtitle: string | null = null;
  /** PrimeIcons class for the header ornament, e.g. `pi-users`. Omit for none. */
  @Input() icon: string | null = null;
  @Input() size: ModalSize = 'md';
  /** `danger` tints the header icon red for destructive confirmations. */
  @Input() tone: ModalTone = 'default';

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
}
