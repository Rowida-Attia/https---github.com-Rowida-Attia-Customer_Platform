import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  Renderer2,
  ViewChild,
} from "@angular/core";
import WaveSurfer from "wavesurfer.js";
import { TimerPipe } from "../../../Pipes/timer.pipe";
import { Requestdiscussi } from "../../../api/types/details/discussion.type";
import { Language } from "../../../enums/language.enum";

@Component({
  selector: "app-audio-chat",
  standalone: true,
  imports: [TimerPipe],
  templateUrl: "./audio-chat.component.html",
  styleUrl: "./audio-chat.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudioChatComponent implements AfterViewInit, OnDestroy {
  @Input() message?: Requestdiscussi;
  @Input() lang: Language = Language.EN;
  readonly Language = Language;
  @ViewChild("waveform") waveform!: ElementRef;
  @ViewChild("duration") durationElement!: ElementRef;
  @ViewChild("playButton") playButton!: ElementRef;
  @ViewChild("pauseButton") pauseButton!: ElementRef;
  public waveSurfer?: WaveSurfer;

  constructor(private readonly renderer: Renderer2) {}

  ngAfterViewInit(): void {
    this.wavesurferOptions.url = this.message?.attachment ?? "";
    this.createWave();
  }

  formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const secondsRemainder = Math.round(seconds) % 60;
    const paddedSeconds = `0${secondsRemainder}`.slice(-2);
    return `${minutes}:${paddedSeconds}`;
  };

  createWave() {
    let session_token = localStorage.getItem("session_token");
    let sessionTokenValue = session_token && JSON.parse(session_token);
    this.waveSurfer = WaveSurfer.create({
      ...this.wavesurferOptions,
      fetchParams: {
        headers: { SessionToken: `${sessionTokenValue}` },
      },
      backend: "WebAudio",
      container: this.waveform.nativeElement,
    });

    this.renderer.setStyle(this.pauseButton.nativeElement, "display", "none");

    this.waveSurfer.on("decode", (duration: number) => {
      this.renderer.setProperty(
        this.durationElement.nativeElement,
        "textContent",
        this.formatTime(duration)
      );
    });

    this.waveSurfer.on("finish", () => {
      this.showPlayButton();
      this.waveSurfer?.seekTo(0);
    });
  }

  wavesurferOptions = {
    backgroundColor: 'var(--bg-neutral-light-gray)',
    cursorColor: 'var(--black-color)',
    progressColor: 'var(--text-dark-gray)',
    waveColor: 'var(--text-dark-blue)',
    barGap: 7,
    barHeight: 1,
    barMinHeight: 1,
    barWidth: 2,
    normalize: true,
    height: 40,
    splitChannelsOptions: {
      overlay: false,
      relativeNormalization: false,
    },
    cursorWidth: 2,
    url: "",
    partialRender: true,
    responsive: true,
    rtl: true,
  };

  playPause(): void {
    if (this.waveSurfer) {
      if (this.waveSurfer.isPlaying()) {
        this.pause();
      } else {
        this.play();
      }
    }
  }

  play() {
    let elements = document.getElementsByClassName(
      "fa-circle-pause"
    ) as unknown as HTMLElement[];
    for (let item of elements) {
      item.click();
    }
    this.waveSurfer?.play();
    this.showPauseButton();
  }

  pause() {
    this.waveSurfer?.pause();
    this.showPlayButton();
  }

  showPlayButton() {
    this.renderer.setStyle(
      this.playButton.nativeElement,
      "display",
      "inline-block"
    );
    this.renderer.setStyle(this.pauseButton.nativeElement, "display", "none");
  }

  showPauseButton() {
    this.renderer.setStyle(this.playButton.nativeElement, "display", "none");
    this.renderer.setStyle(
      this.pauseButton.nativeElement,
      "display",
      "inline-block"
    );
  }

  ngOnDestroy(): void {
    this.waveSurfer?.destroy();
  }
}
