import { Injectable } from '@angular/core';

export interface FakeMarkerDto {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
}

export interface FakeMarkersRequest {
  count: number;
}

@Injectable({
  providedIn: 'root'
})
export class FakeMarkersApiService {
  async fetchMarkers(req: FakeMarkersRequest): Promise<FakeMarkerDto[]> {
    const count = Math.max(1, Math.trunc(req.count));

    // Simulated latency (enough to show the flow without complicating the demo)
    await new Promise<void>((r) => setTimeout(() => r(), 80));

    const result: FakeMarkerDto[] = new Array(count);

    // Distribution target:
    // - 80% in Colombia (mostly around Medellín, plus other major cities)
    // - 10% in USA
    // - 10% in Mexico
    const regions = [
      {
        name: 'CO',
        weight: 0.8,
        centers: [
          { lat: 6.2442, lng: -75.5812 }, // Medellín
          { lat: 4.7110, lng: -74.0721 }, // Bogotá
          { lat: 3.4516, lng: -76.5320 }, // Cali
          { lat: 10.9685, lng: -74.7813 } // Barranquilla
        ],
        spreadLat: 1.1,
        spreadLng: 1.2
      },
      {
        name: 'US',
        weight: 0.1,
        centers: [
          { lat: 25.7617, lng: -80.1918 }, // Miami
          { lat: 34.0522, lng: -118.2437 }, // Los Angeles
          { lat: 40.7128, lng: -74.0060 } // New York
        ],
        spreadLat: 2.2,
        spreadLng: 2.6
      },
      {
        name: 'MX',
        weight: 0.1,
        centers: [
          { lat: 19.4326, lng: -99.1332 }, // Mexico City
          { lat: 25.6866, lng: -100.3161 }, // Monterrey
          { lat: 20.6597, lng: -103.3496 } // Guadalajara
        ],
        spreadLat: 1.6,
        spreadLng: 1.9
      }
    ] as const;

    // Generate in chunks to avoid freezing the main thread when the user requests 100k+.
    const chunkSize = 10_000;
    for (let i = 0; i < count; i++) {
      const { lat, lng } = this.randomPoint(regions);
      const id = String(i + 1);

      result[i] = {
        id,
        name: `Point ${id}`,
        description: 'Randomly generated marker for the demo.',
        lat,
        lng
      };

      if (i > 0 && i % chunkSize === 0) {
        await new Promise<void>((r) => setTimeout(() => r(), 0));
      }
    }

    return result;
  }

  private randomPoint(
    regions: ReadonlyArray<{
      weight: number;
      centers: ReadonlyArray<{ lat: number; lng: number }>;
      spreadLat: number;
      spreadLng: number;
    }>
  ): { lat: number; lng: number } {
    const region = this.weightedPick(regions);
    const center = region.centers[Math.floor(Math.random() * region.centers.length)];

    // Gaussian-ish distribution around a center.
    const lat = this.clampLat(center.lat + this.randn() * region.spreadLat);
    const lng = this.clampLng(center.lng + this.randn() * region.spreadLng);
    return { lat, lng };
  }

  private weightedPick<T extends { weight: number }>(items: ReadonlyArray<T>): T {
    const total = items.reduce((acc, x) => acc + x.weight, 0);
    let r = Math.random() * total;
    for (const item of items) {
      r -= item.weight;
      if (r <= 0) return item;
    }
    return items[items.length - 1];
  }

  private randn(): number {
    // Box–Muller transform
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  private clampLat(lat: number): number {
    return Math.max(-85, Math.min(85, lat));
  }

  private clampLng(lng: number): number {
    // Keep it simple for the demo.
    if (lng > 180) return lng - 360;
    if (lng < -180) return lng + 360;
    return lng;
  }
}
