import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  AfterViewChecked,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { LocaleService } from '../../../core/services/locale.service';

type Meridiem = 'AM' | 'PM';

interface TimeParts {
  hour12: number;
  minute: number;
  meridiem: Meridiem;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

function parseTimeValue(value: string | null | undefined): TimeParts | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return null;
  const meridiem: Meridiem = hour24 >= 12 ? 'PM' : 'AM';
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return { hour12, minute, meridiem };
}

function formatTimeValue(parts: TimeParts): string {
  let hour24 = parts.hour12 % 12;
  if (parts.meridiem === 'PM') hour24 += 12;
  const minute = Math.min(59, Math.max(0, parts.minute));
  return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function snapMinute(minute: number): number {
  return Math.min(55, Math.round(minute / 5) * 5);
}

@Component({
  selector: 'app-time-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './time-picker.html',
  styleUrl: './time-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TimePicker),
      multi: true,
    },
  ],
})
export class TimePicker implements ControlValueAccessor, AfterViewChecked, OnDestroy {
  @Input() id = '';
  @Input() placeholder = '';

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('hoursCol') private hoursCol?: ElementRef<HTMLElement>;
  @ViewChild('minutesCol') private minutesCol?: ElementRef<HTMLElement>;

  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<string>('');
  protected readonly draft = signal<TimeParts>({ hour12: 12, minute: 0, meridiem: 'AM' });
  protected readonly panelWidth = signal<number | null>(null);

  protected readonly hours = HOURS;
  protected readonly minutes = MINUTES;
  protected readonly meridiems: Meridiem[] = ['AM', 'PM'];
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  ];

  private readonly locale = inject(LocaleService);
  private shouldScrollSelection = false;
  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  protected get displayValue(): string {
    const parts = parseTimeValue(this.value());
    if (!parts) return '';
    return this.formatParts(parts);
  }

  protected get previewLabel(): string {
    return this.formatParts(this.draft());
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown, true);
  }

  writeValue(value: string | null): void {
    const next = value ?? '';
    this.value.set(next);
    const parsed = parseTimeValue(next);
    if (parsed) {
      this.draft.set({ ...parsed, minute: snapMinute(parsed.minute) });
    }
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

  ngAfterViewChecked(): void {
    if (!this.shouldScrollSelection || !this.open()) return;
    this.shouldScrollSelection = false;
    this.scrollSelectedIntoView(this.hoursCol?.nativeElement);
    this.scrollSelectedIntoView(this.minutesCol?.nativeElement);
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.close();
      return;
    }
    const parsed = parseTimeValue(this.value());
    this.draft.set(
      parsed
        ? { ...parsed, minute: snapMinute(parsed.minute) }
        : { hour12: 9, minute: 0, meridiem: 'AM' },
    );
    this.panelWidth.set(this.triggerBtn?.nativeElement.offsetWidth ?? null);
    this.open.set(true);
    this.shouldScrollSelection = true;
    document.addEventListener('keydown', this.onKeydown, true);
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  protected setHour(hour12: number): void {
    this.draft.update((d) => ({ ...d, hour12 }));
    this.commit();
  }

  protected setMinute(minute: number): void {
    this.draft.update((d) => ({ ...d, minute }));
    this.commit();
  }

  protected setMeridiem(meridiem: Meridiem): void {
    this.draft.update((d) => ({ ...d, meridiem }));
    this.commit();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.value.set('');
    this.onChange('');
    this.close();
  }

  protected confirm(event: Event): void {
    event.stopPropagation();
    this.commit();
    this.close();
  }

  private commit(): void {
    const next = formatTimeValue(this.draft());
    this.value.set(next);
    this.onChange(next);
  }

  private formatParts(parts: TimeParts): string {
    const date = new Date();
    date.setHours(
      parts.meridiem === 'PM' ? (parts.hour12 % 12) + 12 : parts.hour12 % 12,
      parts.minute,
      0,
      0,
    );
    return date.toLocaleTimeString(this.locale.dateLocale(), {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  private scrollSelectedIntoView(col?: HTMLElement): void {
    const selected = col?.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.scrollIntoView({ block: 'center' });
  }
}
