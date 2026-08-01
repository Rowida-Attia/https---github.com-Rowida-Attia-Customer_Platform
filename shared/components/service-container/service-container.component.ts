import { Component, EventEmitter, Input, Output } from "@angular/core";
import { TypographyComponent } from "../Typography/Typography.component";
import { LanguageService } from "../../service/language.service";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-service-container",
  standalone: true,
  imports: [TypographyComponent],
  templateUrl: "./service-container.component.html",
  styleUrl: "./service-container.component.scss",
})
export class ServiceContainerComponent {
  @Input() serviceName: string = "";
  @Input() serviceDescription?: string = "";

  @Output() onClick = new EventEmitter();

  lang: Language = Language.EN;
  readonly Language = Language;

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe((lang) => (this.lang = lang));
  }

  serviceClick() {
    this.onClick.emit();
  }
}
