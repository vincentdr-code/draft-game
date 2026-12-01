// Global API exposed by the Beacon NPS widget loader (beacon-project nps/app/static/widget.js).
interface BeaconNPSApi {
  show(options?: { intent?: string; meta?: Record<string, unknown>; userId?: string; force?: boolean }): void;
  hide(): void;
  setContext(context: { intent?: string; meta?: Record<string, unknown> }): void;
}

interface Window {
  BeaconNPS?: BeaconNPSApi;
}
