/// <reference types="vite/client" />
import type { BasaltApi } from '../electron/preload';
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

declare global {
  interface Window {
    basalt: BasaltApi;
  }
}

// Electron's <webview> tag — used to embed the engine console with a preload
// that seeds the LAN API key into the guest page before its scripts run.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        preload?: string;
      };
    }
  }
}

export {};
