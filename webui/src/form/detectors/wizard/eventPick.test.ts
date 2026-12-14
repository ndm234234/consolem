import { describe, expect, it } from "vitest";
import { offeredOf, pickedOf, togglePick } from "./eventPick";

const ev = (...codes: string[]) => codes.map((event) => ({ event, match: {} }));
const fire = { detectorKind: "other", analyticsKind: "fireSmoke" };
const audio = { detectorKind: "other", analyticsKind: "audio" };

describe("события правила мастера", () => {
  it("«Что искать» и «Что слушать» оставляют одно событие", () => {
    expect(offeredOf(ev("fire", "smoke"), fire)).toEqual(ev("fire", "smoke"));
    expect(offeredOf(ev("fire", "smoke"), { ...fire, fireTarget: "both" })).toEqual(ev("fire", "smoke"));
    expect(offeredOf(ev("fire", "smoke"), { ...fire, fireTarget: "smoke" })).toEqual(ev("smoke"));
    expect(offeredOf(ev("audio", "audio.lost"), { ...audio, soundEvent: "lost" })).toEqual(ev("audio.lost"));
    expect(offeredOf(ev("audio", "audio.lost"), audio)).toEqual(ev("audio", "audio.lost"));
  });
  it("без выбора — главное событие; сняли все — пусто; одно — всегда оно", () => {
    expect(pickedOf(ev("fire", "smoke"), undefined)).toEqual(ev("fire"));
    expect(pickedOf(ev("fire", "smoke"), [])).toEqual([]);
    expect(pickedOf(ev("fire", "smoke"), ["smoke", "fire"])).toEqual(ev("fire", "smoke"));
    expect(pickedOf(ev("fire", "smoke"), ["нет"])).toEqual(ev("fire"));
    expect(pickedOf(ev("tamper"), [])).toEqual(ev("tamper"));
  });
  it("флажок добавляет и снимает", () => {
    expect(togglePick(ev("fire"), "smoke", true)).toEqual(["fire", "smoke"]);
    expect(togglePick(ev("fire", "smoke"), "fire", false)).toEqual(["smoke"]);
  });
});
