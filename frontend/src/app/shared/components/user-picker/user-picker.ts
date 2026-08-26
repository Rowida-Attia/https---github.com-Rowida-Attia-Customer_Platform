import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  computed,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { User } from '../../../core/models/user.model';

@Component({
  selector: 'app-user-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './user-picker.html',
  styleUrl: './user-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UserPicker),
      multi: true,
    },
  ],
})
export class UserPicker implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = '';
  @Input() searchPlaceholder = 'entities.create.searchAccountOwner';

  @Input()
  set users(value: User[]) {
    this.usersSig.set(value ?? []);
  }

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly usersSig = signal<User[]>([]);
  protected readonly overlayPrimary = signal('');
  protected readonly overlayPrimaryDark = signal('');
  protected readonly overlayPrimarySoft = signal('');
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly panelWidth = signal<number | null>(null);

  readonly selectedUser = computed(() => {
    const id = this.value();
    if (!id) return null;
    return this.usersSig().find((user) => user.id === id) ?? null;
  });

  readonly filteredUsers = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.usersSig();
    if (!q) return list;
    return list.filter(
      (user) => user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q),
    );
  });

  private onChange: (value: string) => void = () => undefined;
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

  writeValue(value: string | null): void {
    this.value.set(value || null);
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
    this.panelWidth.set(this.triggerBtn?.nativeElement.offsetWidth ?? null);
    this.captureOverlayTheme();
    this.query.set('');
    this.open.set(true);
    document.addEventListener('keydown', this.onKeydown, true);
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.query.set('');
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  private captureOverlayTheme(): void {
    const styles = getComputedStyle(this.host.nativeElement);
    this.overlayPrimary.set(styles.getPropertyValue('--color-primary').trim());
    this.overlayPrimaryDark.set(styles.getPropertyValue('--color-primary-dark').trim());
    this.overlayPrimarySoft.set(styles.getPropertyValue('--color-primary-soft').trim());
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected pick(userId: string | null, event: Event): void {
    event.stopPropagation();
    this.value.set(userId);
    this.onChange(userId ?? '');
    this.close();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.value.set(null);
    this.onChange('');
    this.close();
  }

  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
}
