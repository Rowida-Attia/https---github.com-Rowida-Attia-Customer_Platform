import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  forwardRef,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { MESSAGE_DEPARTMENTS, MessageDepartment } from '../../../core/models/task.model';
import { messageDepartmentLabel } from '../../../core/utils/communication-presentation.util';

const DEPARTMENT_ICONS: Record<MessageDepartment, string> = {
  GOVERNMENT_PRODUCTS: 'pi-building',
  INTEGRATED_SOLUTION: 'pi-sitemap',
  MARKETING: 'pi-megaphone',
  CEO_OFFICE: 'pi-briefcase',
};

@Component({
  selector: 'app-department-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './department-picker.html',
  styleUrl: './department-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DepartmentPicker),
      multi: true,
    },
  ],
})
export class DepartmentPicker implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = '';

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;

  readonly departments = MESSAGE_DEPARTMENTS;
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<MessageDepartment | null>(null);
  protected readonly panelWidth = signal<number | null>(null);

  private onChange: (value: MessageDepartment | null) => void = () => undefined;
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

  writeValue(value: MessageDepartment | null): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: MessageDepartment | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  departmentLabel(department: MessageDepartment): string {
    return messageDepartmentLabel(department);
  }

  departmentIcon(department: MessageDepartment): string {
    return DEPARTMENT_ICONS[department] ?? 'pi-users';
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.close();
      return;
    }
    this.panelWidth.set(this.triggerBtn?.nativeElement.offsetWidth ?? null);
    this.open.set(true);
    document.addEventListener('keydown', this.onKeydown, true);
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    document.removeEventListener('keydown', this.onKeydown, true);
    this.onTouched();
  }

  protected pick(department: MessageDepartment, event: Event): void {
    event.stopPropagation();
    this.value.set(department);
    this.onChange(department);
    this.close();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.value.set(null);
    this.onChange(null);
    this.close();
  }
}
