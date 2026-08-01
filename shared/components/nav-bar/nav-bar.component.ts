import { NgClickOutsideDirective } from "ng-click-outside2";
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
  Renderer2,
} from "@angular/core";
import { MenubarModule } from "primeng/menubar";
import { BadgeModule } from "primeng/badge";
import { AvatarModule } from "primeng/avatar";
import { InputTextModule } from "primeng/inputtext";
import { CommonModule, NgOptimizedImage, Location } from "@angular/common";
import { RippleModule } from "primeng/ripple";
import { MegaMenuItem } from "primeng/api";
import { StyleClassModule } from "primeng/styleclass";
import { MegaMenuModule } from "primeng/megamenu";
import { ButtonModule } from "primeng/button";
import { MenuModule } from "primeng/menu";
import { LanguageService } from "../../service/language.service";
import { TranslateModule, TranslateService } from "@ngx-translate/core";
import { EmpInfoResponse } from "../../../api/types/generic/empInfo.type";
import {
  NotificationsResponse,
  ReadSingleNotificationReqBody,
  ReadAllNotificationReqBody,
  NotificationsList,
} from "../../../api/types/generic/notifications.type";
import { NavigationEnd, Router } from "@angular/router";
import { AuthServiceService } from "../../../api/service/generic/auth-service.service";
import { HomeService } from "../../../api/service/layout/home.service";
import { NotificationsService } from "../../../api/service/generic/notifications.service";
import {
  AdditionalServicesRes,
  ElmService,
  NavbarCategory,
  NavbarReq,
  NavbarRes,
  ServicesCategory,
} from "../../../api/types/layout/navbar.type";
import { NavbarService } from "../../../api/service/layout/navbar.service";
import { HttpHeaders } from "@angular/common/http";
import { ThemeService } from "../../service/theme.service";
import { TypographyComponent } from "../Typography/Typography.component";
import { RouterConstant } from "../../../shared/constants/router-links";
import {
  LocalNavbarCategories,
  LocalNavbarServices,
} from "../../../shared/constants/local-navbar-services";
import { GenericButtonComponent } from "../generic-button/generic-button.component";
import { SwitchLangButtonComponent } from "../switch-lang-button/switch-lang-button.component";
import { ThemeToggleButtonComponent } from "../theme-toggle-button/theme-toggle-button.component";
import { filter, forkJoin } from "rxjs";
import { DashboardService } from "../../../api/service/dashborad.service";
import { GenericSearchBarComponent } from "../generic-search-bar/generic-search-bar.component";
import { SidebarSelectorComponent } from "../sidebar-selector/sidebar-selector.component";
import { ServiceContainerComponent } from "../service-container/service-container.component";
import { EmptyViewComponent } from "../../../shared/components/empty-view/empty-view.component";
import { Language } from "../../../enums/language.enum";
import {
  buildRemoteConfig,
  isRemoteSite,
} from "../../../shared/components/remote-sites/remote-sites.config";
import { v4 as uuidv4 } from "uuid";

@Component({
  selector: "app-nav-bar",
  standalone: true,
  imports: [
    MenubarModule,
    BadgeModule,
    AvatarModule,
    InputTextModule,
    RippleModule,
    CommonModule,
    StyleClassModule,
    NgOptimizedImage,
    MegaMenuModule,
    ButtonModule,
    MenuModule,
    TranslateModule,
    SwitchLangButtonComponent,
    ThemeToggleButtonComponent,
    NgClickOutsideDirective,
    GenericButtonComponent,
    TypographyComponent,
    GenericSearchBarComponent,
    SidebarSelectorComponent,
    ServiceContainerComponent,
    EmptyViewComponent,
  ],
  templateUrl: "./nav-bar.component.html",
  styleUrl: "./nav-bar.component.scss",
})
export class NavBarComponent implements OnInit {
  headerItems: MegaMenuItem[] | undefined;
  subItemsOfServices!: NavbarCategory[];
  subItemsOfInitiative: NavbarCategory[] = [];
  filteredServices!: ElmService[];
  searchMenu!: ElmService[];
  showSearchMenu: boolean = false;
  filteredInitiativeServices!: ElmService[];
  initiativeSearchMenu!: ElmService[];
  showElmNexusSearchMenu: boolean = false;
  subItemsOfReport: any = [];
  subItemsOfSupport: any = [];
  empInfo: EmpInfoResponse = {
    empimage: {
      hasValue: false,
      imageType: "",
      imageValue: "",
    },
    employeeid: "",
    nameen: "",
    namear: "",
    employeeemail: "",
    phone: "",
    manager: "",
    managernamear: "",
  };
  showServicesTabDetails: boolean = false;
  showElmNexusTabDetails: boolean = false;
  showReportTabDetails: boolean = false;
  showSupportTabDetails: boolean = false;
  dropDownFlag: boolean = false;
  dropDownList: any[] | undefined;
  notifications: NotificationsResponse = {} as NotificationsResponse;
  lastNotification: string = "";
  showNotificationList: boolean = false;
  lang: Language = Language.EN;
  readonly Language = Language;
  selectedCategory: number = 0;
  categoryStatus = new Array(0);
  showNavBar: boolean = true;

  constructor(
    private readonly _languageService: LanguageService,
    private readonly _notificationsService: NotificationsService,
    private readonly _authService: AuthServiceService,
    private readonly router: Router,
    private readonly _homeService: HomeService,
    private readonly cdr: ChangeDetectorRef,
    private readonly renderer: Renderer2,
    private readonly el: ElementRef,
    private readonly _navbar: NavbarService,
    private readonly _ThemeService: ThemeService,
    private readonly _dashboardService: DashboardService,
    private readonly _location: Location,
    private readonly _translate: TranslateService,
  ) {
    const currentRoute = _location.path().split("?")[0].split("/");
    const lastRoute = currentRoute.at(-1);
    _authService.currentPage = lastRoute ?? "";
    if (lastRoute && !_authService.pageID.includes(lastRoute)) {
      _authService.pageID = `${lastRoute}-${uuidv4()}`;
    }
    let data = localStorage.getItem("employeeInfo");
    let mobileRedirect = localStorage.getItem("mobileRedirect");
    if (mobileRedirect == "true") {
      this.showNavBar = false;
    }
    this.empInfo = data && JSON.parse(data);
    _languageService.language.subscribe((language) => (this.lang = language));
  }

  ngOnInit() {
    this.getDataNavbar();
    if (localStorage.getItem("session_token")) {
      let defaultConfig: HttpHeaders = new HttpHeaders({
        formName: "Get Employee Info Form",
        moduleName: "Get Employee Info",
        pageNoAndName: "navbar_generic",
        appKey: "ACM",
      });
      this._authService.getEmployeeInfo(defaultConfig).subscribe({
        next: (result) => {
          let selectedEmployee = JSON.stringify(result);
          localStorage.setItem("employeeInfo", selectedEmployee);
        },
      });
    }
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.showReportTabDetails = false;
        this.showServicesTabDetails = false;
        this.showSupportTabDetails = false;
        document.body.style.overflowY = "auto";
      });
    this._ThemeService
      .updateTheme()
      .subscribe((data) => this._ThemeService.updateThemeVariables(data[0]));
    this.dropDownList = [
      {
        label: "navbar.profile_view",
        icon: "fa-solid fa-eye",
        routerLink: "/main/profile",
        clickFunction: () => {},
      },
      {
        label: "privacy_policy.privacy_title",
        icon: "fa-solid fa-shield-halved",
        routerLink: "/main/privacy-policy",
        clickFunction: () => {},
      },
      {
        label: "navbar.log_out",
        icon: "fa-solid fa-arrow-right-from-bracket",
        clickFunction: () => {
          this.logout();
        },
      },
    ];

    this.getAllNotifications();

    this.headerItems = [
      {
        label: "navbar.home",
        isActive: false,
        routerLink: "home",
      },
      {
        label: "navbar.services",
        isActive: false,
        routerLink: "",
      },
      {
        label: "navbar.elm_nexus",
        isActive: false,
        routerLink: "",
      },
      {
        label: "navbar.report",
        isActive: false,
        routerLink: "",
      },
      {
        label: "navbar.dewan",
        isActive: false,
        routerLink: "",
        newPage: "https://dewan.elm.sa/lastActivity",
      },
      {
        label: "navbar.800_support",
        isActive: false,
        routerLink: "",
      },
    ];
    //**************** Translate Handling *****************/
  }

  updateReportId(newId: string | undefined | null) {
    this.router.navigate(["/report", newId], {
      queryParamsHandling: "preserve",
    });
  }

  logout() {
    this._authService
      .logout({ employeeemail: this.empInfo.employeeemail })
      .subscribe({
        next: (res) => {
          setTimeout(() => {
            const client_reference_id = localStorage.getItem(
              "client-reference-id",
            );
            localStorage.clear();
            sessionStorage.clear();
            if (client_reference_id) {
              localStorage.setItem("client-reference-id", client_reference_id);
            }
            this._homeService.bannersCache = null;
            this.router.navigate(["/login"]);
          }, 100);
        },
      });
  }

  handleItemClick(item: any) {
    // Reset isActive property for all items
    this.headerItems?.forEach((obj: any) => (obj.isActive = false));
    // Toggle isActive property
    item.isActive = !item.isActive;

    if (item.newPage) {
      window.open(item.newPage, "_blank");
    }
    if (item.label === "navbar.services") {
      this.showServicesTabDetails = !this.showServicesTabDetails;
      this.showElmNexusTabDetails = false;
      this.showReportTabDetails = false;
      this.showSupportTabDetails = false;
      this.selectedCategory = 0;
      this.categoryStatus = new Array(this.subItemsOfServices.length).fill(
        "inactive",
      );
      if (this.categoryStatus.length > 0) this.categoryStatus[0] = "active";
      if (!this.showServicesTabDetails) {
        setTimeout(() => {
          this.showServicesTabDetails = false;
          document.body.style.overflowY = "auto";
          item.isActive = false;
          const element =
            this.el.nativeElement.querySelector(".p-menuitem-link");
          if (element) {
            this.renderer.setStyle(element, "background-color", "inherit");
          }
          this.cdr.detectChanges();
        }, 500);
      }
      document.body.style.overflowY = this.showServicesTabDetails
        ? "hidden"
        : "auto";
    } else if (item.label === "navbar.elm_nexus") {
      this.showElmNexusTabDetails = !this.showElmNexusTabDetails;
      this.showServicesTabDetails = false;
      this.showReportTabDetails = false;
      this.showSupportTabDetails = false;
      this.selectedCategory = 0;
      this.categoryStatus = new Array(this.subItemsOfInitiative.length).fill(
        "inactive",
      );
      if (this.categoryStatus.length > 0) this.categoryStatus[0] = "active";
      if (!this.showElmNexusTabDetails) {
        setTimeout(() => {
          this.showElmNexusTabDetails = false;
          document.body.style.overflowY = "auto";
          item.isActive = false;
          const element =
            this.el.nativeElement.querySelector(".p-menuitem-link");
          if (element) {
            this.renderer.setStyle(element, "background-color", "inherit");
          }
          this.cdr.detectChanges();
        }, 500);
      }
      document.body.style.overflowY = this.showElmNexusTabDetails
        ? "hidden"
        : "auto";
    } else if (item.label === "navbar.report") {
      this.showReportTabDetails = !this.showReportTabDetails;
      this.showServicesTabDetails = false;
      this.showElmNexusTabDetails = false;
      this.showSupportTabDetails = false;
      if (!this.showReportTabDetails) {
        setTimeout(() => {
          this.showReportTabDetails = false;
          document.body.style.overflowY = "auto";
          item.isActive = false;
          const element =
            this.el.nativeElement.querySelector(".p-menuitem-link");
          if (element) {
            this.renderer.setStyle(element, "background-color", "inherit");
          }
          this.cdr.detectChanges();
        }, 500);
      }
      document.body.style.overflowY = this.showReportTabDetails
        ? "hidden"
        : "auto";
    } else if (item.label === "navbar.800_support") {
      this.showSupportTabDetails = !this.showSupportTabDetails;
      this.showServicesTabDetails = false;
      this.showElmNexusTabDetails = false;
      this.showReportTabDetails = false;
      if (!this.showSupportTabDetails) {
        setTimeout(() => {
          this.showSupportTabDetails = false;
          document.body.style.overflowY = "auto";
          item.isActive = false;
          const element =
            this.el.nativeElement.querySelector(".p-menuitem-link");
          if (element) {
            this.renderer.setStyle(element, "background-color", "inherit");
          }
          this.cdr.detectChanges();
        }, 500);
      }
      document.body.style.overflowY = this.showSupportTabDetails
        ? "hidden"
        : "auto";
    } else {
      this.showServicesTabDetails = false;
      this.showElmNexusTabDetails = false;
      this.showReportTabDetails = false;
      this.showSupportTabDetails = false;
      document.body.style.overflowY = "auto";
    }
    this.showNotificationList = false;
    this.dropDownFlag = false;
  }

  onCategoryClick(index: number) {
    this.selectedCategory = index;
    this.categoryStatus = this.categoryStatus.map((_, i) =>
      i === index ? "active" : "inactive",
    );
    this.categoryStatus[index] = this.categoryStatus[index].replace(
      "inactive",
      "active",
    );
  }

  onClickServicesItems(routerLink: string) {
    this.showSearchMenu = false;
    this.showElmNexusSearchMenu = false;
    this.dropDownFlag = false;
    this.showElmNexusTabDetails = false;
    document.body.style.overflowY = "auto";
    const category = this.getCategoryByRoute(routerLink);
    if (category) {
      this.router.navigate([`/${category}/${routerLink}`]);
      return;
    }
    this.router.navigate([`/${routerLink}`]);
  }
  /**
   * Locally declared services carry a translation key where the API sends a
   * literal name, so matching happens on the text the user actually reads:
   * `instant` hands back its argument unchanged when it is not a known key.
   */
  private resolveServiceName(name: string): string {
    const resolved = this._translate.instant(name);
    return typeof resolved === "string" ? resolved : name;
  }

  onServicesSearch(event: string) {
    const term = event.toLowerCase();
    const matches = (name: string) =>
      this.resolveServiceName(name).toLowerCase().includes(term);

    this.searchMenu =
      event === ""
        ? this.filteredServices
        : this.filteredServices.filter((category) =>
            this.lang == Language.EN
              ? matches(category.service_name_en)
              : matches(category.service_name_ar),
          );

    if (this.searchMenu.length == 0) {
      this.searchMenu = this.filteredServices.filter((category) =>
        this.lang == Language.EN
          ? matches(category.service_name_ar)
          : matches(category.service_name_en),
      );
    }

    this.showSearchMenu = !(event == "" || this.searchMenu.length == 0);
  }
  openDropDownList() {
    this.showServicesTabDetails = false;
    this.showElmNexusTabDetails = false;
    this.showReportTabDetails = false;
    this.showSupportTabDetails = false;
    this.showNotificationList = false;
    this.dropDownFlag = !this.dropDownFlag;
  }

  openNotificationList() {
    this.showServicesTabDetails = false;
    this.showElmNexusTabDetails = false;
    this.showReportTabDetails = false;
    this.showSupportTabDetails = false;
    this.dropDownFlag = false;
    this.showNotificationList = !this.showNotificationList;
  }

  getAllNotifications() {
    let headers: HttpHeaders = new HttpHeaders({
      formName: "Notification List Form",
      moduleName: "Notification List",
      pageNoAndName: "navbar_generic",
      appKey: "ACM",
    });
    this._notificationsService
      .getAllNotifications({ lang: this.lang, from: "" }, headers)
      .subscribe({
        next: (res) => {
          this.notifications = res;
          this.lastNotification = res.max_notifica_id ?? "";
        },
      });
  }

  readSingleNotification(notificationId: number) {
    let readSingleNotificationBody: ReadSingleNotificationReqBody = {
      notif_recid: notificationId,
      update_type: "single",
    };
    let headers = new HttpHeaders({
      formName: "Update notification Status Form",
      moduleName: "Update notification Status",
      pageNoAndName: "navbar_generic",
      appKey: "ACM",
    });
    this._notificationsService
      .readNotificatin(readSingleNotificationBody, headers)
      .subscribe((res) => {
        this.getAllNotifications();
      });
  }

  readAllNotification() {
    let readAllNotificationBody: ReadAllNotificationReqBody = {
      max_notific_id: Number(this.lastNotification),
      update_type: "all",
    };
    let headers = new HttpHeaders({
      formName: "Update notification Status Form",
      moduleName: "Update notification Status",
      pageNoAndName: "navbar_generic",
      appKey: "ACM",
    });
    this._notificationsService
      .readNotificatin(readAllNotificationBody, headers)
      .subscribe((res) => {
        this.getAllNotifications();
      });
  }

  onClickedOutside() {
    if (this.showServicesTabDetails) {
      this.showServicesTabDetails = false;
      document.body.style.overflowY = "auto";
    }
    if (this.showElmNexusTabDetails) {
      this.showElmNexusTabDetails = false;
      document.body.style.overflowY = "auto";
    }
    if (this.showSupportTabDetails) {
      this.showSupportTabDetails = false;
      document.body.style.overflowY = "auto";
    }
  }

  goToDetailsPage(not_list: NotificationsList) {
    this.readSingleNotification(not_list.notification_id);
    localStorage.setItem(
      "mutable_context",
      not_list?.mutable_context ? not_list?.mutable_context : "",
    );
    if (not_list.task_id > 0) {
      this.router.navigate(["/main/Details"], {
        queryParams: {
          id: not_list.task_id,
          requestType: not_list.request_type,
          type: "task",
          requestId: not_list.request_id,
          internalDiscussion: not_list.internal_discussion_flag || false,
          mutableContext: not_list?.mutable_context
            ? not_list?.mutable_context
            : "",
        },
      });
    } else if (
      not_list.request_id > 0 &&
      (not_list.task_id <= 0 ||
        not_list.task_id == null ||
        not_list.task_id == undefined)
    ) {
      this.router.navigate(["/main/Details"], {
        queryParams: {
          id: not_list.recid,
          requestType: not_list.request_type,
          type: "request",
          requestId: not_list.request_id,
          internalDiscussion: not_list.internal_discussion_flag || false,
          mutableContext: not_list?.mutable_context
            ? not_list?.mutable_context
            : "",
        },
      });
    }
    this.showNotificationList = false;
  }

  /**
   * Backend may send placeholder strings ("null") instead of omitting web_report_url.
   * Only treat non-empty, non-placeholder values as real report URLs (exclude from services search list).
   */
  private hasMeaningfulWebReportUrl(url: string | null | undefined): boolean {
    if (url == null) return false;
    const trimmed = String(url).trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (lower === "null" || lower === "undefined" || lower === "none") {
      return false;
    }
    return true;
  }

  getDataNavbar() {
    let navBarReq: NavbarReq = {
      lang: Language.EN,
    };
    let navBarHeader: HttpHeaders = new HttpHeaders({
      formName: "Elm Services Form",
      moduleName: "Elm Services",
      pageNoAndName: "navbar_generic",
      appKey: "SEM",
    });
    forkJoin({
      navbar: this._navbar.getNavbarData(navBarReq, navBarHeader),
      additional: this._navbar.getAdditionalServices(
        { language: navBarReq.lang },
        navBarHeader,
      ),
    })
      .subscribe({
        next: ({ navbar, additional }) =>
          this.applyNavbarData(navbar, additional),
        error: () => this.showLocalServicesOnly(),
      });
  }

  applyNavbarData(navbar: NavbarRes, additional: AdditionalServicesRes): void {
    const res = this.mergeLocalServices(
      this.mergeAdditionalServices(navbar, additional),
    );
    this.registerRemoteServices(res.elmservices);
    this.subItemsOfServices = this.transformServicesData(res);
    this.filteredServices = res.elmservices.filter(
      (service) => !this.hasMeaningfulWebReportUrl(service.web_report_url),
    );
    this.searchMenu = this.filteredServices;

    // Initialize Elm Nexus Services dynamically from API response
    const nexusCategories = this.getElmNexusServicesCategory(res);

    if (nexusCategories && nexusCategories.length > 0) {
      this.subItemsOfInitiative = nexusCategories;

      // Create ElmService objects for Elm Nexus services for search functionality
      this.filteredInitiativeServices = nexusCategories.flatMap((category) =>
        category.items.map(
          (item) =>
            ({
              service_name_en: item.label,
              service_name_ar: item.labelar,
              service_description_en: item.service_description_en,
              service_description_ar: item.service_description_ar,
              routerlink: item.routerLink,
              service_category_key: "NXS",
              service_activation: true,
              service_key: item.routerLink.toUpperCase(),
            }) as ElmService,
        ),
      );

      this.initiativeSearchMenu = this.filteredInitiativeServices;
    } else {
      // Fallback if Nexus panel has no categories
      this.subItemsOfInitiative = [];
      this.filteredInitiativeServices = [];
      this.initiativeSearchMenu = [];
    }

    this.subItemsOfReport = this.transformReportsData(res);
    this.subItemsOfSupport = this.transformSupportData(res);
    this.categoryStatus = new Array(this.subItemsOfServices.length).fill(
      "inactive",
    );
    this.categoryStatus[0] = "active";
    if (res.elmservices) {
      this._navbar.setApiResponse(res.elmservices);
      this.storeRouterLinks(res.elmservices);
    }
  }

  /**
   * The whole mega-menu is built from the `Elm Services` response, so when that
   * call fails the services this frontend declares itself would disappear along
   * with it. Rebuild the Services panel from those alone.
   *
   * The report, support and Nexus panels stay empty and the favourites cache is
   * left alone: they have no local entries to fall back on, and publishing a
   * local-only list through `setApiResponse` would tell the home page that no
   * service is popular.
   */
  showLocalServicesOnly(): void {
    const res = this.mergeLocalServices({
      createdBy: "",
      createdById: "",
      createdDate: "",
      recId: 0,
      meetingParameters: {},
      servicescategor: [],
      login_user_id: "",
      elmservices: [],
    });

    this.subItemsOfServices = this.transformServicesData(res);
    this.filteredServices = res.elmservices;
    this.searchMenu = this.filteredServices;
    this.categoryStatus = new Array(this.subItemsOfServices.length).fill(
      "inactive",
    );
    if (this.categoryStatus.length > 0) {
      this.categoryStatus[0] = "active";
    }
  }

  transformServicesData(responseData: NavbarRes): NavbarCategory[] {
    return responseData.servicescategor
      .filter((c) => c.navigation_bar_panel_en == "Services")
      .map((category: ServicesCategory) => {
        const categoryServices = responseData.elmservices
          .filter(
            (service: ElmService) =>
              service.service_category_key === category.category_key &&
              service.service_activation,
          )
          .map((service: ElmService) => ({
            label: service.service_name_en,
            labelar: service.service_name_ar,
            service_description_en: service.service_description_en,
            service_description_ar: service.service_description_ar,
            routerLink: service.routerlink ?? "",
          }));
        return {
          label: category.category_name_en,
          labelar: category.category_name_ar,
          imageIcon: category.category_icon_class,
          className: category.background_color,
          disabled: !category.category_activation,
          web_category_icon: category.web_category_icon,
          items: categoryServices,
        };
      })
      .filter((category) => category.items.length > 0);
  }

  transformReportsData(responseData: NavbarRes): NavbarCategory[] {
    localStorage.setItem("reportLinks", "");

    let x = responseData.servicescategor
      .filter((c) => c.navigation_bar_panel_en == "Reports")
      .map((category: ServicesCategory) => {
        const categoryServices = responseData.elmservices
          .filter(
            (service: ElmService) =>
              service.service_category_key === category.category_key &&
              service.service_activation &&
              service.report_channel != "mob",
          )
          .map((service: ElmService) => {
            const serviceKey = service.service_key;
            const link = service.web_report_url ?? "";

            this._dashboardService.setReportLink(
              serviceKey,
              JSON.stringify({ reportLink: link, site: service.site_name }),
            );

            return {
              label: service.service_name_en,
              labelar: service.service_name_ar,
              routerLink: link,
              service_key: serviceKey,
            };
          });
        return {
          label: category.category_name_en,
          labelar: category.category_name_ar,
          imageIcon: category.category_icon_class,
          className: category.background_color,
          disabled: !category.category_activation,
          web_category_icon: category.web_category_icon,
          items: categoryServices,
        };
      });
    return x;
  }

  transformSupportData(responseData: NavbarRes): NavbarCategory[] {
    return responseData.servicescategor
      .filter((c) => c.navigation_bar_panel_en == "support")
      .map((category: ServicesCategory) => {
        const categoryServices = responseData.elmservices
          .filter(
            (service: ElmService) =>
              service.service_category_key === category.category_key &&
              service.service_activation,
          )
          .map((service: ElmService) => ({
            label: service.service_name_en,
            labelar: service.service_name_ar,
            service_description_en: service.service_description_en,
            service_description_ar: service.service_description_ar,
            routerLink: service.routerlink ?? "",
          }));
        return {
          label: category.category_name_en,
          labelar: category.category_name_ar,
          imageIcon: category.category_icon_class,
          className: category.background_color,
          disabled: !category.category_activation,
          web_category_icon: category.web_category_icon,
          items: categoryServices,
        };
      });
  }

  getElmNexusServicesCategory(responseData: NavbarRes): NavbarCategory[] {
    return responseData.servicescategor
      .filter((c) => c.navigation_bar_panel_en == "Nexus")
      .map((category: ServicesCategory) => {
        const categoryServices = responseData.elmservices
          .filter(
            (service: ElmService) =>
              service.service_category_key === category.category_key &&
              service.service_activation,
          )
          .map((service: ElmService) => ({
            label: service.service_name_en,
            labelar: service.service_name_ar,
            service_description_en: service.service_description_en,
            service_description_ar: service.service_description_ar,
            routerLink: service.routerlink ?? "",
          }));
        return {
          label: category.category_name_en,
          labelar: category.category_name_ar,
          imageIcon: category.category_icon_class,
          className: category.background_color,
          disabled: !category.category_activation,
          web_category_icon: category.web_category_icon,
          items: categoryServices,
        };
      });
  }

  /**
   * Merges the authorized AHAD dashboards from the additionalservices API into
   * the main navbar response. Both the services and their categories must be
   * merged: the Services mega-menu is built from `servicescategor`, so without
   * the matching categories the appended services would never be displayed.
   * De-duplicated by key, keeping the main navbar copy on collision.
   */
  mergeAdditionalServices(
    navbar: NavbarRes,
    additional: AdditionalServicesRes,
  ): NavbarRes {
    const existingServiceKeys = new Set(
      navbar.elmservices.map((service) => service.service_key),
    );
    const additionalServices: ElmService[] = (additional.Services ?? [])
      .filter((service) => !existingServiceKeys.has(service.service_key))
      .map((service) => ({
        ...service,
        site_name: service.site_name ?? service.routerlink ?? "",
      }));

    const existingCategoryKeys = new Set(
      navbar.servicescategor.map((category) => category.category_key),
    );
    const additionalCategories: ServicesCategory[] = (
      additional.categories ?? []
    )
      .filter((category) => !existingCategoryKeys.has(category.category_key))
      .map((category) => ({
        ...category,
        category_icon_class: category.category_icon_class ?? "",
      }));

    return {
      ...navbar,
      elmservices: [...navbar.elmservices, ...additionalServices],
      servicescategor: [...navbar.servicescategor, ...additionalCategories],
    };
  }

  /**
   * Adds the services this frontend declares itself (see
   * `local-navbar-services.ts`) to the API response, so the mega-menu, the
   * search list and the favourites cache pick them up through the same path as
   * the API-published ones. The API wins on a key collision, which makes each
   * local entry disappear on its own the moment the backend starts sending it.
   *
   * They go in front rather than at the end because both surfaces that list
   * them are clipped: the category rail stops at 459px and the search results
   * at 250px, so an entry appended after a dozen API categories only exists for
   * whoever thinks to scroll.
   */
  mergeLocalServices(navbar: NavbarRes): NavbarRes {
    const existingServiceKeys = new Set(
      navbar.elmservices.map((service) => service.service_key),
    );
    const existingCategoryKeys = new Set(
      navbar.servicescategor.map((category) => category.category_key),
    );

    return {
      ...navbar,
      elmservices: [
        ...LocalNavbarServices.filter(
          (service) => !existingServiceKeys.has(service.service_key),
        ),
        ...navbar.elmservices,
      ],
      servicescategor: [
        ...LocalNavbarCategories.filter(
          (category) => !existingCategoryKeys.has(category.category_key),
        ),
        ...navbar.servicescategor,
      ],
    };
  }

  /**
   * Micro-app services are identified by a `routerlink` that matches a known
   * remote site (e.g. "AHAD"). We cache the site's federation config and rewrite
   * the `routerlink` to `remote/<site>/<service_key>` so all existing navigation
   * paths (mega-menu, search, sidebar) route to the shared remote dispatcher,
   * carrying the per-dashboard `service_key` the remote needs to render.
   */
  registerRemoteServices(elmservices: ElmService[]): void {
    if (!elmservices) return;
    elmservices.forEach((service) => {
      const site = service.routerlink;
      if (isRemoteSite(site)) {
        this._navbar.setRemoteConfig(
          site!,
          buildRemoteConfig(site!, service.remote_entery_url)
        );
        service.routerlink = `remote/${site}/${service.service_key}`;
      }
    });
  }

  storeRouterLinks(elmservices: ElmService[]): void {
    const routerLinks = elmservices
      .filter((service) => !!service.routerlink)
      .map((service) => service.routerlink!);
    localStorage.setItem("routerLinks", JSON.stringify(routerLinks));
  }

  getCategoryByRoute(route: string): string | null {
    for (const category of RouterConstant.Routes) {
      const categoryName = Object.keys(category)[0] as keyof typeof category;
      if (
        (category as { [key: string]: string[] })[categoryName].includes(route)
      ) {
        return categoryName;
      }
    }
    return null;
  }
}

export interface DropDownList {
  label?: string;
  icon?: string;
  routerLink?: string;
  clickFunction: () => void;
}
