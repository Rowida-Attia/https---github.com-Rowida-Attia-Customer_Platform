import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Modal, ModalFooter, ModalTone } from '../modal/modal';

@Component({
  selector: 'app-confirm-dialog',
  imports: [Modal, ModalFooter],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
})
export class ConfirmDialog {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) message!: string;
  @Input() confirmLabel = 'Delete';
  @Input() busyLabel = 'Deleting…';
  @Input() note = 'This cannot be undone.';
  @Input() tone: ModalTone = 'danger';
  @Input() busy = false;

  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
}
