import { Component, Input } from "@angular/core";
import { NgClass, NgIf } from "@angular/common";
import { TranslateModule } from "@ngx-translate/core";

@Component({
  selector: "app-currency",
  standalone: true,
  imports: [NgIf, TranslateModule, NgClass],
  templateUrl: "./currency.component.html",
  styleUrl: "./currency.component.scss",
})
export class CurrencyComponent {
  @Input() value: string = "";
  @Input() wrapInParentheses: boolean = false;
  @Input() isRequired: boolean = false;
  @Input() isInline: boolean = true;
  /**
   * Plain-text representation of the currency (e.g. "USD", "SAR").
   * Used as a fallback when `currencyIcon` is not provided.
   */
  @Input() currency: string = "";
  /**
   * FontAwesome class for the currency icon. Defaults to the Saudi Riyal kit
   * icon. Pass an empty string to render the `currency` text instead.
   */
  @Input() currencyIcon: string = "fa-kit fa-riyal";
  @Input() color?:
    | "dark-gray"
    | "primary"
    | "secondary"
    | "tertiary"
    | "darkblue"
    | "white"
    | "light-gray"
    | "black"
    | "success"
    | "warning"
    | "error"
    | "dark-orange"
    | "disabled" = "dark-gray";
}
