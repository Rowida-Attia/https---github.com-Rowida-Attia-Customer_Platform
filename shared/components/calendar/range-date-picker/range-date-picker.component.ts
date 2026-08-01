import {
  Component,
  EventEmitter,
  forwardRef,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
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
import { CalendarModule } from "primeng/calendar";
import { FloatLabelModule } from "primeng/floatlabel";
import { TranslateModule, TranslateService } from "@ngx-translate/core";
import { DatePipe, NgClass } from "@angular/common";
import { Calendar } from "../../../../api/types/time-and-leave-services/leave-type-and-balance.type";
import { LanguageService } from "../../../../core/service/language.service";
import { PrimeNGConfig } from "primeng/api";
import { Subscription } from "rxjs";
import { translateCalendar } from "../../../../shared/helpers/calendarTranslation";
import { Language } from "../../../../enums/language.enum";

@Component({
  selector: "app-range-date-picker",
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RangeDatePickerComponent),
      multi: true,
    },
  ],
  imports: [
    FloatLabelModule,
    CalendarModule,
    TranslateModule,
    FormsModule,
    NgClass,
    DatePipe,
    ReactiveFormsModule,
  ],
  templateUrl: "./range-date-picker.component.html",
  styleUrl: "./range-date-picker.component.scss",
})
export class RangeDatePickerComponent
  implements OnDestroy, ControlValueAccessor, OnInit, OnChanges
{
  @Input() requiredDate: boolean = true;
  @Input() title: string = "";
  @Input() calenderPlaceHolder: any;
  @Input() isCalenderTravel: boolean = false;
  @Input() calender: Calendar[] = [];
  @Input() skipDays: boolean = false;
  @Input() view: "date" | "month" | "year" = "date";
  @Input() dateFormat = "dd/mm/yy";
  @Input() formControlName: string = "";
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() requiredErrorText: string = "";
  @Input() customValidationErrorText: string = "";
  @Input() customValidationName: string = "";
  @Input() patternErrorText: string = "";
  @Input() futureDate: boolean = true;
  @Input() previousYear: boolean = true;
  @Input() previousDays: boolean = false;
  @Input() showClear: boolean = false;
  @Input() customValidator?: ValidatorFn;
  @Input() minDays?: Date;
  @Input() showIcon: boolean = false;
  @Input() datePipe: string = "d MMM";
  @Input() availableFutureMonths: number = 0;
  @Input() allowNextYear: boolean = true;
  @Input() allowSameyearPast: boolean = true;
  @Input() consecutiveLeave: boolean = true;
  @Input() countAllDays: boolean = false; // When true, count all days including weekends and holidays
  @Output() changeDate: EventEmitter<Date> = new EventEmitter();
  @Output() durationDays: EventEmitter<number> = new EventEmitter();
  @Output() selectDate: EventEmitter<Date> = new EventEmitter();
  todaysDate = new Date();
  languageSubscription!: Subscription;
  lang: Language = Language.EN;
  selectedDate: Date[] = [];
  value: string = "";
  minSelectableDate: Date = new Date(new Date().getFullYear(), 0, 1);
  currentYearPastDates: Date[] = [];
  private readonly emptyDates: Date[] = [];
  /** Holidays parsed from `calender` (status === "Public Holiday"), set unselectable in p-calendar. */
  private publicHolidayDates: Date[] = [];
  /** Cached merged disabled-dates list (past dates + holidays). Stable reference for PrimeNG. */
  private mergedDisabledDates: Date[] = [];

  constructor(
    private readonly _languageService: LanguageService,
    private readonly primengConfig: PrimeNGConfig,
    private readonly _translate: TranslateService
  ) {
    this.languageSubscription = this._languageService.language.subscribe(
      (language) => {
        this.lang = language;
        translateCalendar(this.primengConfig, this.lang);
      }
    );
  }

  /**
   * Calculate the minimum selectable date based on flags
   */
  get calculatedMinDate(): Date | null {
    // previousYear=true: allow navigation to previous years (minDate=null)
    // allowSameyearPast restriction handled via disabledDates
    if (this.previousYear) {
      return null;
    }
    
    // previousYear=false: restrict navigation to current year only
    if (this.previousDays && this.minDays) {
      return this.minDays;
    }
    
    // allowSameyearPast=false: only allow today onwards
    // allowSameyearPast=true: allow from start of current year
    return this.allowSameyearPast ? this.minSelectableDate : this.todaysDate;
  }

  /**
   * Disabled dates passed to p-calendar.
   * Always includes parsed Public Holiday dates from `calender`; additionally includes
   * current-year past dates when `previousYear=true && allowSameyearPast=false`.
   * Returns a cached, stable reference (see `rebuildDisabledDates`) so PrimeNG doesn't
   * re-process the array on every change-detection cycle.
   */
  get disabledDates(): Date[] {
    return this.mergedDisabledDates;
  }

  /**
   * Calculate the maximum selectable date based on flags
   */
  get calculatedMaxDate(): Date | null {
    // If futureDate is false, max is today
    if (!this.futureDate) {
      return this.todaysDate;
    }
    
    // If allowNextYear is false, max is end of current year
    if (!this.allowNextYear) {
      return new Date(new Date().getFullYear(), 11, 31);
    }
    
    // Allow all future dates
    return null;
  }

  private formatDate(date: any): string {
    const year = date.year;
    const month = ("0" + (date.month + 1)).slice(-2);
    const day = ("0" + date.day).slice(-2);
    return `${year}-${month}-${day}`;
  }

  /**
   * Pre-calculate current year past dates (Jan 1 to yesterday)
   * Used by disabledDates when previousYear=true && allowSameyearPast=false
   */
  private initCurrentYearPastDates(): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentYear = today.getFullYear();
    const dates: Date[] = [];
    
    let currentDate = new Date(currentYear, 0, 1);
    while (currentDate < today) {
      dates.push(new Date(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    this.currentYearPastDates = dates;
  }

  /**
   * Parse Public Holiday entries from `calender` into local-midnight Date objects.
   * Parsed manually (not `new Date("yyyy-mm-dd")`) to avoid the UTC interpretation
   * that can shift the day by -1 in non-UTC timezones.
   */
  private computePublicHolidayDates(): void {
    if (!this.calender || this.calender.length === 0) {
      this.publicHolidayDates = [];
      return;
    }
    const dates: Date[] = [];
    for (const item of this.calender) {
      if (item?.status !== "Public Holiday" || !item.day) continue;
      const parts = item.day.split("-");
      if (parts.length !== 3) continue;
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      if (isNaN(year) || isNaN(month) || isNaN(day)) continue;
      const d = new Date(year, month, day);
      d.setHours(0, 0, 0, 0);
      dates.push(d);
    }
    this.publicHolidayDates = dates;
  }

  /** Rebuild the cached `mergedDisabledDates` so the getter can return a stable reference. */
  private rebuildDisabledDates(): void {
    const includePast = this.previousYear && !this.allowSameyearPast;
    if (!includePast && this.publicHolidayDates.length === 0) {
      this.mergedDisabledDates = this.emptyDates;
      return;
    }
    if (includePast && this.publicHolidayDates.length === 0) {
      this.mergedDisabledDates = this.currentYearPastDates;
      return;
    }
    this.mergedDisabledDates = includePast
      ? [...this.currentYearPastDates, ...this.publicHolidayDates]
      : [...this.publicHolidayDates];
  }

  ngOnInit(): void {
    // Pre-calculate current year past dates for allowSameyearPast
    this.initCurrentYearPastDates();
    this.computePublicHolidayDates();
    this.rebuildDisabledDates();
    
    const control = this.formGroup.get(this.formControlName);

    if (control) {
      const validators: ValidatorFn[] = [];

      if (this.customValidator) {
        validators.push(this.customValidator);
      }
      if (this.requiredDate) {
        validators.push(this.rangeRequiredValidator());
      }
      // Add consecutive leave validator
      validators.push(this.consecutiveLeaveValidator());

      control.setValidators(validators);
      control.updateValueAndValidity();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["calender"]) {
      this.computePublicHolidayDates();
      this.rebuildDisabledDates();
      return;
    }
    if (changes["previousYear"] || changes["allowSameyearPast"]) {
      this.rebuildDisabledDates();
    }
  }

  rangeRequiredValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;

      if (!value || value.length === 0) {
        return { rangeRequired: true };
      }

      if (value.length === 1 || !value[0] || !value[1]) {
        return { rangeRequired: true };
      }

      return null;
    };
  }

  /**
   * Validator for consecutive leave rule
   * When consecutiveLeave is false, only single day selection is allowed
   */
  consecutiveLeaveValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      // If consecutive leave is allowed, no validation needed
      if (this.consecutiveLeave) {
        return null;
      }

      const value = control.value;
      if (!value || value.length < 2 || !value[0] || !value[1]) {
        return null;
      }

      const startDate = new Date(value[0]);
      const endDate = new Date(value[1]);
      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(0, 0, 0, 0);

      // Check if start and end dates are different - not allowed when consecutive_leave = false
      if (startDate.getTime() !== endDate.getTime()) {
        return { singleDayOnly: true };
      }

      return null;
    };
  }

  monthsValidator(startDate: Date, endDate: Date): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      if (!startDate || !endDate) return null;

      const start = new Date(startDate);
      const end = new Date(endDate);

      const diffMonths =
        (end.getFullYear() - start.getFullYear()) * 12 +
        (end.getMonth() - start.getMonth());

      if (diffMonths === this.availableFutureMonths - 1) {
        return null;
      }

      return {
        monthsMismatch: {
          expected: this.availableFutureMonths,
          actual: diffMonths,
        },
      };
    };
  }

  writeValue(value: string): void {
    this.value = value ?? "";
  }

  registerOnChange(fn: any): void {}
  registerOnTouched(fn: any): void {}
  setDisabledState?(isDisabled: boolean): void {}

  getStatus(date: any): string {
    const dateString = this.formatDate(date);
    const dateObj = new Date(date.year, date.month, date.day);
    
    // Get number of day (0 = Sunday, 1 = Monday, ..., 5 = Friday, 6 = Saturday)
    // Only show vacation style if countAllDays is false
    const dayOfWeek = dateObj.getDay();
    if (!this.countAllDays && (dayOfWeek === 5 || dayOfWeek === 6)) {
      return "vacation";
    }
    const calendarDay = this.calender.find((cal) => cal.day === dateString);

    switch (calendarDay?.status) {
      case "Public Holiday":
        return "vacation common-style";
      case "Pending":
        return "pending common-style";
      case "Rejected":
        return "rejected common-style";
      case "Oncall":
        return "oncall common-style";
      case "Approved Request":
        return "approved p-disabled common-style";
      default:
        return "";
    }
  }


  calculateDuration(event: any) {
    this.selectDate.emit(event);
    const selected = new Date(event.setHours(0, 0, 0, 0));
    
    // For single day selection (consecutive_leave = false)
    if (!this.consecutiveLeave) {
      this.selectedDate = [selected, selected];
      this.durationDays.emit(1);
      return;
    }
    
    if (this.selectedDate.length === 0 || selected >= this.selectedDate[0]) {
      this.selectedDate.push(selected);
    } else {
      this.selectedDate = [selected];
    }

    if (this.selectedDate.length === 2) {
      const startDate = this.selectedDate[0];
      const endDate = this.selectedDate[1];

      let control = this.formGroup.get(this.formControlName);
      if (this.availableFutureMonths != 0 && control?.value != null) {
        this.formGroup.controls[this.formControlName].setValidators(
          this.monthsValidator(startDate, endDate)
        );
        this.formGroup.controls[this.formControlName].updateValueAndValidity();
      }

      let currentDay = new Date(startDate.getTime());
      let durationDays = 0;

      while (currentDay <= endDate) {
        // If countAllDays is true, count every day (for condolence leave)
        if (this.countAllDays) {
          durationDays++;
        } else {
          const dayOfWeek = currentDay.getDay();
          const stringDate =
            currentDay.getFullYear() +
            "-" +
            ("0" + (currentDay.getMonth() + 1)).slice(-2) +
            "-" +
            ("0" + currentDay.getDate()).slice(-2);

          const calendarDay = this.calender.find((cal) => cal.day === stringDate);
          this.skipDays =
            calendarDay?.status == "Public Holiday" ||
            calendarDay?.status == "Pending" ||
            calendarDay?.status == "Oncall" ||
            calendarDay?.status == "Approved Request";

          if (!(dayOfWeek == 5 || dayOfWeek == 6 || this.skipDays)) {
            durationDays++;
          }
        }

        currentDay.setDate(currentDay.getDate() + 1);
      }
      this.selectedDate = [];
      this.durationDays.emit(durationDays);
    } else {
      this.durationDays.emit(0);
    }
  }

  ngOnDestroy(): void {
    if (this.languageSubscription) {
      this.languageSubscription.unsubscribe();
    }
  }
}
