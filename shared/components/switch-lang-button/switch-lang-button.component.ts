import { UpperCasePipe } from "@angular/common";
import { Component, Input } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { Language } from "../../../enums/language.enum";
import { LanguageService } from "../../../core/service/language.service";
import { langBody } from "../../../api/types/generic/lang.type";
import { HttpHeaders } from "@angular/common/http";

@Component({
  selector: "app-switch-lang-button",
  standalone: true,
  imports: [TranslateModule, UpperCasePipe],
  templateUrl: "./switch-lang-button.component.html",
  styleUrl: "./switch-lang-button.component.scss",
})
export class SwitchLangButtonComponent {
  @Input() theme: "dark" | "light" = "dark";
  lang: string = Language.EN;

  constructor(private readonly _languageService: LanguageService) {
    this.lang = localStorage.getItem("lang") ?? Language.EN;
  }

  get togglerText() {
    return this.lang === Language.EN ? Language.AR : Language.EN;
  }

  toggleLang() {
    const isLoggedIn = !!localStorage.getItem("session_token");

    const lang: Language =
      this.lang === Language.EN ? Language.AR : Language.EN;
    let sessionTokenValue = "";
    if (isLoggedIn) {
      sessionTokenValue = JSON.parse(
        localStorage.getItem("session_token") ?? ""
      );
    }

    if (isLoggedIn && sessionTokenValue != "logedIn") {
      const body: langBody = { current_lang: lang };
      const headers = new HttpHeaders({
        formName: "Update language Form",
        moduleName: "Update language",
        pageNoAndName: "switch_language_generic",
        appKey: "ACM",
      });

      this._languageService.changeLangauge(body, headers).subscribe(() => {
        this.updateLanguage(lang);
      });
    } else {
      this.updateLanguage(lang);
    }
  }

  private updateLanguage(newLang: Language) {
    this._languageService.switchLanguage(newLang);
    this.lang = newLang;
  }
}
