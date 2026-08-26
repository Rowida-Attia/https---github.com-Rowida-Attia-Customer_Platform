import { OverlayModule } from '@angular/cdk/overlay';
import {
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
import { BusinessEntityType } from '../../../core/models/business-entity.model';

const TYPES: BusinessEntityType[] = ['END_USER', 'CLIENT', 'PARTNER'];

const TYPE_LABELS: Record<BusinessEntityType, string> = {
  PARTNER: 'presentation.entityType.PARTNER',
  CLIENT: 'presentation.entityType.CLIENT',
  END_USER: 'presentation.entityType.END_USER',
};

const TYPE_ICONS: Record<BusinessEntityType, string> = {
  PARTNER: 'pi-briefcase',
  CLIENT: 'pi-building',
  END_USER: 'pi-user',
};

@Component({
  selector: 'app-type-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './type-picker.html',
  styleUrl: './type-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TypePicker),
      multi: true,
    },
  ],
})
export class TypePicker implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = 'entities.create.selectType';

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;

  private readonly host = inject(ElementRef<HTMLElement>);

  readonly types = TYPES;
  protected readonly overlayPrimary = signal('');
  protected readonly overlayPrimaryDark = signal('');
  protected readonly overlayPrimarySoft = signal('');
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<BusinessEntityType | null>(null);
  protected readonly panelWidth = signal<number | null>(null);

  private onChange: (value: BusinessEntityType) => void = () => undefined;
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

  writeValue(value: BusinessEntityType | null): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: BusinessEntityType) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  typeLabel(type: BusinessEntityType): string {
    return TYPE_LABELS[type];
  }

  typeIcon(type: BusinessEntityType): string {
    return TYPE_ICONS[type];
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.close();
      return;
    }
    this.panelWidth.set(this.triggerBtn?.nativeElement.offsetWidth ?? null);
    this.captureOverlayTheme();
    this.open.set(true);
    document.addEventListener('keydown', this.onKeydown, true);
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  private captureOverlayTheme(): void {
    const styles = getComputedStyle(this.host.nativeElement);
    this.overlayPrimary.set(styles.getPropertyValue('--color-primary').trim());
    this.overlayPrimaryDark.set(styles.getPropertyValue('--color-primary-dark').trim());
    this.overlayPrimarySoft.set(styles.getPropertyValue('--color-primary-soft').trim());
  }

  protected pick(type: BusinessEntityType, event: Event): void {
    event.stopPropagation();
    this.value.set(type);
    this.onChange(type);
    this.close();
  }
}
