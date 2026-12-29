import { expect, test } from "vitest";
import { paramsForCameras, valuesForMap } from "./keepCamera";

test("другая камера: чужой архив уходит у записи, проверки, репликации и экспорта, у других действий параметры те же", () => {
  const params = { archive: "2", minutes: 5 };
  for (const action of ["record", "scan", "replicate", "export"])
    expect(paramsForCameras(action, params, ["1"])).toEqual({ values: { minutes: 5 }, lost: "2" });
  expect(paramsForCameras("alarm", params, ["1"])).toEqual({ values: params, lost: "" });
});
test("другая камера: обход уходит всегда — тот же код называет у неё другой обход", () => {
  expect(paramsForCameras("ptz.tour", { command: "start", tour: "t1" }, null)).toEqual({
    values: { command: "start" },
    lost: "t1",
  });
  expect(paramsForCameras("ptz.tour", { command: "stop" }, null)).toEqual({ values: { command: "stop" }, lost: "" });
});
test("план вместо карты местности: положения у него нет", () => {
  const values = { mapId: "m", lat: 1, lon: 2, zoom: 3 };
  expect(valuesForMap(values, "plan")).toEqual({ mapId: "m" });
  expect(valuesForMap(values, "geo")).toEqual(values);
  expect(valuesForMap(values, undefined)).toEqual(values);
});
