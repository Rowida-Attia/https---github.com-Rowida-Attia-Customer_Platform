import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { Modal, ModalFooter, ModalTone } from '../modal/modal';

@Component({
  selector: 'app-confirm-dialog',
  imports: [Modal, ModalFooter, TranslateModule],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
})
export class ConfirmDialog {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) message!: string;
  @Input() confirmLabel = 'common.delete';
  @Input() busyLabel = 'common.deleting';
  @Input() note = 'common.confirmCannotUndo';
  @Input() tone: ModalTone = 'danger';
  @Input() busy = false;

  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
}
