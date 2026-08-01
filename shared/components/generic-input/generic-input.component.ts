import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from "@angular/core";
import {
  AbstractControl,
  ControlValueAccessor,
  FormGroup,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
} from "@angular/forms";
import { NgClass, NgIf } from "@angular/common";
import { TranslateModule } from "@ngx-translate/core";
import { Language } from "../../../enums/language.enum";

import { CurrencyComponent } from "../../../core/components/currency/currency.component";
import { noWhitespaceValidator } from "../../../shared/helpers/form-submit-validator";
import { LanguageService } from "../../service/language.service";
import { TooltipDirective } from "../../directives/tooltip/tooltip.directive";

@Component({
  selector: "app-generic-input",
  standalone: true,
  templateUrl: "./generic-input.component.html",
  styleUrls: ["./generic-input.component.scss"],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: GenericInputComponent,
      multi: true,
    },
  ],
  imports: [
    NgClass,
    NgIf,
    TranslateModule,
    FormsModule,
    ReactiveFormsModule,
    CurrencyComponent,
    TooltipDirective
],
})
export class GenericInputComponent implements ControlValueAccessor, OnChanges {
  @Input() type: "text" | "password" | "number" | "email" = "text";
  @Input() isRequired: boolean = false;
  @Input() isPassword: boolean = false;
  @Input() hasRangeValidator: boolean = false;
  @Input() isDisabled: boolean = false;
  @Input() hasLabel: boolean = true;
  @Input() formControlName!: string;
  @Input() labelText: string = "";
  @Input() ariaDescribedBy: string = "";
  @Input() placeholder: string = "";
  @Input() patternErrorText: string = "";
  @Input() requiredErrorText: string = "";
  @Input() customValidationErrorText: string = "";
  @Input() customValidationName: string = "";
  @Input() isCurrency: boolean = false;
  @Input() wrapCurrencyInParentheses: boolean = true;
  /** Plain-text currency label rendered when `currencyIcon` is not provided (e.g. "USD"). */
  @Input() currency: string = "";
  /** FontAwesome icon class for the currency. Defaults to the Saudi Riyal kit icon. */
  @Input() currencyIcon: string = "fa-kit fa-riyal";
  @Input() minValue: number | null = 0;
  @Input() maxValue: number | null = 0;
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() isKeyup: boolean = false;
  @Output() Change = new EventEmitter<string>();
  @Output() Blur = new EventEmitter<string>();
  @Input() allowZero?: boolean = true;

  lang: Language = Language.EN;
  readonly Language = Language;
  value: string = "";

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe(
      (language) => (this.lang = language),
    );
  }

  ngOnInit() {
    if (this.formControlName && this.formGroup) {
      const control = this.formGroup.get(this.formControlName);
      if (control) {
        const currentValidators = control.validator ? [control.validator] : [];
        const newValidators = [];

        if (this.isRequired) {
          newValidators.push(noWhitespaceValidator());
        }

        newValidators.push(this.zeroNotAllowedValidator());

        if (
          this.type === "number" &&
          this.hasRangeValidator &&
          this.minValue !== null
        ) {
          newValidators.push(
            this.rangeValidator(this.minValue, this.maxValue || 0),
          );
        }

        control.setValidators([...currentValidators, ...newValidators]);
        control.updateValueAndValidity();
      }
    }
  }

  zeroNotAllowedValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      if (!this.allowZero && control.value == "0") {
        return { zeroNotAllowed: true };
      }
      return null;
    };
  }

  ngOnChanges(): void {
    const control = this.formGroup?.controls?.[this.formControlName];
    if (!control) return;

    if (this.isDisabled) {
      control.disable({ emitEvent: false });
    } else {
      control.enable({ emitEvent: false });
    }
  }

  handleBlur() {
    this.onTouched();
    this.trimText();
    this.Blur.emit(this.value);
  }

  onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(value: any): void {
    this.value = value || "";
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

  handleChange(event: any) {
    const inputValue = event.target.value;
    this.value = inputValue;

    this.onChange(inputValue);

    if (
      this.formControlName &&
      this.formGroup?.controls[this.formControlName]
    ) {
      this.formGroup.controls[this.formControlName].setValue(inputValue);
    }

    this.Change.emit(inputValue);

    this.onTouched();
  }

  togglePasswordType() {
    this.type == "text" ? (this.type = "password") : (this.type = "text");
  }

  preventInvalidChars(event: KeyboardEvent): void {
    const invalidChars = ["e", "E", "-", "+", "&"];

    if (invalidChars.includes(event.key)) {
      event.preventDefault();
    }
  }

  rangeValidator(min: number, max: number): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      if (
        control.value !== null &&
        (control.value < min || control.value > max)
      ) {
        return { rangeError: true };
      } else if (min && (!max || min > max)) {
        return { minError: true };
      }
      return null;
    };
  }

  trimText() {
    const control = this.formGroup.controls[this.formControlName];

    if (control && typeof control.value === "string") {
      const trimmedValue = control.value.trim();

      if (trimmedValue !== control.value) {
        control.setValue(trimmedValue, { emitEvent: false });
      }
    }
  }
}
