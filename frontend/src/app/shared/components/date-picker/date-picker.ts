import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  Input,
  OnDestroy,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { LocaleService } from '../../../core/services/locale.service';

interface CalendarCell {
  date: Date;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
}

function parseDateValue(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

@Component({
  selector: 'app-date-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './date-picker.html',
  styleUrl: './date-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DatePicker),
      multi: true,
    },
  ],
})
export class DatePicker implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = '';

  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<string>('');
  protected readonly viewMonth = signal(new Date());

  private readonly locale = inject(LocaleService);
  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  protected get displayValue(): string {
    const date = parseDateValue(this.value());
    if (!date) return '';
    return date.toLocaleDateString(this.locale.dateLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  protected get monthLabel(): string {
    return this.viewMonth().toLocaleDateString(this.locale.dateLocale(), {
      month: 'long',
      year: 'numeric',
    });
  }

  protected get weekdayLabels(): string[] {
    const base = new Date(2024, 0, 7); // Sunday
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(base);
      day.setDate(base.getDate() + i);
      return day.toLocaleDateString(this.locale.dateLocale(), { weekday: 'short' });
    });
  }

  protected get cells(): CalendarCell[] {
    const view = this.viewMonth();
    const year = view.getFullYear();
    const month = view.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const today = new Date();
    const selected = parseDateValue(this.value());
    const cells: CalendarCell[] = [];

    for (let i = 0; i < 42; i++) {
      const date = new Date(year, month, 1 - startOffset + i);
      cells.push({
        date,
        day: date.getDate(),
        inMonth: date.getMonth() === month,
        isToday: sameDay(date, today),
        isSelected: selected ? sameDay(date, selected) : false,
      });
    }
    return cells;
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown, true);
  }

  writeValue(value: string | null): void {
    const next = value ?? '';
    this.value.set(next);
    const parsed = parseDateValue(next);
    if (parsed) this.viewMonth.set(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.close();
      return;
    }
    const parsed = parseDateValue(this.value());
    this.viewMonth.set(
      parsed
        ? new Date(parsed.getFullYear(), parsed.getMonth(), 1)
        : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
    this.open.set(true);
    document.addEventListener('keydown', this.onKeydown, true);
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  protected prevMonth(event: Event): void {
    event.stopPropagation();
    const current = this.viewMonth();
    this.viewMonth.set(new Date(current.getFullYear(), current.getMonth() - 1, 1));
  }

  protected nextMonth(event: Event): void {
    event.stopPropagation();
    const current = this.viewMonth();
    this.viewMonth.set(new Date(current.getFullYear(), current.getMonth() + 1, 1));
  }

  protected selectDay(cell: CalendarCell, event: Event): void {
    event.stopPropagation();
    const next = formatDateValue(cell.date);
    this.value.set(next);
    this.onChange(next);
    this.close();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.value.set('');
    this.onChange('');
    this.close();
  }

  protected selectToday(event: Event): void {
    event.stopPropagation();
    const today = new Date();
    const next = formatDateValue(today);
    this.value.set(next);
    this.viewMonth.set(new Date(today.getFullYear(), today.getMonth(), 1));
    this.onChange(next);
    this.close();
  }
}
