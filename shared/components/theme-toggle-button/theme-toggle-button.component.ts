import { CommonModule } from "@angular/common";
import { Component, Input, OnInit } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { Subscription } from "rxjs";
import { AppTheme, ThemeService } from "../../service/theme.service";

@Component({
  selector: "app-theme-toggle-button",
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: "./theme-toggle-button.component.html",
  styleUrl: "./theme-toggle-button.component.scss",
})
export class ThemeToggleButtonComponent implements OnInit {
  @Input() theme: "dark" | "light" = "light";

  currentTheme: AppTheme = "light";
  private _sub?: Subscription;

  constructor(private readonly _themeService: ThemeService) {}

  ngOnInit(): void {
    this._sub = this._themeService.theme$.subscribe((t) => (this.currentTheme = t));
  }

  toggle(): void {
    this._themeService.toggleTheme();
  }

  ngOnDestroy(): void {
    this._sub?.unsubscribe();
  }

  get isDark(): boolean {
    return this.currentTheme === "dark";
  }

  get iconClass(): string {
    return this.isDark ? "fa-solid fa-sun" : "fa-solid fa-moon";
  }

  get tooltipKey(): string {
    return this.isDark ? "theme.switch_to_light" : "theme.switch_to_dark";
  }
}
