import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LiveSession } from "../routes/telefun/services/liveSession";
import type { TelefunAppSettings } from "../routes/telefun/telefunSettings";

function createMockConfig(): TelefunAppSettings {
  return {
    scenarios: [{ id: "scenario-1", title: "Skenario", instruction: "Roleplay" }],
    consumerTypes: [
      {
        id: "consumer-1",
        name: "Nasabah Ramah",
        description: "Nasabah kooperatif.",
        difficulty: "Mudah",
      },
    ],
    identitySettings: undefined,
    sessionId: "session-1",
    consumerName: "Test",
    consumerGender: "male",
    voiceName: "Kore",
    telefunModelId: "gemini-3.1-flash-live-preview",
    telefunTransport: "gemini-live",
    maxCallDuration: 0,
    responsePacingMode: "realistic",
    activeScenario: undefined,
    activeConsumerType: undefined,
    resolvedIdentity: undefined,
  } as unknown as TelefunAppSettings;
}

function createFakeTrack(initialEnabled = true) {
  return {
    enabled: initialEnabled,
    kind: "audio" as const,
    label: "mic",
    stop: () => undefined,
  } as unknown as MediaStreamTrack;
}

function createFakeStream(tracks: MediaStreamTrack[]) {
  return {
    getAudioTracks: () => tracks,
    getTracks: () => tracks,
  } as unknown as MediaStream;
}

class FakeWebSocket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static readonly CLOSED = 3;
  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  binaryType = "";
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  constructor(url: string) {
    this.url = url;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close(code = 1000, reason = "") {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
  addEventListener() {}
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
}

describe("LiveSession mute recording capture regression", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_TELEFUN_WS_URL", "wss://telefun.test/ws");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("disables each microphone audio track when muted so agent recording cannot capture speech", () => {
    const session = new LiveSession(createMockConfig());
    const trackA = createFakeTrack(true);
    const trackB = createFakeTrack(true);
    const stream = createFakeStream([trackA, trackB]);
    (session as unknown as { stream: MediaStream }).stream = stream;

    session.setMute(true);

    expect(trackA.enabled).toBe(false);
    expect(trackB.enabled).toBe(false);
    expect((session as unknown as { isMuted: boolean }).isMuted).toBe(true);
  });

  it("re-enables each microphone audio track when unmuted to restore capture", () => {
    const session = new LiveSession(createMockConfig());
    const trackA = createFakeTrack(false);
    const trackB = createFakeTrack(false);
    const stream = createFakeStream([trackA, trackB]);
    (session as unknown as { stream: MediaStream }).stream = stream;
    (session as unknown as { isMuted: boolean }).isMuted = true;
    trackA.enabled = false;
    trackB.enabled = false;

    session.setMute(false);

    expect(trackA.enabled).toBe(true);
    expect(trackB.enabled).toBe(true);
    expect((session as unknown as { isMuted: boolean }).isMuted).toBe(false);
  });

  it("does not throw when stream is not yet available and still updates mute flag", () => {
    const session = new LiveSession(createMockConfig());
    (session as unknown as { stream: MediaStream | null }).stream = null;

    expect(() => session.setMute(true)).not.toThrow();
    expect((session as unknown as { isMuted: boolean }).isMuted).toBe(true);

    expect(() => session.setMute(false)).not.toThrow();
    expect((session as unknown as { isMuted: boolean }).isMuted).toBe(false);
  });

  it("disables every microphone audio track while held", () => {
    const session = new LiveSession(createMockConfig());
    const trackA = createFakeTrack(true);
    const trackB = createFakeTrack(true);
    const stream = createFakeStream([trackA, trackB]);
    (session as unknown as { stream: MediaStream }).stream = stream;

    session.setHold(true);

    expect(trackA.enabled).toBe(false);
    expect(trackB.enabled).toBe(false);
  });

  it.each([
    {
      name: "unheld and unmuted",
      beforeUnhold: () => undefined,
      expectedEnabled: true,
    },
    {
      name: "unheld but muted",
      beforeUnhold: (session: LiveSession) => session.setMute(true),
      expectedEnabled: false,
    },
  ])(
    "unhold applies the composed microphone state ($name)",
    ({ beforeUnhold, expectedEnabled }) => {
      const session = new LiveSession(createMockConfig());
      const track = createFakeTrack(false);
      (session as unknown as { stream: MediaStream }).stream =
        createFakeStream([track]);
      session.setHold(true);
      beforeUnhold(session);

      session.setHold(false);

      expect(track.enabled).toBe(expectedEnabled);
    },
  );

  it.each([
    {
      name: "mute then hold then unhold",
      run: (session: LiveSession) => {
        session.setMute(true);
        session.setHold(true);
        session.setHold(false);
      },
    },
    {
      name: "hold then mute then unhold",
      run: (session: LiveSession) => {
        session.setHold(true);
        session.setMute(true);
        session.setHold(false);
      },
    },
  ])("keeps the microphone disabled across overlapping state orderings ($name)", ({ run }) => {
    const session = new LiveSession(createMockConfig());
    const track = createFakeTrack(true);
    (session as unknown as { stream: MediaStream }).stream =
      createFakeStream([track]);

    run(session);

    expect(track.enabled).toBe(false);

    session.setMute(false);

    expect(track.enabled).toBe(true);
  });

  it("keeps repeated mute and hold calls idempotent", () => {
    const session = new LiveSession(createMockConfig());
    const track = createFakeTrack(true);
    (session as unknown as { stream: MediaStream }).stream =
      createFakeStream([track]);

    session.setMute(true);
    session.setMute(true);
    session.setHold(true);
    session.setHold(true);
    expect(track.enabled).toBe(false);

    session.setHold(false);
    expect(track.enabled).toBe(false);

    session.setMute(false);
    session.setMute(false);
    expect(track.enabled).toBe(true);
  });

  it.each([
    {
      name: "mute",
      selectState: (session: LiveSession) => session.setMute(true),
    },
    {
      name: "hold",
      selectState: (session: LiveSession) => session.setHold(true),
    },
  ])("applies pre-stream $name to newly acquired track before recorder graph attaches (race regression)", async ({ selectState }) => {
    // Minimal fakes following telefun-live-session-auth.test.ts patterns — no real browser/provider calls
    vi.stubGlobal(
      "WebSocket",
      class extends FakeWebSocket {
        static readonly OPEN = FakeWebSocket.OPEN;
        static readonly CONNECTING = FakeWebSocket.CONNECTING;
        static readonly CLOSED = FakeWebSocket.CLOSED;
        constructor(url: string) {
          super(url);
        }
      },
    );
    class FakeAudioContext {
      state = "running";
      // Telefun audio admission waits until every context really closes.
      close = vi.fn(async () => {
        this.state = "closed";
      });
    }
    vi.stubGlobal("AudioContext", FakeAudioContext as unknown as typeof AudioContext);
    vi.stubGlobal("window", { AudioContext: FakeAudioContext } as unknown as Window & typeof globalThis);

    const track = createFakeTrack(true);
    const fakeStream = createFakeStream([track]);

    let resolveStream!: (s: MediaStream) => void;
    const deferredStream = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });
    const getUserMedia = vi.fn().mockReturnValue(deferredStream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    let recorderSeenEnabled: boolean | null = null;
    let inputSeenEnabled: boolean | null = null;
    const recorderSpy = vi
      .spyOn(LiveSession.prototype as unknown as { setupRecorders: () => void }, "setupRecorders")
      .mockImplementation(function (this: unknown) {
        recorderSeenEnabled = track.enabled;
      });
    const inputSpy = vi
      .spyOn(LiveSession.prototype as unknown as { setupInputProcessing: () => Promise<void> }, "setupInputProcessing")
      .mockImplementation(async function (this: unknown) {
        inputSeenEnabled = track.enabled;
      });

    const session = new LiveSession(createMockConfig());
    // State selected before stream exists — reachable race while getUserMedia is pending
    selectState(session);

    const connectPromise = session.connect("test-access-token");

    // Resolve deferred getUserMedia — stream arrives enabled, must be synchronized to muted
    resolveStream(fakeStream as unknown as MediaStream);
    await connectPromise;

    // Newly acquired track must be disabled before recorder/input graph captures it
    expect(track.enabled).toBe(false);
    expect(recorderSeenEnabled).toBe(false);
    expect(inputSeenEnabled).toBe(false);

    // Cleanup timers/watchdog to avoid leaks
    (session as unknown as { stopStalledWatchdog: () => void }).stopStalledWatchdog();
    (session as unknown as { clearSetupTimeout: () => void }).clearSetupTimeout();
    // Release the shared Telefun audio admission for the next case.
    await session.disconnect("cleanup");
    recorderSpy.mockRestore();
    inputSpy.mockRestore();
  });
});
