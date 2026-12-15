import type { BasaltApi } from '../electron/preload';

declare global {
  interface Window {
    basalt: BasaltApi;
  }
}

export {};
