import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startUnitLive } from "../api/gen/contract";
import { LiveSession, type Refusal } from "./live";

vi.mock("../api/gen/contract", () => ({ startUnitLive: vi.fn() }));

const URL_SAME = "https://gw/door/whep/cam?width=640&height=360";
const door = (gateway?: string) => ({
  whepUrl: URL_SAME,
  token: "t",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  ...(gateway !== undefined && { gateway }),
});

/** Соединение без браузера: офер и ответ — строки. */
class FakePeer {
  connectionState = "new";
  localDescription = { sdp: "offer" };
  addTransceiver = () => undefined;
  createOffer = () => Promise.resolve({ sdp: "offer" });
  setLocalDescription = () => Promise.resolve();
  setRemoteDescription = () => Promise.resolve();
  close = () => undefined;
}

class FakeStream {
  addTrack = () => undefined;
}

let offers = 0;
/** Шлюз не готов, пока оферов меньше up. */
function gateway(up: number) {
  offers = 0;
  vi.stubGlobal("fetch", () => {
    offers++;
    return Promise.resolve(
      offers < up
        ? new Response("{}", { status: 503 })
        : new Response("answer", { status: 201, headers: { Location: "/whep/session/1" } }),
    );
  });
}
async function run() {
  const refused: Refusal[] = [];
  const none = () => undefined;
  const on = { onRetry: none, onStream: none, onDoor: none, onConnected: none, onLost: none };
  const session = new LiveSession(
    "cam",
    { width: 640, height: 360, codecs: [] },
    { ...on, onRefused: (why) => refused.push(why) },
  );
  void session.start();
  await vi.advanceTimersByTimeAsync(120_000);
  return refused;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("RTCPeerConnection", FakePeer);
  vi.stubGlobal("MediaStream", FakeStream);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(startUnitLive).mockReset();
});

test("попытки кончились, адрес прежний, шлюз другой — новая серия оферов", async () => {
  vi.mocked(startUnitLive).mockResolvedValueOnce(door("gw1")).mockResolvedValue(door("gw2"));
  gateway(25);
  expect(await run()).toEqual([]);
  expect(offers).toBe(25);
});

test.each([["gw1"], [undefined]])("прежние адрес и шлюз (%s) — «Шлюз не взял поток»", async (name) => {
  vi.mocked(startUnitLive).mockResolvedValue(door(name));
  gateway(25);
  expect(await run()).toEqual([{ code: "gaveUp" }]);
  expect(offers).toBe(21);
});
