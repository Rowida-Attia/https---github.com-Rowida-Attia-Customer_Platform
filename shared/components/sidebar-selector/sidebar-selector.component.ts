import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from "@angular/core";
import { TypographyComponent } from "../Typography/Typography.component";
import { LanguageService } from "../../service/language.service";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-sidebar-selector",
  standalone: true,
  imports: [TypographyComponent],
  templateUrl: "./sidebar-selector.component.html",
  styleUrl: "./sidebar-selector.component.scss",
})
export class SidebarSelectorComponent implements OnChanges {
  @Input() categoryIcon: string = "";
  @Input() categoryName: string = "";
  @Input() categoryState: "active" | "inactive" = "inactive";

  @Output() onClick = new EventEmitter();

  selectorColor: "tertiary" | "primary" = "tertiary";
  lang: Language = Language.EN;
    readonly Language = Language;

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe((lang) => (this.lang = lang));
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes["categoryState"]) {
      this.selectorColor =
        this.categoryState === "active" ? "primary" : "tertiary";
    }
  }

  categoryClick() {
    this.onClick.emit();
  }
}
