import { Injectable } from '@angular/core';

export type GoogleMapsLibrary = 'marker' | 'places' | 'geometry' | 'visualization' | 'drawing';

export interface GoogleMapsLoadOptions {
  apiKey?: string;
  v?: string;
  libraries?: GoogleMapsLibrary[];
  language?: string;
  region?: string;
}

declare global {
  interface Window {
    __googleMapsApiLoaded?: () => void;
    // Defined as `any` to avoid forcing types before the script is loaded.
    google?: any;
  }
}

@Injectable({
  providedIn: 'root'
})
export class GoogleMapsLoaderService {
  private loadingPromise: Promise<void> | null = null;

  load(options: GoogleMapsLoadOptions = {}): Promise<void> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('Google Maps is only available in the browser.'));
    }

    if (window.google?.maps) {
      return Promise.resolve();
    }

    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps-js-api="true"]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Failed to load Google Maps JS API.')));
        return;
      }

      const params = new URLSearchParams();
      if (options.apiKey) params.set('key', options.apiKey);
      // Recommended by Google Maps JS API to optimize loading behavior.
      params.set('loading', 'async');
      params.set('v', options.v ?? 'weekly');
      if (options.libraries?.length) params.set('libraries', options.libraries.join(','));
      if (options.language) params.set('language', options.language);
      if (options.region) params.set('region', options.region);
      params.set('callback', '__googleMapsApiLoaded');

      // Load via dynamic script injection (do not hardcode API keys in the repo).
      const script = document.createElement('script');
      script.dataset['googleMapsJsApi'] = 'true';
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;

      window.__googleMapsApiLoaded = () => {
        // Clean up the global callback to avoid leaking globals.
        try {
          delete window.__googleMapsApiLoaded;
        } catch {
          window.__googleMapsApiLoaded = undefined;
        }
        resolve();
      };

      script.addEventListener('error', () => {
        reject(new Error('Failed to load Google Maps JS API (network/script error).'));
      });

      document.head.appendChild(script);
    });

    return this.loadingPromise;
  }
}
