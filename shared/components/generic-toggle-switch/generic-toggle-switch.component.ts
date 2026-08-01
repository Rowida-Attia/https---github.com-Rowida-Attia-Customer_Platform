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
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from "@angular/forms";
import { NgClass } from "@angular/common";

@Component({
  selector: "app-generic-toggle-switch",
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => GenericToggleSwitchComponent),
      multi: true,
    },
  ],
  standalone: true,
  imports: [ReactiveFormsModule, NgClass],
  templateUrl: "./generic-toggle-switch.component.html",
  styleUrls: ["./generic-toggle-switch.component.scss"],
})
export class GenericToggleSwitchComponent implements ControlValueAccessor, OnChanges {
  @Input() inputFormGroup!: FormGroup;
  @Input() formControlName!: string;
  @Input() isDisabled: boolean = false;
  @Output() changeEmitter = new EventEmitter<boolean>();

  isChecked = false;

  private onChange: any = () => { };
  private onTouched: any = () => { };

  ngOnChanges(): void {
    const control = this.inputFormGroup.controls[this.formControlName];

    if (this.isDisabled) {
      control.disable({ emitEvent: false });
    } else {
      control.enable({ emitEvent: false });
    }
  }

  onCheckboxChange(event: Event): void {
    this.isChecked = (event.target as HTMLInputElement).checked;

    this.onChange(this.isChecked);
    this.changeEmitter.emit(this.isChecked);
  }

  writeValue(value: any): void {
    this.isChecked = value;
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
  }
}
