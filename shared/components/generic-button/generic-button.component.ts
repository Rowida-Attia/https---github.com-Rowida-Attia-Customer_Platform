import { Component, EventEmitter, Input, Output } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { NgClass, NgForOf, NgIf } from "@angular/common";
import { NgClickOutsideDirective } from "ng-click-outside2";
import { Actions } from "../../../api/types/generic/actions.type";
import { Language } from "../../../enums/language.enum";
import { LanguageService } from "../../../core/service/language.service";
import { Colors, Variant } from "../../../api/types/details/generic.type";
@Component({
  selector: "app-generic-button",
  standalone: true,
  imports: [TranslateModule, NgClass, NgIf, NgForOf, NgClickOutsideDirective],
  templateUrl: "./generic-button.component.html",
  styleUrl: "./generic-button.component.scss",
})
export class GenericButtonComponent {
  @Input() variant: Variant = "contained";
  @Input() color: Colors = "primary";
  @Input() disabled: boolean = false;
  @Input() precedingIcon: string = "";
  @Input() followingIcon: string = "";
  @Input() buttonText: string = "";
  @Input() size: "small" | "medium" | "large" = "medium";
  @Input() fullWidth: boolean = false;
  @Input() isMenuButton: boolean = false;
  @Input() isUnderlined: boolean = false;
  @Input() showMenuButtons: boolean = false;
  @Input() menuItems: Actions[] = [];
  @Input() iconButton: boolean = false;
  @Input() ignoreThrottle: boolean = false;
  @Input() allowMultipleClick: boolean = false;
  @Output() buttonClick = new EventEmitter();
  @Output() menuButtonClick = new EventEmitter();
  @Output() emitIsMenuShown = new EventEmitter();
  lang: Language = Language.EN;
  readonly Language = Language;
  isAlreadyCalled: boolean = false;

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe((lang) => {
      this.lang = lang;
    });
  }

  emitButtonClick(event: Event) {
    if (this.isMenuButton) {
      event.stopPropagation();
      this.showMenuButtons = !this.showMenuButtons;
      this.emitIsMenuShown.emit(this.showMenuButtons);
    }
    if (this.ignoreThrottle) {
      this.buttonClick.emit(event);
    } else {
      if (
        this.isAlreadyCalled &&
        !this.isMenuButton &&
        !this.allowMultipleClick
      ) {
        return;
      }
      this.isAlreadyCalled = true;
      this.buttonClick.emit(event);
      setTimeout(() => {
        this.isAlreadyCalled = false;
      }, 1500);
    }
  }

  emitMenuButtonClick(event: Event, item: Actions): void {
    this.buttonClick.emit(event);
    this.menuButtonClick.emit(item);
    this.showMenuButtons = false;
  }
}
