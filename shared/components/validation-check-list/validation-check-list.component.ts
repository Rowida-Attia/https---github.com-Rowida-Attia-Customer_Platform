import { animate, keyframes, state, style, transition, trigger } from '@angular/animations';
import { NgClass, NgFor, NgIf } from '@angular/common';
import { Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ValidationRule } from '../../../api/types/details/generic.type';

@Component({
  selector: 'app-validation-check-list',
  standalone: true,
  imports: [NgClass,NgIf,NgFor,TranslateModule],
  templateUrl: './validation-check-list.component.html',
  styleUrl: './validation-check-list.component.scss',
  animations: [
    trigger('iconState', [
      state('pending', style({ transform: 'scale(1)', opacity: 1 })),
      state('valid', style({ transform: 'scale(1)', opacity: 1 })),
      state('invalid', style({ transform: 'scale(1)', opacity: 1 })),

      transition('pending => valid', [
        animate('420ms cubic-bezier(.2,.9,.2,1)', keyframes([
          style({ transform: 'scale(.85) rotate(-15deg)', offset: 0 }),
          style({ transform: 'scale(1.15) rotate(8deg)', offset: 0.6 }),
          style({ transform: 'scale(1)', offset: 1 })
        ]))
      ]),
      transition('pending => invalid', [
        animate('420ms ease', keyframes([
          style({ transform: 'translateX(0)', offset: 0 }),
          style({ transform: 'translateX(-6px)', offset: 0.25 }),
          style({ transform: 'translateX(6px)', offset: 0.5 }),
          style({ transform: 'translateX(0)', offset: 1 })
        ]))
      ]),
      transition('valid <=> invalid', [
        animate('300ms ease')
      ])
    ])
  ]
})
export class ValidationCheckListComponent {
  @Input() rules?: ValidationRule[] = [];
  @Input() headerName: string = 'user_profile.requirements';

  trackByKey(_: number, item: ValidationRule) {
    return item.key;
  }

  stateFor(rule: ValidationRule) {
    if (rule.valid === null) {
      return 'pending';
    } else if (rule.valid) {
      return 'valid';
    } else {
      return 'invalid';
    }
  }
}
