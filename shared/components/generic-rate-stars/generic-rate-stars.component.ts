import { NgClass } from "@angular/common";
import { Component, Input } from "@angular/core";
import { FormGroup, ReactiveFormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";
import { Language } from "../../../enums/language.enum";
import { LanguageService } from "../../service/language.service";

@Component({
  selector: "app-generic-rate-stars",
  standalone: true,
  imports: [ReactiveFormsModule, TranslateModule, NgClass],
  templateUrl: "./generic-rate-stars.component.html",
  styleUrl: "./generic-rate-stars.component.scss",
})
export class GenericRateStarsComponent {
  @Input({ required: true }) formGroup!: FormGroup;
  @Input({ required: true }) formControlName!: string;
  @Input() labelText = "";
  /** When false, no label is rendered (use groupAriaLabelKey for accessibility). */
  @Input() showLabel = true;
  /** Shown as aria-label on the star group when the visible label is hidden. */
  @Input() groupAriaLabelKey = "generic.rate_stars_aria";
  @Input() isRequired = false;
  @Input() isDisabled = false;
  @Input() requiredErrorText = "generic_form_builder.required_feild";
  @Input() rateRangeErrorText = "generic.rate_invalid";

  readonly stars: readonly number[] = [1, 2, 3, 4, 5] as const;
  lang: Language = Language.EN;
  readonly Language = Language;

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe(
      (language) => (this.lang = language),
    );
  }

  get currentValue(): number {
    const raw = this.formGroup.get(this.formControlName)?.value;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  selectStar(value: number): void {
    if (this.isDisabled) {
      return;
    }
    const control = this.formGroup.get(this.formControlName);
    if (!control) {
      return;
    }
    control.setValue(value);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  isFilled(star: number): boolean {
    return this.currentValue >= star;
  }

  get control() {
    return this.formGroup.get(this.formControlName);
  }
}
