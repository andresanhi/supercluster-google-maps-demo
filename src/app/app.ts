import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import type { FeatureCollection, Point } from 'geojson';

import { FakeMarkersApiService, type FakeMarkerDto } from './services/fake-markers-api.service';
import { GoogleMapsLoaderService } from './services/google-maps-loader.service';

@Component({
  selector: 'app-root',
  imports: [],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true })
  private readonly mapContainer!: ElementRef<HTMLDivElement>;

  protected readonly title = signal('Supercluster + Google Maps (demo)');
  protected readonly apiKey = signal('');
  protected readonly markerCount = signal(100000);
  protected readonly radiusPx = signal(80);
  protected readonly minZoom = signal(2);
  protected readonly maxZoom = signal(21);
  protected readonly status = signal('Ready. Configure and click “Load”.');
  protected readonly isBusy = signal(false);
  protected readonly mapInitialized = signal(false);

  private map: google.maps.Map | null = null;
  private infoWindow: google.maps.InfoWindow | null = null;
  private clusterer: { destroy?: () => void; getFeaturesBounds?: () => google.maps.LatLngBounds } | null = null;

  constructor(
    private readonly mapsLoader: GoogleMapsLoaderService,
    private readonly fakeApi: FakeMarkersApiService
  ) {}

  ngAfterViewInit(): void {
    // UX: if the user passes `?key=...` in the URL, use it (do not persist it).
    const keyFromUrl = new URLSearchParams(window.location.search).get('key');
    if (keyFromUrl) {
      this.apiKey.set(keyFromUrl);
    }
  }

  ngOnDestroy(): void {
    this.destroyClusterer();
  }

  protected onNumberInput(signalSetter: (v: number) => void, ev: Event, min = 0, max = Number.MAX_SAFE_INTEGER): void {
    const raw = (ev.target as HTMLInputElement).value;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(min, Math.min(max, Math.trunc(parsed)));
    signalSetter(clamped);
  }

  protected onTextInput(signalSetter: (v: string) => void, ev: Event): void {
    signalSetter((ev.target as HTMLInputElement).value);
  }

  protected async onLoadClick(): Promise<void> {
    if (this.isBusy()) return;

    const count = this.markerCount();
    if (count < 1) {
      this.status.set('Marker count must be >= 1.');
      return;
    }

    this.isBusy.set(true);
    this.status.set('Loading Google Maps…');

    try {
      await this.mapsLoader.load({
        apiKey: this.apiKey().trim() || undefined,
        libraries: ['marker'],
        v: 'weekly'
      });

      if (!this.map) {
        this.map = new google.maps.Map(this.mapContainer.nativeElement, {
          center: { lat: 6.2442, lng: -75.5812 },
          zoom: 5,
          minZoom: 2,
          maxZoom: 21,
          clickableIcons: false,
          streetViewControl: false,
          mapTypeControl: false
        });

        this.mapInitialized.set(true);
      }

      if (!this.infoWindow) {
        this.infoWindow = new google.maps.InfoWindow();
      }

      this.destroyClusterer();

      this.status.set(`Simulating API and generating ${count.toLocaleString()} points…`);
      const markers = await this.fakeApi.fetchMarkers({ count });

      this.status.set('Converting to GeoJSON…');
      const geoJson = this.toGeoJson(markers);

      this.status.set('Loading supercluster-googlemaps-adapter (lazy)…');
      await this.initClusterer(geoJson);

      // Fit bounds to dataset (if the adapter exposes bounds)
      const bounds = this.clusterer?.getFeaturesBounds?.();
      if (bounds && !bounds.isEmpty()) {
        this.map.fitBounds(bounds);
      }

      this.status.set('Done: clusters rendered.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.status.set(`Error: ${message}`);
      // eslint-disable-next-line no-console
      console.error(err);
    } finally {
      this.isBusy.set(false);
    }
  }

  private destroyClusterer(): void {
    try {
      this.clusterer?.destroy?.();
    } finally {
      this.clusterer = null;
    }
  }

  private toGeoJson(items: FakeMarkerDto[]): FeatureCollection<Point> {
    return {
      type: 'FeatureCollection',
      features: items.map((item) => ({
        type: 'Feature',
        id: item.id,
        geometry: {
          type: 'Point',
          coordinates: [item.lng, item.lat]
        },
        properties: {
          id: item.id,
          name: item.name,
          description: item.description
        }
      }))
    };
  }

  private async initClusterer(geoJson: FeatureCollection<Point>): Promise<void> {
    if (!this.map) throw new Error('Map not initialized.');

    // Important: DO NOT import the adapter at the top-level.
    // The package touches `google.maps.*` during module evaluation.
    // If you import it before Google Maps is loaded you will typically see:
    // - ReferenceError: google is not defined
    // - TypeError: Cannot read properties of undefined (reading 'maps')
    //
    // Additionally, the adapter is CommonJS, so depending on the bundler the export can appear
    // either as a named export or under `default`.
    const adapterModule: any = await import('supercluster-googlemaps-adapter');

    // The adapter is shipped as a UMD bundle. In CommonJS environments it often exports the loader class directly
    // (i.e., `module.exports = SuperClusterAdapterLoader`). Depending on the bundler, it may also be available as
    // a named export.
    const candidateLoader =
      adapterModule?.SuperClusterAdapterLoader ??
      adapterModule?.default?.SuperClusterAdapterLoader ??
      adapterModule?.default ??
      adapterModule;

    if (!candidateLoader?.getClusterer) {
      // eslint-disable-next-line no-console
      console.error('Adapter module shape:', adapterModule);
      throw new Error(
        'SuperClusterAdapterLoader.getClusterer is not available. ' +
          'Make sure Google Maps is loaded before importing the adapter, and that the adapter module export is resolved correctly.'
      );
    }

    const Clusterer = await candidateLoader.getClusterer();
    if (!Clusterer) throw new Error('Failed to load Clusterer from adapter.');

    const infoWindow = this.infoWindow!;

    const clusterer = new Clusterer.Builder(this.map)
      .withRadius(this.radiusPx())
      .withMinZoom(this.minZoom())
      .withMaxZoom(this.maxZoom())
      .withUpdateMarkerOptions((feature: any, marker: google.maps.Marker) => {
        // Attach feature properties to the marker so we can show them in the InfoWindow.
        marker.set('demo_props', feature?.properties ?? null);
        const isCluster = Boolean(feature?.properties?.cluster);
        if (!isCluster) {
          const title = feature?.properties?.name ?? `#${feature?.properties?.id ?? ''}`;
          return { title };
        }
        return null;
      })
      .withMarkerClick((marker: google.maps.Marker) => {
        const props = marker.get('demo_props') as { id?: string; name?: string; description?: string } | null;
        const name = props?.name ?? 'Marker';
        const description = props?.description ?? '';
        const id = props?.id ?? '';
        const content = `
          <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial;">
            <div style="font-weight: 600; margin-bottom: 4px;">${this.escapeHtml(name)}</div>
            <div style="margin-bottom: 6px;">${this.escapeHtml(description)}</div>
            <div style="opacity: .75; font-size: 12px;">id: ${this.escapeHtml(id)}</div>
          </div>
        `;
        infoWindow.setContent(content);
        infoWindow.open({
          map: this.map!,
          anchor: marker
        });
      })
      .build();

    clusterer.load(geoJson);
    this.clusterer = clusterer;
  }

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }
}
