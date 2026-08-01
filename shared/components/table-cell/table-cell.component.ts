import { NgClass, NgIf } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { Size } from "../../../api/types/details/generic.type";

@Component({
  selector: "app-table-cell",
  standalone: true,
  imports: [TranslateModule, NgClass, NgIf],
  templateUrl: "./table-cell.component.html",
  styleUrl: "./table-cell.component.scss",
})
export class TableCellComponent {
  @Input() cellTitle: string = "";
  @Input() subText: string = "";
  @Input() isDisabled: boolean = false;
  @Input() hasBackground: boolean = false;
  @Input() prefixIcon: string = "";
  @Input() suffixIcon: string = "";
  @Input() cellTitleColor: Colors = "reject";
  @Input() subTextColor: Colors = "reject";
  @Input() suffixIconColor: "disabled" | "primary" = "primary";
  @Input() prefixIconSize: Size = "small";
  @Input() suffixIconSize: Size = "large";
  @Input() cellTitleSize: Size = "small";
  @Input() subTextSize: Size = "small";
  @Output() cellClicked = new EventEmitter<any>();

  onTableCellClick(event: any) {
    if (this.isDisabled) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }

    this.cellClicked.emit();
  }
}

export type Colors = "enabled" | "disabled" | "reject" | "approve" | "warning";
