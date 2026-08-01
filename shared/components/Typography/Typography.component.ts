import { Component, Input } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { CommonModule } from "@angular/common";
@Component({
  selector: "app-Typography",
  standalone: true,
  imports: [TranslateModule, CommonModule],
  templateUrl: "./Typography.component.html",
  styleUrl: "./Typography.component.scss",
})
export class TypographyComponent {
  @Input() fontWeight?: "bold" | "regular" | "light" | "medium" | "black" =
    "medium";
  @Input() fontSizeType?:
    | "heading3"
    | "heading4"
    | "subHeading3"
    | "subHeading4"
    | "subHeading5"
    | "subHeading6"
    | "text2"
    | "text3" = "subHeading6";
  @Input() textAlig?: "center" | "right" | "left" = "left";
  @Input() fullWidth: boolean = false;
  @Input() label?: string;
  @Input() iconClass?: string;
  @Input() isIconHasBackground: boolean = false;
  @Input() fontStyle?: "normal" | "italic" | "oblique" = "normal";
  @Input() textDecoration?: "none" | "underline" = "none";
  @Input() caption: string | undefined | null | number;
  @Input() specialText?: string = "";
  @Input() precedingSpecialText?: string = "";
  @Input() followingSpecialText?: string = "";
  @Input() isWrappedWithBrackets?: boolean = false;
  @Input() labelColor?:
    | "primary"
    | "secondary"
    | "tertiary"
    | "darkblue"
    | "white"
    | "light-gray"
    | "dark-gray"
    | "black"
    | "success"
    | "warning"
    | "error"
    | "dark-orange"
    | "disabled" = "tertiary";

  @Input() precolor?:
    | "primary"
    | "secondary"
    | "tertiary"
    | "darkblue"
    | "white"
    | "light-gray"
    | "dark-gray"
    | "black"
    | "success"
    | "warning"
    | "error"
    | "dark-orange"
    | "disabled" = "tertiary";

  @Input() iconPosition?: "before" | "after";
  @Input() iconColor?:
    | "primary"
    | "secondary"
    | "tertiary"
    | "darkblue"
    | "white"
    | "light-gray"
    | "dark-gray"
    | "black"
    | "success"
    | "warning"
    | "error"
    | "dark-orange"
    | "disabled" = this.labelColor;

  @Input() iconBackgroundColor?:
    | "primary"
    | "secondary"
    | "tertiary"
    | "darkblue"
    | "white"
    | "light-gray"
    | "dark-gray"
    | "black"
    | "success"
    | "warning"
    | "error"
    | "dark-orange"
    | "disabled" = this.labelColor;

  constructor() {}
}
