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
import { Role } from '../../../core/models/user.model';

/** Roles offered when creating/editing an Elm member (excludes legacy roles). */
export const ASSIGNABLE_ROLES: Role[] = ['ADMIN', 'MEMBER', 'CEO'];

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'presentation.role.admin',
  MEMBER: 'presentation.role.member',
  CEO: 'presentation.role.ceo',
  CEO_OFFICE: 'presentation.role.ceo_office',
  CUSTOMER_EXPERIENCE_GROUP: 'presentation.role.customer_experience_group',
};

const ROLE_ICONS: Record<Role, string> = {
  ADMIN: 'pi-shield',
  MEMBER: 'pi-user',
  CEO: 'pi-star',
  CEO_OFFICE: 'pi-briefcase',
  CUSTOMER_EXPERIENCE_GROUP: 'pi-comments',
};

@Component({
  selector: 'app-role-picker',
  imports: [OverlayModule, TranslateModule],
  templateUrl: './role-picker.html',
  styleUrl: './role-picker.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RolePicker),
      multi: true,
    },
  ],
})
export class RolePicker implements ControlValueAccessor, OnDestroy {
  @Input() id = '';
  @Input() placeholder = 'users.create.selectRole';
  /** When set, shows a clearable empty option (e.g. "All roles" for filters). */
  @Input() emptyOptionLabel: string | null = null;
  /** Roles listed in the menu. Defaults to Admin / Member / CEO. */
  @Input()
  set roles(value: Role[]) {
    this.rolesSig.set(value?.length ? value : ASSIGNABLE_ROLES);
  }

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly rolesSig = signal<Role[]>(ASSIGNABLE_ROLES);

  readonly rolesList = this.rolesSig;
  protected readonly overlayPrimary = signal('');
  protected readonly overlayPrimaryDark = signal('');
  protected readonly overlayPrimarySoft = signal('');
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly value = signal<Role | null>(null);
  protected readonly panelWidth = signal<number | null>(null);

  private onChange: (value: Role | null) => void = () => undefined;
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

  writeValue(value: Role | null): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: Role | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  roleLabel(role: Role): string {
    return ROLE_LABELS[role];
  }

  roleIcon(role: Role): string {
    return ROLE_ICONS[role];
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

  protected pick(role: Role | null, event: Event): void {
    event.stopPropagation();
    this.value.set(role);
    this.onChange(role);
    this.close();
  }
}
