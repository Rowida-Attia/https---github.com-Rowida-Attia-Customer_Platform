import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  Component,
  ContentChild,
  DOCUMENT,
  Directive,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject,
} from '@angular/core';

export type ModalSize = 'sm' | 'md' | 'lg';

/**
 * Marks the controls the shell docks in the footer. Put it on the buttons
 * themselves so they land as direct children of the footer row.
 */
@Directive({ selector: '[modalFooter]' })
export class ModalFooter {}

let nextTitleId = 0;

@Component({
  selector: 'app-modal',
  imports: [CdkTrapFocus],
  templateUrl: './modal.html',
  styleUrl: './modal.scss',
})
export class Modal implements OnInit, OnDestroy {
  @Input({ required: true }) title!: string;
  @Input() subtitle: string | null = null;
  /** PrimeIcons class for the header ornament, e.g. `pi-users`. Omit for none. */
  @Input() icon: string | null = null;
  @Input() size: ModalSize = 'md';

  @Output() closed = new EventEmitter<void>();

  @ContentChild(ModalFooter) protected footerAction?: ModalFooter;

  protected readonly titleId = `modal-title-${nextTitleId++}`;

  private readonly document = inject(DOCUMENT);
  private previousOverflow = '';

  ngOnInit(): void {
    this.previousOverflow = this.document.body.style.overflow;
    this.document.body.style.overflow = 'hidden';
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
