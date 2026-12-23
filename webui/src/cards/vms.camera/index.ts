import type { ProfileCard } from "../../core/kinds/card";
import { motionSteps } from "../../form/storage/motionDetector";
import { AlarmKindsValue } from "../../form/AlarmKindsValue";
import { AlarmValue } from "../../form/storage/AlarmValue";
import { lazyPart } from "../../ui/lazyPart";
import { deviceItems } from "./config/command";
import { CaptionsValue, CirclesValue, PortValue, ScheduleValue, ToursValue, TrackValue } from "./planValues";
import { PlanNote } from "./PlanNote";
import { RecordModeValue } from "./rec/RecordModeValue";
import { ExtraArchivesValue } from "./rec/ExtraArchivesValue";

export const cameraCard: ProfileCard = {
  for: "vms.camera/1",
  tabs: (_, { can }) => [
    ...(can("startUnitLive") ? ([{ id: "view", label: "cam.tab.view" }] as const) : []),
    { id: "gen", label: "cam.tab.gen" },
    { id: "vid", label: "cam.tab.vid" },
    { id: "ptz", label: "cam.tab.ptz" },
    { id: "rec", label: "cam.tab.rec" },
    { id: "det", label: "cam.tab.det" },
    { id: "io", label: "cam.tab.io" },
    ...(can("getAccess") ? ([{ id: "acc", label: "cam.tab.acc" }] as const) : []),
  ],
  Card: lazyPart(async () => (await import("./CameraCard")).CameraCard),
  HeadActions: lazyPart(async () => (await import("./copy/CopyDialog")).CopyButton),
  menu: deviceItems,
  PlanNote,
  planSteps: motionSteps,
  planNames: {
    fisheyeCircles: "cam.circle",
    overlayTexts: "copy.group.overlay",
    ptzAddress: "cam.plan.ptz.address",
    ptzEnabled: "cam.plan.ptz.enabled",
    ptzPort: "cam.plan.ptz.port",
    ptzProtocol: "cam.plan.ptz.protocol",
    ptzSource: "cam.plan.ptz.source",
    recordMode: "add.f.record",
    streamsMode: "add.send",
    tagTrack: "cam.track",
    tours: "cam.plan.tours.name",
  },
  planValues: {
    alarmArchiveId: AlarmValue,
    alarmKinds: AlarmKindsValue,
    extraArchives: ExtraArchivesValue,
    fisheyeCircles: CirclesValue,
    overlayTexts: CaptionsValue,
    ptzPort: PortValue,
    recordMode: RecordModeValue,
    recordScheduleId: ScheduleValue,
    tagTrack: TrackValue,
    tours: ToursValue,
  },
  planWords: {
    privacyMasks: (v, t) => t("cam.plan.masks", { n: Array.isArray(v) ? v.length : 0 }),
    ptzEnabled: (v, t) => t(v === false ? "cam.streamPlan.off" : "cam.streamPlan.on"),
    ptzSource: (v, t) => t(v === "port" ? "cam.ptz.byPort" : "cam.ptz.self"),
    streamsMode: (v, t) => t(v === "console" ? "common.on" : "common.off"),
  },
};
