import { CommonModule, NgClass } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";
import { InputTextModule } from "primeng/inputtext";
import { LanguageService } from "../../service/language.service";
import { TypographyComponent } from "../Typography/Typography.component";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-generic-search-bar",
  standalone: true,
  imports: [
    NgClass,
    FormsModule,
    TranslateModule,
    InputTextModule,
    TypographyComponent,
    CommonModule
  ],
  templateUrl: "./generic-search-bar.component.html",
  styleUrl: "./generic-search-bar.component.scss",
})
export class GenericSearchBarComponent {
  @Input() searchPlaceholder: string = "";
  @Input() showSearchList: boolean = false;
  @Input() searchList: any[] = [];
  @Input() customClass: string = "";
  @Output() onSearch = new EventEmitter<string>();
  @Output() onOptionClick = new EventEmitter();

  lang: Language = Language.EN;
  readonly Language = Language;
  searchValue: string = "";

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe((lang) => (this.lang = lang));
  }

  searchValueChange() {
    this.onSearch.emit(this.searchValue);
  }

  navigateToService(routerLink: string) {
    this.onOptionClick.emit(routerLink);
  }
}
