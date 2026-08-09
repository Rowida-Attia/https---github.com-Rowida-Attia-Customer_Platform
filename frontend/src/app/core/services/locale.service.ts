import { Injectable, effect, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

export type AppLang = 'en' | 'ar';

const STORAGE_KEY = 'customer_platform_lang';
const SUPPORTED_LANGS: AppLang[] = ['en', 'ar'];
const DEFAULT_LANG: AppLang = 'en';

/**
 * Single source of truth for the active UI language and text direction.
 *
 * `locale` is a signal (not a plain getter) so that call sites can read it inside a
 * `computed()` to make translated/derived strings reactive to a language switch — see
 * `tiers.ts`/`groups.ts` (`this.locale.locale()` inside a computed) — even though
 * `TranslateService.instant()` itself is not reactive.
 */
@Injectable({ providedIn: 'root' })
export class LocaleService {
  readonly locale = signal<AppLang>(this.readStoredLang());

  constructor(private readonly translate: TranslateService) {
    this.translate.addLangs(SUPPORTED_LANGS);
    this.translate.setDefaultLang(DEFAULT_LANG);

    effect(() => this.applyDocumentAttrs(this.locale()));
  }

  /** Awaited by the app initializer so the correct language/direction is active before first paint. */
  async init(): Promise<void> {
    await firstValueFrom(this.translate.use(this.locale()));
    this.applyDocumentAttrs(this.locale());
  }

  setLang(lang: AppLang): void {
    if (lang === this.locale()) return;
    localStorage.setItem(STORAGE_KEY, lang);
    this.locale.set(lang);
    this.translate.use(lang);
  }

  toggle(): void {
    this.setLang(this.locale() === 'en' ? 'ar' : 'en');
  }

  isRtl(): boolean {
    return this.locale() === 'ar';
  }

  /**
   * BCP-47 tag for `DatePipe`'s locale argument and native `toLocaleDateString`/
   * `toLocaleTimeString` calls. Forces the Latin numbering system so Arabic keeps
   * Western digits (design decision: numerals stay 0-9 in both locales).
   */
  dateLocale(): string {
    return this.locale() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US';
  }

  private applyDocumentAttrs(lang: AppLang): void {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }

  private readStoredLang(): AppLang {
    const stored = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED_LANGS.includes(stored as AppLang) ? (stored as AppLang) : DEFAULT_LANG;
  }
}
