import { Component, EventEmitter, Input, OnInit, Output } from "@angular/core";

import { LanguageService } from "../../../../core/service/language.service";
import { DatePipe, NgClass, NgIf } from "@angular/common";
import { FormatDate } from "../../../../shared/helpers/convertTimeAndDate";
import { GenericButtonComponent } from "../../generic-button/generic-button.component";
import { Language } from "../../../../enums/language.enum";

@Component({
  selector: "app-schedule-date-picker",
  standalone: true,
  imports: [GenericButtonComponent, NgClass, NgIf],
  templateUrl: "./schedule-date-picker.component.html",
  styleUrl: "./schedule-date-picker.component.scss",
  providers: [DatePipe],
})
export class ScheduleDatePickerComponent implements OnInit {
  @Input() isTogglerDisabled: boolean = false;
  @Input() selectedDate: Date = new Date();
  @Input() status?: string;
  @Input() statusText?: string;
  @Input() allowDateToggle: boolean = true;
  @Input() isNextWeekbtnDisabled: boolean = true;
  @Input() disableNextWeeks: boolean = true;

  @Output() dateRangeChange = new EventEmitter<{ start: Date; end: Date }>();
  displayRange: string = "";
  displayRangeAr: string = "";
  lang: Language = Language.EN;
  readonly Language = Language;
  previousIcon: string = "pi pi-chevron-left";
  nextIcon: string = "pi pi-chevron-right";
  startOfWeek?: Date;
  endOfWeek?: Date;

  constructor(private readonly _languageService: LanguageService) {
    this._languageService.language.subscribe((language) => {
      this.lang = language;
      this.updateIcons();
    });
    this.updateIcons();
  }

  ngOnInit() {
    this.updateDisplayRange();
  }

  private updateIcons() {
    this.previousIcon =
      this.lang === Language.AR ? "pi pi-chevron-right" : "pi pi-chevron-left";
    this.nextIcon =
      this.lang === Language.AR ? "pi pi-chevron-left" : "pi pi-chevron-right";
  }

  getStartOfWorkWeek(date: Date): Date {
    let inputDate = new Date(date);
    let currentDayOfWeek = inputDate.getDay();
    let diff = inputDate.getDate() - currentDayOfWeek; // adjust for Sunday start
    const startOfWeek = new Date(inputDate.setDate(diff));
    startOfWeek.setHours(0, 0, 0, 0); // set to midnight
    return startOfWeek;
  }

  updateDisplayRange() {
    this.startOfWeek = this.getStartOfWorkWeek(this.selectedDate);
    this.endOfWeek = new Date(this.startOfWeek);
    this.endOfWeek.setDate(this.endOfWeek.getDate() + 6); // end at Saturday
    this.displayRange = `${FormatDate(
      this.startOfWeek,
      "MMM dd"
    )} - ${FormatDate(this.endOfWeek, "MMM dd")}`;

    this.displayRangeAr = `${FormatDate(
      this.startOfWeek,
      "dd MMM",
      Language.AR
    )} - ${FormatDate(this.endOfWeek, "dd MMM", Language.AR)}`;
    if (this.disableNextWeeks) {
      this.isNextWeekbtnDisabled =
        this.getStartOfWorkWeek(new Date()).getTime() ===
        this.startOfWeek.getTime(); // disabled next button if on the current week
    }
  }

  //previous/next Week
  changeWeek(offset: number) {
    this.selectedDate.setDate(this.selectedDate.getDate() + offset * 7);
    this.updateDisplayRange();
    this.dateRangeChange.emit({
      start: this.startOfWeek!,
      end: this.endOfWeek!,
    });
  }
}
