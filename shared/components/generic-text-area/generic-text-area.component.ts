import { Component, forwardRef, Input, OnChanges, OnInit } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import {
  ControlValueAccessor,
  FormGroup,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  ValidatorFn,
} from "@angular/forms";
import { InputTextareaModule } from "primeng/inputtextarea";
import { NgClass } from "@angular/common";
import { noWhitespaceValidator } from "../../../shared/helpers/form-submit-validator";

@Component({
  selector: "app-generic-text-area",
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => GenericTextAreaComponent),
      multi: true,
    },
  ],
  imports: [TranslateModule, ReactiveFormsModule, InputTextareaModule, NgClass],
  templateUrl: "./generic-text-area.component.html",
  styleUrl: "./generic-text-area.component.scss",
})
export class GenericTextAreaComponent
  implements ControlValueAccessor, OnChanges, OnInit
{
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() formControlName!: string;
  @Input() labelText: string = "";
  @Input() placeholder: string = "";
  @Input() requiredErrorText: string = "";
  @Input() rows: number = 4;
  @Input() isRequired: boolean = false;
  @Input() isDisable: boolean = false;
  @Input() maxLengthErrorText: string =
    "generic_components.textarea_maximum_length";
  @Input() minLengthErrorText: string =
    "generic_components.textarea_minimum_length";

  value: string = "";
  onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  ngOnChanges(): void {
    if (this.isDisable) {
      this.formGroup.controls[this.formControlName].disable();
    } else {
      this.formGroup.controls[this.formControlName].enable();
    }
  }

  ngOnInit(): void {
    if (this.formControlName && this.formGroup) {
      const control = this.formGroup.get(this.formControlName);
      if (control && this.isRequired) {
        const currentValidators: ValidatorFn[] = control.validator
          ? [control.validator]
          : [];
        control.setValidators([...currentValidators, noWhitespaceValidator()]);
        control.updateValueAndValidity();
      }
    }
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  writeValue(value: any): void {
    this.value = value ?? "";
  }
}
