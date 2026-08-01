import {
  AfterViewInit,
  Component,
  EventEmitter,
  forwardRef,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  QueryList,
  SimpleChanges,
  ViewChildren,
} from "@angular/core";
import {
  AbstractControl,
  ControlValueAccessor,
  FormControl,
  FormGroup,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from "@angular/forms";
import { Calendar, CalendarModule } from "primeng/calendar";
import { FloatLabelModule } from "primeng/floatlabel";
import { TranslateModule } from "@ngx-translate/core";
import { NgClass, NgIf } from "@angular/common";
import { LanguageService } from "../../../../core/service/language.service";
import { PrimeNGConfig } from "primeng/api";
import { Subscription } from "rxjs";
import { translateCalendar } from "../../../../shared/helpers/calendarTranslation";
import { Language } from "../../../../enums/language.enum";

@Component({
  selector: "app-single-date-picker",
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SingleDatePickerComponent),
      multi: true,
    },
  ],
  imports: [
    FloatLabelModule,
    CalendarModule,
    FormsModule,
    TranslateModule,
    NgClass,
    NgIf,
    ReactiveFormsModule,
  ],
  templateUrl: "./single-date-picker.component.html",
  styleUrl: "./single-date-picker.component.scss",
})
export class SingleDatePickerComponent
  implements OnInit, OnChanges, OnDestroy, ControlValueAccessor, AfterViewInit
{
  @Input() requiredDate: boolean = true;
  @Input() isDisabled: boolean = false;
  @Input() title: string = "";
  @Input() calenderPlaceHolder: any;
  @Input() singleDateInput?: FormControl | AbstractControl;
  @Input() formControlName: string = "";
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() acceptOldDate: boolean = true;
  @Input() minDate?: Date;
  @Input() maxDate?: Date;
  @Input() requiredErrorText: string = "";
  @Input() customValidationErrorText: string = "";
  @Input() customValidationName: string = "";
  @Input() calenderView: "date" | "month" | "year" = "date";
  @Input() dateFormat: string = "dd/mm/yy";
  @Input() showClear: boolean = false;
  @Output() selectDate: EventEmitter<Date> = new EventEmitter();
  @Output() unSelectYear: EventEmitter<Date> = new EventEmitter();
  @Output() changeDate: EventEmitter<Date> = new EventEmitter();
  @ViewChildren(Calendar) calendarInstances!: QueryList<Calendar>;

  singleDate: Date[] = [];
  lang: Language = Language.EN;
  languageSubscription!: Subscription;
  value: string = "";
  todaysDate: Date = new Date();

  constructor(
    private readonly _languageService: LanguageService,
    private readonly primengConfig: PrimeNGConfig
  ) {
    this.languageSubscription = this._languageService.language.subscribe(
      (language) => {
        this.lang = language;
        translateCalendar(this.primengConfig, this.lang);
        // Ensure the currently selected date text (e.g. month name)
        // is immediately refreshed when the language changes.
        this.refreshDisplayedValue();
      }
    );
  }
  ngAfterViewInit(): void {
    if (this.calenderView == "year") {
      this.calendarInstances.forEach((instance) => {
        let initialBase = new Date().getFullYear() - 20;
        let currentPageBase = initialBase;

        instance.yearPickerValues = function () {
          let years: number[] = [];
          for (let i = 0; i <= 20; i++) {
            years.push(currentPageBase + i);
          }
          return years;
        };

        instance.navForward.bind(instance);
        instance.navForward = function () {
          currentPageBase += 21;
          this.updateUI();
        };

        instance.navBackward.bind(instance);
        instance.navBackward = function () {
          currentPageBase -= 21;
          this.updateUI();
        };
      });

      this.formGroup
        .get(this.formControlName)
        ?.valueChanges.subscribe((val) => {
          if (val === null) {
            this.onClearClicked();
          }
        });
    }
  }

  onClearClicked() {
    this.unSelectYear.emit();
  }

  ngOnInit(): void {
    if (this.singleDateInput) {
      this.singleDateInput?.setValue(this.singleDate[0], { emitEvent: false });
    }
    // Only set default minDate if not provided and acceptOldDate is false
    if (!this.minDate && !this.acceptOldDate) {
      this.minDate = new Date();
    }
    this.updateDisabledState();

    // Set up validation for min and max dates
    this.setupDateValidation();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isDisabled'] && !changes['isDisabled'].firstChange) {
      this.updateDisabledState();
    }
    if (changes['minDate'] || changes['maxDate']) {
      this.setupDateValidation();
    }
  }

  private updateDisabledState(): void {
    const control = this.formGroup.get(this.formControlName);
    if (!control) {
      return;
    }
    if (this.isDisabled) {
      control.disable();
    } else {
      control.enable();
    }
  }

  /**
   * Force the calendar input to re-render its current value so that
   * month names in the input reflect the active language immediately
   * after a language toggle, without requiring user interaction.
   */
  private refreshDisplayedValue(): void {
    if (!this.formGroup || !this.formControlName) {
      return;
    }

    const control = this.formGroup.get(this.formControlName);
    if (!control) {
      return;
    }

    const currentValue = control.value;
    if (currentValue) {
      // Re-assign the same value without emitting events; this forces
      // PrimeNG Calendar to recompute the formatted text using the
      // updated locale/translation settings.
      control.setValue(currentValue, { emitEvent: false });
    }
  }

  private setupDateValidation(): void {
    const control = this.formGroup.get(this.formControlName);
    if (!control) {
      return;
    }

    // Add custom validators for min and max dates
    const validators = [];

    if (this.minDate) {
      validators.push(this.minDateValidator());
    }

    if (this.maxDate) {
      validators.push(this.maxDateValidator());
    }

    if (validators.length > 0) {
      const existingValidators = control.validator ? [control.validator] : [];
      control.setValidators([...existingValidators, ...validators]);
      // Avoid emitting valueChanges here – generic-service-data subscribes to
      // dynamicForm.valueChanges and re-runs applyDateRangeRules, which creates
      // new Date objects for minDate/maxDate. That re-fires this ngOnChanges,
      // creating an infinite re-render loop on the PrimeNG calendar that
      // freezes day-cell click handlers.
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  private minDateValidator(): (control: AbstractControl) => { [key: string]: any } | null {
    return (control: AbstractControl): { [key: string]: any } | null => {
      if (!control.value || !this.minDate) {
        return null;
      }

      const selectedDate = new Date(control.value);
      const minDate = new Date(this.minDate);

      // Compare dates only (ignore time)
      const selectedDateOnly = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
      const minDateOnly = new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate());

      if (selectedDateOnly < minDateOnly) {
        return { minDate: { minDate: this.minDate, actualDate: control.value } };
      }

      return null;
    };
  }

  private maxDateValidator(): (control: AbstractControl) => { [key: string]: any } | null {
    return (control: AbstractControl): { [key: string]: any } | null => {
      if (!control.value || !this.maxDate) {
        return null;
      }

      const selectedDate = new Date(control.value);
      const maxDate = new Date(this.maxDate);

      // Compare dates only (ignore time)
      const selectedDateOnly = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
      const maxDateOnly = new Date(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());

      if (selectedDateOnly > maxDateOnly) {
        return { maxDate: { maxDate: this.maxDate, actualDate: control.value } };
      }

      return null;
    };
  }

  onChangeDate(event: Date) {
    this.selectDate.emit(event);
    // Trigger validation after date selection
    const control = this.formGroup.get(this.formControlName);
    if (control) {
      control.updateValueAndValidity();
    }
  }

  getControl(): AbstractControl | null {
    return this.formGroup.get(this.formControlName);
  }

  hasError(errorName: string): boolean {
    const control = this.getControl();
    return control ? control.hasError(errorName) : false;
  }

  getError(errorName: string): any {
    const control = this.getControl();
    return control ? control.getError(errorName) : null;
  }

  getErrorMessage(): string | null {
    const control = this.getControl();
    if (!control?.errors || !control.touched) {
      return null;
    }

    // Check for required error first (highest priority)
    if (control.hasError('required')) {
      return this.requiredErrorText;
    }

    // Check for custom validation error
    if (this.customValidationName && control.hasError(this.customValidationName)) {
      return this.customValidationErrorText;
    }

    // Check for minDate validation error
    if (control.hasError('minDate')) {
      return 'generic_components.date_before_min';
    }

    // Check for maxDate validation error
    if (control.hasError('maxDate')) {
      return 'generic_components.date_after_max';
    }

    // Check for specific validation errors from date validators
    // These validators return errors in format: { errorName: { message: '...' } }

    const flightDateRangeError = control.getError('flightDateRange');
    if (flightDateRangeError && typeof flightDateRangeError === 'object' && 'message' in flightDateRangeError) {
      return flightDateRangeError.message || null;
    }

    const businessDateRangeError = control.getError('businessDateRange');
    if (businessDateRangeError && typeof businessDateRangeError === 'object' && 'message' in businessDateRangeError) {
      return businessDateRangeError.message || null;
    }

    const businessStartBeforeFlightError = control.getError('businessStartBeforeFlight');
    if (businessStartBeforeFlightError && typeof businessStartBeforeFlightError === 'object' && 'message' in businessStartBeforeFlightError) {
      return businessStartBeforeFlightError.message || null;
    }

    const businessEndAfterFlightError = control.getError('businessEndAfterFlight');
    if (businessEndAfterFlightError && typeof businessEndAfterFlightError === 'object' && 'message' in businessEndAfterFlightError) {
      return businessEndAfterFlightError.message || null;
    }

    // Return first error message if available (fallback for any other error types)
    const errors = control.errors;
    if (errors) {
      const errorKeys = Object.keys(errors);
      if (errorKeys.length > 0) {
        const firstError = errors[errorKeys[0]];
        if (firstError && typeof firstError === 'object' && 'message' in firstError) {
          return firstError.message;
        }
      }
    }

    return null;
  }

  isControlInvalid(): boolean {
    const control = this.getControl();
    return control ? (control.invalid && control.touched) : false;
  }

  setDisabledState?(isDisabled: boolean): void {}

  registerOnChange(fn: any): void {}

  registerOnTouched(fn: any): void {}

  writeValue(obj: any): void {}

  ngOnDestroy(): void {
    if (this.languageSubscription) {
      this.languageSubscription.unsubscribe();
    }
  }
}
