import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  layouts: [] as Array<() => void>,
  effects: [] as Array<() => void>,
  watch: vi.fn(),
  clear: vi.fn(),
  record: vi.fn(),
}));
vi.mock("react", () => ({
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, vi.fn()],
  useLayoutEffect: (setup: () => (() => void) | void) => {
    const cleanup = setup(); if (cleanup) h.layouts.push(cleanup);
  },
  useEffect: (setup: () => (() => void) | void) => {
    const cleanup = setup(); if (cleanup) h.effects.push(cleanup);
  },
}));
vi.mock("@capacitor/geolocation", () => ({
  Geolocation: { watchPosition: h.watch, clearWatch: h.clear },
}));
vi.mock("../lib/api", () => ({
  api: { recordPosition: h.record },
  ApiError: class extends Error {},
}));
import { useFieldLocation } from "./useFieldLocation";

describe("GPS: invalidação antes da limpeza passiva", () => {
  beforeEach(() => {
    h.layouts.length = 0; h.effects.length = 0;
    h.watch.mockReset().mockResolvedValue("watch-1");
    h.clear.mockReset().mockResolvedValue(undefined);
    h.record.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { onLine: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bloqueia callback antigo após cleanup de layout sem desmontar a tela", async () => {
    useFieldLocation({ enabled: true, teamId: 1, organizationId: 1 });
    await new Promise<void>(resolve => setImmediate(resolve));
    const callback = h.watch.mock.calls[0][1];
    const point = () => ({
      coords: { latitude: -27.1, longitude: -48.6, accuracy: 18 },
      timestamp: Date.now(),
    });
    // A primeira limpeza de layout é a trava de geração, não a de desmontagem.
    expect(h.layouts).toHaveLength(2);
    expect(h.effects).toHaveLength(1);
    h.layouts[0]();
    callback(point());
    expect(h.record).not.toHaveBeenCalled();
    expect(h.clear).not.toHaveBeenCalled();
    h.effects[0]();
    expect(h.clear).toHaveBeenCalledWith({ id: "watch-1" });
  });

  it("encerra watcher que resolve após invalidação de layout", async () => {
    let resolveWatch!: (id: string) => void;
    h.watch.mockReturnValueOnce(new Promise<string>(resolve => { resolveWatch = resolve; }));
    useFieldLocation({ enabled: true, teamId: 1, organizationId: 1 });
    const callback = h.watch.mock.calls[0][1];
    h.layouts[0]();
    h.effects[0]();
    callback({ coords: { latitude: 0, longitude: 0, accuracy: 18 }, timestamp: Date.now() });
    expect(h.record).not.toHaveBeenCalled();
    resolveWatch("late-watch");
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(h.clear).toHaveBeenCalledTimes(1);
    expect(h.clear).toHaveBeenCalledWith({ id: "late-watch" });
    h.layouts[1]();
  });

  it("permite uma captura válida antes da invalidação", async () => {
    useFieldLocation({ enabled: true, teamId: 1, organizationId: 1 });
    await new Promise<void>(resolve => setImmediate(resolve));
    h.watch.mock.calls[0][1]({
      coords: { latitude: -27.1, longitude: -48.6, accuracy: 18 },
      timestamp: Date.now(),
    });
    expect(h.record).toHaveBeenCalledTimes(1);
    await new Promise<void>(resolve => setImmediate(resolve));
    h.layouts.forEach(cleanup => cleanup());
    h.effects.forEach(cleanup => cleanup());
  });
});
