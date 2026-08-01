import { Component, Input } from "@angular/core";
import { ServiceURL } from "../../../core/service/service-url";
import { Attachment } from "../../../api/types/business-and-support/facility-and-admin.type";
import { NgIf } from "@angular/common";
import { TypographyComponent } from "../Typography/Typography.component";

@Component({
  selector: "app-download-file",
  standalone: true,
  imports: [NgIf, TypographyComponent],
  templateUrl: "./download-file.component.html",
  styleUrl: "./download-file.component.scss",
})
export class DownloadFileComponent {
  @Input() title!: string;
  @Input() subtitle?: string | null;
  @Input() cardStyle: "primary" | "melrose" = "primary";
  @Input() file!: Attachment;
  sessionToken: string = "";

  constructor(private readonly _serviceUrls: ServiceURL) {
    let sessionFormSessionToken = localStorage.getItem("session_token");
    if (sessionFormSessionToken) {
      this.sessionToken = JSON.parse(sessionFormSessionToken);
    }
  }

  downloadFile(file: Attachment, fileName: string | null) {
    const link = `${this._serviceUrls.baseUrl}utils/download/attachment/${file.attachment_id_uuid}/${file.attachment_uda_id_uuid}`;

    fetch(link, {
      method: "GET",
      headers: {
        SessionToken: this.sessionToken || "",
      },
    })
      .then((response) => response.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName ?? "download";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      })
      .catch((err) => "");
  }
}
