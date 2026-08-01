import { Component, EventEmitter, Input, OnInit, Output } from "@angular/core";
import { TranslateModule } from "@ngx-translate/core";
import { CommonModule, NgFor, NgIf, Location } from "@angular/common";
import { ActivatedRoute, RouterModule } from "@angular/router";
import { AddFavoriteRequest } from "../../../api/types/generic/favorite.typs";
import { FavoriteService } from "../../../api/service/generic/favorite.service";
import { HttpHeaders } from "@angular/common/http";
import { Favorite } from "../../../shared/constants/favorite";
import { BreadcrumbConfig } from "../../../api/types/generic/breadcrumb.type";
import { MainService } from "../../service/main.service";
import { AuthServiceService } from "../../../api/service/generic/auth-service.service";
import { v4 as uuidv4 } from "uuid";
import { SwitchLangButtonComponent } from "../switch-lang-button/switch-lang-button.component";
import { LanguageService } from "../../service/language.service";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-breadcrumbs",
  standalone: true,
  imports: [
    TranslateModule,
    NgFor,
    NgIf,
    RouterModule,
    CommonModule,
    SwitchLangButtonComponent,
  ],
  templateUrl: "./breadcrumbs.component.html",
  styleUrl: "./breadcrumbs.component.scss",
})
export class BreadcrumbsComponent implements OnInit {
  @Input() id: number = 0;
  @Input() showFavorite: boolean = false;
  @Input() dynamicLinkTexts: BreadcrumbConfig[] = [];
  /** Emitted when a non-last crumb that has no route is clicked (in-place navigation). */
  @Output() crumbClick = new EventEmitter<BreadcrumbConfig>();
  isFavoriteService?: boolean = false;
  showBreadcrumbs: boolean = true;
  showTransalte: boolean = false;
  lang: Language = Language.EN;
  readonly Language = Language;
  constructor(
    private readonly _favoriteService: FavoriteService,
    public router: ActivatedRoute,
    private readonly _mainService: MainService,
    private readonly _authService: AuthServiceService,
    private readonly _location: Location,
    private readonly _languageService: LanguageService,
  ) {
    const currentRoute = _location.path().split("?")[0].split("/");
    const lastRoute = currentRoute.at(-1);
    if (lastRoute && !_authService.pageID.includes(lastRoute)) {
      _authService.pageID = `${lastRoute}-${uuidv4()}`;
    }
    let mobileRedirect = localStorage.getItem("mobileRedirect");
    if (mobileRedirect == "true") {
      this.showBreadcrumbs = false;
      this.showTransalte = false;
    }
  }

  ngOnInit(): void {
    let favorites = localStorage.getItem("favourites");
    if (favorites) {
      let leaveServiceObject = JSON.parse(favorites).find(
        (x: any) => x.id === this.id,
      );
      this.isFavoriteService = !!leaveServiceObject?.isFavourite;
    }
    this._languageService.language.subscribe((lang) => {
      this.lang = lang;
    });
  }

  toggleFavouriteService(isAdding: boolean) {
    let defaultConfig: HttpHeaders = new HttpHeaders({
      formName: isAdding
        ? "Favorite Services Form"
        : "Delete Favorite Service Form",
      moduleName: isAdding ? "Favorite Services" : "Delete Favorite Service",
      appKey: "ACM",
      pageNoAndName: "breadcrumbs_generic",
    });

    let body: AddFavoriteRequest = {
      sessionid: null,
      serviceid: String(this.id),
    };

    this._favoriteService
      .addRemoveFavouriteService(body, defaultConfig)
      .subscribe(() => {
        this.isFavoriteService = isAdding;
        let favorites = localStorage.getItem("favourites");
        if (favorites) {
          let favoritesJson = JSON.parse(favorites);
          favoritesJson.forEach((element: any) => {
            if (element.id === this.id) {
              element.isFavourite = isAdding;
            }
          });
          const index = Favorite.popularServices.findIndex(
            (element) => element.id === this.id,
          );

          Favorite.popularServices[index].isFavourite = isAdding;

          localStorage.setItem("favourites", JSON.stringify(favoritesJson));
        }
      });
  }
}
