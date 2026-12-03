interface VinexaSpeechAlternative {
  transcript: string;
}

interface VinexaSpeechResult {
  readonly 0: VinexaSpeechAlternative | undefined;
  readonly isFinal: boolean;
}

interface VinexaSpeechResultList {
  readonly length: number;
  readonly [index: number]: VinexaSpeechResult;
}

interface VinexaSpeechResultEvent extends Event {
  readonly results: VinexaSpeechResultList;
}

interface VinexaSpeechErrorEvent extends Event {
  readonly error: string;
}

export interface VinexaSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: VinexaSpeechResultEvent) => void) | null;
  onerror: ((event: VinexaSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface VinexaSpeechRecognitionConstructor {
  new (): VinexaSpeechRecognition;
}

declare global {
  interface Window {
    SpeechRecognition?: VinexaSpeechRecognitionConstructor;
    webkitSpeechRecognition?: VinexaSpeechRecognitionConstructor;
  }
}

export {};
