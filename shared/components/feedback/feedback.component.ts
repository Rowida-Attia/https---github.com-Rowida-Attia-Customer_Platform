import { NgClass, NgFor, NgIf } from "@angular/common";
import { Component, Input } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { Colors, Size } from "../../../api/types/details/generic.type";

@Component({
  selector: "app-feedback",
  standalone: true,
  imports: [NgIf, NgClass, TranslateModule, NgFor],
  templateUrl: "./feedback.component.html",
  styleUrl: "./feedback.component.scss",
})
export class FeedbackComponent {
  @Input() icon = "";
  @Input() title = "";
  @Input() missingHours: string = "0";
  @Input() subTitle: string | string[] = "";
  @Input() iconBackgroundColor:
    | "transparent"
    | "primary"
    | "success"
    | "error"
    | "warning"
    | "secondary" = "error";
  @Input() iconColor: Colors | "white" = "error";
  @Input() feedbackBackGroundColor: "white" | "melrose" = "white";
  @Input() titleColor: TextColor | "black" = "error";
  @Input() titleSize: Size = "large";
  @Input() subTitleSize: Size = "medium";
  @Input() iconSize: Size = "large";
  @Input() isNormalWeigth: boolean = true;

  Array = Array
}

export type TextColor =
  | "darkBlue"
  | "primary"
  | "secondary"
  | "tertiary"
  | "success"
  | "error";
