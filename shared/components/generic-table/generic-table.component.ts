import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  TemplateRef,
} from "@angular/core";
import { CommonModule, NgForOf, NgIf, NgTemplateOutlet } from "@angular/common";
import { TooltipModule } from "primeng/tooltip";
import { LanguageService } from "../../service/language.service";
import { Column } from "../../../api/types/details/generic.type";
import { TranslateModule } from "@ngx-translate/core";
import { CurrencyComponent } from "../currency/currency.component";
import { SortDirection } from "../../../enums/type-sort.enum";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-generic-table",
  standalone: true,
  imports: [
    NgForOf,
    NgTemplateOutlet,
    NgIf,
    TooltipModule,
    CommonModule,
    TranslateModule,
    CurrencyComponent,
  ],
  templateUrl: "./generic-table.component.html",
  styleUrl: "./generic-table.component.scss",
})
export class GenericTableComponent implements OnInit {
  @Input() columns: Column[] = [];
  @Input() data: any[] = [];
  @Input() footerData: any[] = [];
  @Input() complex: boolean = false;
  @Input() showHeaderBorder = false;
  @Input() showTableDataBorder = false;
  @Input() customTemplates: { [key: string]: TemplateRef<any> } = {};
  @Input() customTemplatesCell: { [key: string]: TemplateRef<any> } = {};
  @Input() customFooterTemplate!: TemplateRef<any>;
  @Input() styleclass: string = "custom-table";
  @Input() showVerticalHeader: boolean = false;
  @Input() isAlignCell: boolean = false;
  @Input() isAlignfirstCol: boolean = false;
  @Input() bgColor: string = "";
  @Input() isproject: boolean = false;
  @Input() keyExpended: string = "";
  @Input() expandable: boolean = false;
  @Input() expansionTemplate?: TemplateRef<any>;
  @Input() backgroundRow: boolean[] | undefined;
  @Input() showZindex: boolean = false;
  @Input() titleVerticalHeader: string = "";
  @Input() useServerSort: boolean = false;
  @Output() cellClick = new EventEmitter<{ row: any; column: any }>();
  @Output() cellRowClick = new EventEmitter<{ row: any }>();
  @Output() magicClick = new EventEmitter<any>();
  @Output() sortChange = new EventEmitter<{
    column: Column;
    direction: SortDirection;
  }>();
  protected readonly Array = Array;
  lang: Language = Language.EN;
  readonly Language = Language;
  originalData: any[] = [];
  sortColumn: string | null = null;
  sortDirection: SortDirection = SortDirection.None;
  expandedRows: { [key: string]: boolean } = {};

  constructor(private readonly LanguageService: LanguageService) {
    LanguageService.language.subscribe((language) => (this.lang = language));
  }

  ngOnInit(): void {}

  isFooterObject(): boolean {
    return (
      typeof this.footerData?.[0] === "object" && this.footerData[0] !== null
    );
  }

  /** Omit empty CSS values so stylesheet tokens (light/dark) are not wiped by ngStyle */
  getHeaderCellNgStyle(column: Column): Record<string, string> {
    const styles: Record<string, string> = {};
    if (this.bgColor) {
      styles["background-color"] = this.bgColor;
    }
    if (column.width) {
      styles["width"] = column.width;
    }
    return styles;
  }

  getTooltip(
    row: any,
    column: any,
  ): string | TemplateRef<HTMLElement> | undefined {
    const value = row[column.selector_en];

    return column.fieldType?.toLowerCase()?.includes("comment") &&
      !row[column.selector_en]?.Template &&
      !["-", null, "---"].includes(value)
      ? value
      : undefined;
  }

  getDisplayValue(row: any, column: any): { value: string; label?: string } {
    const value = row[column.selector_en];
    const altValue = row[column.selector_ar];

    if (value === altValue && value?.value_ar) {
      const DataTable = row[column.selector_en];

      return this.lang === Language.EN
        ? { ...DataTable, label: DataTable.label ?? "" }
        : {
            ...DataTable,
            value: DataTable.value_ar ?? DataTable.value,
            label: DataTable.label_ar ?? "",
          };
    }

    return this.lang === Language.EN
      ? { value: value?.value ?? value ?? "", label: value?.label ?? "" }
      : {
          value: altValue?.value ?? altValue ?? "",
          label: altValue?.label ?? "",
        };
  }

  getCellClass(row: any, column: any): object {
    return {
      "clickable-cell": row[column.selector_en]?.clickable,
      isDisabled: row[column.selector_en]?.disabled,
      [row[column.selector_en]?.customClass ?? ""]: true,
    };
  }

  getRowStyle(row: any): Record<string, string> {
    const styles: Record<string, string> = {};
    if (row?.backgroundColor) {
      styles["background-color"] = row.backgroundColor;
    }
    if (row?.textColor) {
      styles["color"] = row.textColor;
    }
    return styles;
  }

  getCellStyle(row: any, column: any): Record<string, string> {
    const cell = row[column.selector_en];
    const styles: Record<string, string> = {
      "font-weight": cell?.bold ? "bold" : "normal",
    };
    const pad = cell?.padding;
    if (pad !== undefined && pad !== null && `${pad}` !== "") {
      styles["padding"] = `${pad}`;
    }
    const radius = cell?.raduis;
    if (radius !== undefined && radius !== null && `${radius}` !== "") {
      styles["border-radius"] = `${radius}`;
    }
    if (cell?.backgroundColor) {
      styles["background-color"] = cell.backgroundColor;
    }
    if (cell?.textColor) {
      styles["color"] = cell.textColor;
    }
    return styles;
  }

  getIconStyle(row: any, column: any): Record<string, string> {
    const color = row[column.selector_en]?.iconColor;
    if (!color) {
      return {};
    }
    return { color: color };
  }

  handleCellClick(row: any, column: any): void {
    if (row[column.selector_en]?.clickable) {
      this.cellClick.emit({ row, column });
    }
  }

  doMagic(event: any, row?: any) {
    this.magicClick.emit();
    if (row) {
      this.cellRowClick.emit(row);
    }
  }

  getheaderClasses(column: any, lang: string, isAlignCell: boolean) {
    return {
      [column?.styleclass || ""]: true,
      "text-align-left": lang == Language.EN && isAlignCell,
      "text-align-right": lang != Language.EN && isAlignCell,
      sortable: column.sortable,
    };
  }

  toggleExpand(event: Event, selector: any): void {
    event.stopPropagation();
    this.expandedRows[selector[this.keyExpended]] =
      !this.expandedRows[selector[this.keyExpended]];
  }

  getCellClasses(
    column: any,
    lang: string,
    isAlignCell: boolean,
    z: number,
    isAlignfirstCol: boolean,
    complex: boolean
  ) {
    return {
      [column?.styleclass || ""]: true,
      "text-align-left": lang === Language.EN && isAlignCell,
      "text-align-right": lang !== Language.EN && isAlignCell,
      "handle-width": z === 0 && isAlignfirstCol,
      "unset-align": complex,
    };
  }

  onSort(column: any): void {
    if (!column.sortable) return;

    if (this.sortColumn === column.selector_en) {
      this.sortDirection =
        this.sortDirection === SortDirection.Asc
          ? SortDirection.Desc
          : this.sortDirection === SortDirection.Desc
          ? SortDirection.None
          : SortDirection.Asc;
    } else {
      this.sortColumn = column.selector_en;
      this.sortDirection = SortDirection.Asc;
    }

    if (this.useServerSort) {
      this.sortChange.emit({
        column,
        direction: this.sortDirection,
      });
      return;
    }

    if (this.originalData.length === 0) {
      this.originalData = [...this.data];
    }

    if (!this.sortDirection) {
      this.data = [...this.originalData];
      return;
    }

    const monthNames = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];

    const dateRegex =
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})$|^(\d{1,2})\s([A-Za-z]+),?\s(\d{4})$/;

    this.data = [...this.data].sort((a, b) => {
      let valA = a[column.selector_en];
      let valB = b[column.selector_en];
      if (
        typeof a[column.selector_en] === "object" &&
        a[column.selector_en] !== null
      ) {
        valA = a[column.selector_en].label;
        valB = b[column.selector_en].label;
      }
      if (valA == null) return 1;
      if (valB == null) return -1;

      const matchA = typeof valA === "string" && valA.match(dateRegex);
      const matchB = typeof valB === "string" && valB.match(dateRegex);

      if (matchA && matchB) {
        let dateA: Date, dateB: Date;

        if (matchA[1]) {
          const dayA = parseInt(matchA[1]);
          const monthA = parseInt(matchA[2]) - 1;
          const yearA = parseInt(matchA[3]);
          dateA = new Date(yearA, monthA, dayA);
        } else {
          const dayA = parseInt(matchA[4]);
          const monthA = monthNames.indexOf(matchA[5].toLowerCase());
          const yearA = parseInt(matchA[6]);
          dateA = new Date(yearA, monthA, dayA);
        }

        // B — numeric (dd/mm/yyyy)
        if (matchB[1]) {
          const dayB = parseInt(matchB[1]);
          const monthB = parseInt(matchB[2]) - 1;
          const yearB = parseInt(matchB[3]);
          dateB = new Date(yearB, monthB, dayB);
        } else {
          // B — text month (1 March, 2025)
          const dayB = parseInt(matchB[4]);
          const monthB = monthNames.indexOf(matchB[5].toLowerCase());
          const yearB = parseInt(matchB[6]);
          dateB = new Date(yearB, monthB, dayB);
        }

        return this.sortDirection === SortDirection.Asc
          ? dateA.getTime() - dateB.getTime()
          : dateB.getTime() - dateA.getTime();
      }

      return this.sortDirection === SortDirection.Asc
        ? valA.toString().localeCompare(valB.toString())
        : valB.toString().localeCompare(valA.toString());
    });
  }

  shouldShowBorder(index: number, last: boolean): boolean {
    if (last) return false;
    if (this.lang === Language.AR && index === 0 && last) {
      return false;
    }
    return true;
  }
}
