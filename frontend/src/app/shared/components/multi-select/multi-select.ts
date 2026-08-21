import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  computed,
  forwardRef,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';

export interface MultiSelectOption {
  value: string;
  label: string;
  /** When false, `label` is shown as-is instead of being passed through translate. */
  translate?: boolean;
  icon?: string;
}

@Component({
  selector: 'app-multi-select',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './multi-select.html',
  styleUrl: './multi-select.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => MultiSelect),
      multi: true,
    },
  ],
})
export class MultiSelect implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = '';
  @Input() searchPlaceholder = 'common.searchOptions';
  @Input() ariaLabel = '';
  /** When omitted, search shows automatically once there are more than 6 options. */
  @Input() searchable?: boolean;

  @Input()
  set options(value: MultiSelectOption[]) {
    this.optionsSig.set(value ?? []);
  }

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;

  private readonly optionsSig = signal<MultiSelectOption[]>([]);
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<string[]>([]);
  protected readonly query = signal('');
  protected readonly panelWidth = signal<number | null>(null);

  readonly selectedSet = computed(() => new Set(this.value()));

  readonly selectedOptions = computed(() => {
    const selected = this.selectedSet();
    return this.optionsSig().filter((option) => selected.has(option.value));
  });

  readonly showSearch = computed(() => {
    if (this.searchable === true) return true;
    if (this.searchable === false) return false;
    return this.optionsSig().length > 6;
  });

  readonly filteredOptions = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.optionsSig();
    if (!q) return list;
    return list.filter((option) => option.label.toLowerCase().includes(q));
  });

  readonly allFilteredSelected = computed(() => {
    const filtered = this.filteredOptions();
    if (filtered.length === 0) return false;
    const selected = this.selectedSet();
    return filtered.every((option) => selected.has(option.value));
  });

  readonly someFilteredSelected = computed(() => {
    const selected = this.selectedSet();
    const filtered = this.filteredOptions();
    const count = filtered.filter((option) => selected.has(option.value)).length;
    return count > 0 && count < filtered.length;
  });

  private onChange: (value: string[]) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown, true);
  }

  writeValue(value: string[] | null): void {
    this.value.set(Array.isArray(value) ? [...value] : []);
  }

  registerOnChange(fn: (value: string[]) => void): void {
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
    this.panelWidth.set(Math.max(this.triggerBtn?.nativeElement.offsetWidth ?? 0, 256));
    this.query.set('');
    this.open.set(true);
    document.addEventListener('keydown', this.onKeydown, true);
    if (this.showSearch()) {
      setTimeout(() => this.searchInput?.nativeElement.focus());
    }
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.query.set('');
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected isSelected(value: string): boolean {
    return this.selectedSet().has(value);
  }

  protected toggleOption(optionValue: string, event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    const selected = new Set(this.value());
    if (selected.has(optionValue)) {
      selected.delete(optionValue);
    } else {
      selected.add(optionValue);
    }
    this.commit(selected);
  }

  protected toggleAllFiltered(event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    const filtered = this.filteredOptions().map((option) => option.value);
    const selected = new Set(this.value());
    if (this.allFilteredSelected()) {
      for (const value of filtered) selected.delete(value);
    } else {
      for (const value of filtered) selected.add(value);
    }
    this.commit(selected);
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    this.commit(new Set());
  }

  private commit(selected: Set<string>): void {
    const order = this.optionsSig().map((option) => option.value);
    const next = order.filter((value) => selected.has(value));
    this.value.set(next);
    this.onChange(next);
  }
}
