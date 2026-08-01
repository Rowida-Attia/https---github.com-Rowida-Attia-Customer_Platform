import {
  Component,
  ElementRef,
  EventEmitter,
  Output,
  Input,
  ViewChild,
  forwardRef,
} from "@angular/core";
import { FileUploadModule } from "primeng/fileupload";
import { ButtonModule } from "primeng/button";
import { BadgeModule } from "primeng/badge";
import { ProgressBarModule } from "primeng/progressbar";
import { HttpClientModule, HttpHeaders } from "@angular/common/http";
import { CommonModule, NgClass } from "@angular/common";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import { TranslateModule } from "@ngx-translate/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { AttachmentsService } from "../../../api/service/generic/attachments.service";
import { typesOfUploadedFiles } from "../../../shared/constants/attachment";

@Component({
  selector: "app-upload-file",
  standalone: true,
  imports: [
    FileUploadModule,
    ButtonModule,
    BadgeModule,
    ProgressBarModule,
    ToastModule,
    HttpClientModule,
    CommonModule,
    TranslateModule,
    NgClass,
  ],
  providers: [
    MessageService,
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UploadFileComponent),
      multi: true,
    },
  ],
  templateUrl: "./upload-file.component.html",
  styleUrl: "./upload-file.component.scss",
})
export class UploadFileComponent implements ControlValueAccessor {
  private static _instanceCounter = 0;
  readonly inputId = `upload-file-input-${UploadFileComponent._instanceCounter++}`;

  @ViewChild('fileInputRef') private fileInputRef?: ElementRef<HTMLInputElement>;

  @Input() allowedTypes: typesOfUploadedFiles[] = [
    "application/pdf",
    "image/jpeg",
    "image/gif",
    "image/png",
    "image/jpg",
    "image/webP",
    "image/bmp",
    "image/svg",
  ];
  @Input() reqId: number = 0;
  @Input() apiUrl: string = "";
  @Input() subTitle: string = "";
  @Input() title: string = "generic_components.file";
  @Input() hasSubTitle: boolean = false;
  @Input() isIBANSubtitle: boolean = false;
  @Input() isDepartmentSubtitle: boolean = false;
  @Input() acceptMultiple: boolean = false;
  @Input() isRequired: boolean = false;
  @Input() isSchoolAllowanceFormBody: boolean = false;
  @Input() isProfilePictureValidation: boolean = false;
  @Input() fileTitle: string = "";
  @Input() maxFileSize: number = 8;
  @Input() maxFileSizeMeasure: string = "MB";
  @Input() allowMultipleSelectionPerPopup: boolean = false;
  @Input() isDisabled: boolean = false;
  @Output() selectFile = new EventEmitter<File[] | File>();
  @Output() submitSchoolAllwanceAiApi = new EventEmitter<any>();
  @Output() validateProfilePictureAi = new EventEmitter<any>();
  @Output() setError = new EventEmitter<string | null>();
  @Output() deleteFileEvent = new EventEmitter<void>();
  isError: boolean = false;
  invalidFileType: boolean = false;
  invalidFileSize: boolean = false;
  uploadedFilesList: FileWithRecId[] = [];
  deletedFilesList: FileWithRecId[] = [];
  uploadedFilesListForSubmit: FileWithRecId[] = [];
  private onChange: any = () => { };
  private onTouched: any = () => { };

  constructor(private readonly _AttachmentsDeleteService: AttachmentsService) { }

  writeValue(obj: any): void {
    // Clear existing files when new value is set
    if (obj === null || obj === undefined) {
      this.uploadedFilesList = [];
      this.uploadedFilesListForSubmit = [];
      return;
    }

    // Handle array of files - keep File references for submit (do not JSON.stringify)
    if (obj instanceof Array && obj.length > 0) {
      this.uploadedFilesList = [];
      const filesForSubmit: FileWithRecId[] = [];
      for (let file of obj) {
        if (file instanceof File) {
          this.uploadedFilesList.push({
            name: file.name,
            size: file.size,
            type: file.type,
            lastModified: file.lastModified,
            recId: (file as any).recId || 0,
          } as FileWithRecId);
          filesForSubmit.push(file as FileWithRecId);
        } else if (file && typeof file === "object" && "name" in file) {
          this.uploadedFilesList.push({
            name: file.name,
            size: file.size,
            type: file.type,
            lastModified: file.lastModified,
            recId: (file as any).recId || 0,
          } as FileWithRecId);
          // plain object from form - no File ref to add to filesForSubmit
        }
      }
      this.uploadedFilesList = this.filterUniqueFiles(this.uploadedFilesList);
      this.uploadedFilesListForSubmit =
        filesForSubmit.length > 0
          ? this.filterUniqueFiles(filesForSubmit as FileWithRecId[])
          : [];
    }
    // Handle single File object - keep reference for submit
    else if (obj instanceof File && obj != null) {
      this.uploadedFilesList = [
        {
          name: obj.name,
          size: obj.size,
          type: obj.type,
          lastModified: obj.lastModified,
          recId: (obj as any).recId || 0,
        } as FileWithRecId,
      ];
      this.uploadedFilesListForSubmit = [obj as FileWithRecId];
    }
    // Handle FileWithRecId / plain object (from form control) - no File ref to keep
    else if (obj && typeof obj === "object" && obj.name && obj.size) {
      this.uploadedFilesList = [
        {
          name: obj.name,
          size: obj.size,
          type: obj.type,
          lastModified: obj.lastModified,
          recId: (obj as any).recId || 0,
        } as FileWithRecId,
      ];
      this.uploadedFilesListForSubmit =
        obj instanceof File ? [obj as FileWithRecId] : [];
    }
  }

  updateFiles(files: any) {
    this.uploadedFilesList = [];
    if (files instanceof Array && files.length > 0) {
      for (let file of files) {
        this.uploadedFilesList.push({
          name: file.name,
          size: file.size,
          type: file.type,
          lastModified: file.lastModified,
          recId: file.recId,
        } as FileWithRecId);
      }
      this.uploadedFilesList = this.filterUniqueFiles(this.uploadedFilesList);
      this.uploadedFilesListForSubmit = JSON.parse(
        JSON.stringify(this.uploadedFilesList)
      );
    } else if (files instanceof File && files != null) {
      this.uploadedFilesList.push({
        name: files.name,
        size: files.size,
        type: files.type,
        lastModified: files.lastModified,
      } as FileWithRecId);
      this.uploadedFilesListForSubmit = JSON.parse(
        JSON.stringify(this.uploadedFilesList)
      );
    } else {
      this.uploadedFilesList = [];
      this.uploadedFilesListForSubmit = [];
    }
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  filterUniqueFiles(files: FileWithRecId[]): FileWithRecId[] {
    const uniqueFiles: FileWithRecId[] = [];
    const fileMap = new Map<string, FileWithRecId>();

    files.forEach((file) => {
      const key = `${file.name}_${file.size}_${file.type}_${file.lastModified}_${file.recId}`;
      if (!fileMap.has(key)) {
        fileMap.set(key, file);
        uniqueFiles.push(file);
      }
    });

    return uniqueFiles;
  }

  onFileSelected(event: any) {
    const files = event.target.files;
    if (files) {
      if (this.acceptMultiple) {
        this.uploadedFilesList = this.filterUniqueFiles(this.uploadedFilesList);
        for (let selectedFile of files) {
          if (!this.isDuplicateFile(selectedFile)) {
            this.checkEachFile(selectedFile);
          }
        }
      } else {
        if (this.uploadedFilesList && this.uploadedFilesList.length > 0) {
          this.deletedFilesList.push(this.uploadedFilesList[0]);
        }
        this.deleteAllFiles();
        if (!this.isDuplicateFile(files[0])) {
          this.checkEachFile(files[0]);
        }
      }

      if (this.fileInputRef?.nativeElement) {
        this.fileInputRef.nativeElement.value = "";
      }
    }
  }

  isDuplicateFile(file: File): boolean {
    return this.uploadedFilesList.some(
      (existingFile) =>
        existingFile.name === file.name &&
        existingFile.size === file.size &&
        existingFile.lastModified === file.lastModified
    );
  }

  checkEachFile(file: FileWithRecId) {
    this.isError = false;
    this.invalidFileType = false;
    this.invalidFileSize = false;
    if (
      file &&
      this.allowedTypes.includes(file.type as typesOfUploadedFiles) &&
      !file.name.includes(".jfif")
    ) {
      if (file.size <= this.maxFileSize * 1024 * 1024) {
        let defaultConfig: HttpHeaders = new HttpHeaders({
          enctype: "multipart/form-data",
        });
        let formDataBody: FormData = new FormData();
        formDataBody.append("file", file);
        formDataBody.append("objectId", `1`);
        formDataBody.append(
          "attachmentUdaId",
          `${this._AttachmentsDeleteService.validateAttachmentUDID}`
        );

        this.uploadedFilesListForSubmit.push(file);
        this.uploadedFilesList = this.uploadedFilesListForSubmit;
        if (this.isSchoolAllowanceFormBody) {
          this.submitSchoolAllwanceAiApi.emit(file);
        } else if (this.isProfilePictureValidation) {
          this.validateProfilePictureAi.emit(file);
          this.selectFile.emit(this.uploadedFilesListForSubmit[0]);
        } else {
          this._AttachmentsDeleteService
            .submitAttachment(formDataBody, defaultConfig)
            .subscribe(
              () => {
                this.setError.emit(null);
                this.uploadedFilesListForSubmit = this.filterUniqueFiles(
                  this.uploadedFilesListForSubmit
                );
                if (this.acceptMultiple) {
                  this.selectFile.emit(this.uploadedFilesListForSubmit);
                } else {
                  this.selectFile.emit(this.uploadedFilesListForSubmit[0]);
                  this.uploadedFilesList = this.uploadedFilesListForSubmit;
                }
              },
              () => {
                this.invalidFileType = true;
                this.isError = true;
                this.setError.emit("wrong file type");
              }
            );
        }
      } else {
        this.invalidFileSize = true;
        this.isError = true;
        this.setError.emit(`${this.maxFileSize}${this.maxFileSizeMeasure}`);
      }
    } else {
      this.invalidFileType = true;
      this.isError = true;
      this.setError.emit("wrong file type");
    }
  }

  deleteAllFiles() {
    this.uploadedFilesList = [];
    this.uploadedFilesListForSubmit = [];
  }

  deleteFile(file: FileWithRecId) {
    const idx = this.uploadedFilesList.indexOf(file);
    if (idx !== -1) {
      this.uploadedFilesList.splice(idx, 1);
      if (idx < this.uploadedFilesListForSubmit.length) {
        this.uploadedFilesListForSubmit.splice(idx, 1);
      }
    }
    if (this.acceptMultiple) {
      this.selectFile.emit(this.uploadedFilesListForSubmit);
    } else {
      this.selectFile.emit(
        this.uploadedFilesListForSubmit.length
          ? this.uploadedFilesListForSubmit[0]
          : ([] as FileWithRecId[])
      );
    }
  }

  deleteAttachment(file: FileWithRecId) {
    this.deletedFilesList.push(file);
    this.deleteFile(file);
  }

  triggerFileUpload() {
    if (this.isDisabled) {
      return;
    }
    this.fileInputRef?.nativeElement.click();
  }

  get canSelectMultipleFilesPerPopup(): boolean {
    return this.acceptMultiple && this.allowMultipleSelectionPerPopup;
  }

  deleteFilesList() {
    let recId: number = 0;
    if (Array.isArray(this.deletedFilesList)) {
      this.deletedFilesList.forEach((file) => {
        if ("recId" in file && file.recId != undefined) {
          recId = file.recId;
          const url = `${this.apiUrl}${recId}`;
          this._AttachmentsDeleteService.deleteAttachment(url).subscribe({
            next: (res) => { },
          });
        }
      });
    }
  }
}

interface FileWithRecId extends File {
  recId: number;
}
