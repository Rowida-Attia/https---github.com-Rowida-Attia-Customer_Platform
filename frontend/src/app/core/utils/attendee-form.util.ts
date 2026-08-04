import { AbstractControl, FormControl, ValidationErrors, Validators } from '@angular/forms';
import { BusinessEntityAttendeePayload } from '../models/business-entity.model';

/** Raw values of a form editing an attendee, before blanks are normalised. */
export interface AttendeeFormValue {
  name: string | null;
  position: string | null;
  email: string | null;
  phone: string | null;
}

/**
 * Surrounding whitespace is stripped before the address is saved, so a pasted
 * address with a stray space must not be rejected either. Blank stays valid,
 * because an attendee is allowed to have no email at all.
 */
function trimmedEmail(control: AbstractControl): ValidationErrors | null {
  const value = (control.value ?? '').trim();
  return value ? Validators.email(new FormControl(value)) : null;
}

/**
 * Shared by every form that writes an attendee, because the API validates the
 * email format and the forms have to agree with it.
 */
export const ATTENDEE_EMAIL_VALIDATORS = [trimmedEmail];

/** Optional fields are stored as null rather than as an empty string. */
export function toAttendeePayload(raw: AttendeeFormValue): BusinessEntityAttendeePayload {
  return {
    name: (raw.name ?? '').trim(),
    position: raw.position?.trim() || null,
    email: raw.email?.trim() || null,
    phone: raw.phone?.trim() || null,
  };
}
