import {
  Component,
  EventEmitter,
  forwardRef,
  Input,
  OnChanges,
  Output,
} from "@angular/core";
import {
  ControlValueAccessor,
  FormGroup,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from "@angular/forms";
import { NgClass } from "@angular/common";
import { TranslateModule } from "@ngx-translate/core";
import { CalendarModule } from "primeng/calendar";
import { FloatLabelModule } from "primeng/floatlabel";

@Component({
  selector: "app-generic-input-time",
  standalone: true,
  imports: [
    ReactiveFormsModule,
    TranslateModule,
    NgClass,
    CalendarModule,
    FormsModule,
    FloatLabelModule,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => GenericInputTimeComponent),
      multi: true,
    },
  ],
  templateUrl: "./generic-input-time.component.html",
  styleUrl: "./generic-input-time.component.scss",
})
export class GenericInputTimeComponent
  implements ControlValueAccessor, OnChanges
{
  @Input() placeholder: string = "00:00";
  @Input() hourFormat: "12" | "24" = "24";
  @Input() isRequired: boolean = false;
  @Input() label: string = "";
  @Input() showIcon: boolean = true;
  @Input() disabled: boolean = false;
  @Input() ignoreDisable: boolean = false;
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() formControlName: string = "";
  @Input() requiredErrorText: string = "";
  @Input() largeCalender: boolean = true;
  @Input() setdefaultvalue: boolean = true;
  @Input() disablePastTime: boolean = false;
  @Output() timeChanged: EventEmitter<Date> = new EventEmitter<Date>();
  @Output() onBlur: EventEmitter<Date> = new EventEmitter<Date>();
  @Output() onFocus: EventEmitter<Date> = new EventEmitter<Date>();
  minTime?: Date;
  value: Date | null = null;

  ngOnChanges(): void {
    if (!this.ignoreDisable) {
      if (this.disabled) {
        this.formGroup.controls[this.formControlName].disable();
      } else {
        this.formGroup.controls[this.formControlName].enable();
      }
    }
  }

  handleChange(event: Date | null): void {
    this.minTime = new Date();
    this.value = event;
    this.onChange(this.value);
    this.timeChanged.emit(this.value as Date);
  }

  onChange: (value: Date | null) => void = () => {};

  onTouched: () => void = () => {};

  writeValue(value: Date | null): void {
    this.value = value;
    this.onChange(this.value);
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  setDefaultTime() {
    const control = this.formGroup.get(this.formControlName);
    if (!control?.value && this.setdefaultvalue) {
      const currentTime = new Date();
      control?.setValue(currentTime);
    }
    this.onBlur.emit(this.formGroup.controls[this.formControlName]?.value);
  }

  setFocuseTime() {
    this.onFocus.emit(this.formGroup.controls[this.formControlName]?.value);
  }
}
