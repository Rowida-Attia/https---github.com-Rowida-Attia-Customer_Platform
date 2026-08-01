import { Component, OnInit } from "@angular/core";
import { delay } from "rxjs";
import { LoadingService } from "../../../core/service/loading.service";

@Component({
  selector: "app-loading-screen",
  standalone: true,
  imports: [],
  templateUrl: "./loading-screen.component.html",
  styleUrl: "./loading-screen.component.scss",
})
export class LoadingScreenComponent implements OnInit {
  isLoading: boolean = false;
  constructor(private readonly _LoadingService: LoadingService) {}

  ngOnInit(): void {
    this._LoadingService.loading$.pipe(delay(600)).subscribe({
      next: (res) => {
        this.isLoading = res;
      },
      error: (err) => {
        this.isLoading = false;
      },
    });
  }
}
