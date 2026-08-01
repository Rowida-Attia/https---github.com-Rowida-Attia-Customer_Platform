import { NgClass, NgIf } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { LanguageService } from "../../service/language.service";
import { LoadingService } from "../../service/loading.service";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-accordion",
  standalone: true,
  imports: [NgIf, NgClass],
  templateUrl: "./accordion.component.html",
  styleUrl: "./accordion.component.scss",
})
export class AccordionComponent {
  @Input() isExpanded: boolean = false;
  @Input() alwaysShowHeaders: boolean = false;
  @Input() isCutomizable: boolean = false;
  @Input() expandingIcon: string = "fa-solid fa-chevron-right";
  @Input() expandingIconAr: string = "fa-solid fa-chevron-left";
  @Input() collapsingIcon: string = "fa-solid fa-chevron-up";
  @Input() accordionContainerBorderColor: "error" | "default" = "default";
  @Output() accordionClick = new EventEmitter<any>();
  lang: Language = Language.EN;
  readonly Language = Language;

  constructor(
    private readonly _languageService: LanguageService,
    private readonly _loadingService: LoadingService
  ) {
    this._languageService.language.subscribe((language) => {
      this.lang = language;
    });
  }

  toggleAccordionExpanded(event: any) {
    this.isExpanded = !this.isExpanded;
    if (this.isExpanded) {
      this.accordionClick.emit(event);
    }
  }
}
