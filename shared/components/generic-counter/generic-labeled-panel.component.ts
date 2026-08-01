import { Component, Input, OnInit } from "@angular/core";
import { TypographyComponent } from "../Typography/Typography.component";
import { NgClass } from "@angular/common";
@Component({
  selector: "app-generic-labeled-panel",
  standalone: true,
  imports: [TypographyComponent, NgClass],
  templateUrl: "./generic-labeled-panel.component.html",
  styleUrl: "./generic-labeled-panel.component.scss",
})
export class GenericLabeledPanelComponent implements OnInit {
  @Input() label: string = "";
  @Input() counts: number = 0;
  @Input() showCounts: boolean = true;
  @Input() icon: string = "";
  @Input() isSmallLabel?: boolean = false;
  @Input() fontSizeType?:
    | "heading3"
    | "heading4"
    | "subHeading3"
    | "subHeading4"
    | "subHeading5"
    | "subHeading6"
    | "text2"
    | "text3" = "subHeading4";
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
    | "disabled";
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
    | "disabled";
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
    | "disabled";
  @Input() backgroundColor?:
    | "white"
    | "melrose"
    | "lightgray"
    | "card"
    | "boxInfo";
  @Input() borderColor?: "active" | "inactive";
  @Input() isIconHasBackground: boolean = false;
  @Input() cardStyle?:
    | "primary"
    | "success"
    | "error"
    | "melrose"
    | "inactive"
    | "info";

  configStyles = {
    primary: {
      labelColor: "tertiary",
      iconColor: "darkblue",
    },
    success: {
      labelColor: "success",
      iconColor: "success",
    },
    error: {
      labelColor: "error",
      iconColor: "error",
    },
    melrose: {
      labelColor: "tertiary",
      iconColor: "darkblue",
    },
    inactive: {
      labelColor: "tertiary",
      iconColor: "darkblue",
    },
    info: {
      labelColor: "white",
      iconColor: "white",
    },
  };

  ngOnInit() {
    if ((!this.labelColor || !this.iconColor) && this.cardStyle) {
      this.labelColor = this.configStyles[this.cardStyle].labelColor as
        | "tertiary"
        | "success"
        | "error"
        | "white";
      this.iconColor = this.configStyles[this.cardStyle].iconColor as
        | "darkblue"
        | "success"
        | "error"
        | "white";
    }
  }
}
