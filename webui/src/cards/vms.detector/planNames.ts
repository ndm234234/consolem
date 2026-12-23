import type { MessageKey } from "../../core/i18n/languages";

// Как в старой (DFX_L): строки плана о полях внутри свойств вида — «Живость лица: алгоритм»
export const NESTED: Readonly<Record<string, MessageKey>> = {
  "liveness.algorithm": "det.plan.f.liveness.algorithm",
  "liveness.threshold": "det.plan.f.liveness.threshold",
  "faceAttributes.ageGender": "det.plan.f.faceAttributes.ageGender",
  "faceAttributes.algorithm": "det.plan.f.faceAttributes.algorithm",
  "repeatFilter.enabled": "det.plan.f.repeatFilter.enabled",
  "repeatFilter.similarity": "det.plan.f.repeatFilter.similarity",
  "repeatFilter.periodSec": "det.plan.f.repeatFilter.periodSec",
  "scanWindow.width": "det.plan.f.scanWindow.width",
  "scanWindow.height": "det.plan.f.scanWindow.height",
  "scanWindow.stepWidth": "det.plan.f.scanWindow.stepWidth",
  "scanWindow.stepHeight": "det.plan.f.scanWindow.stepHeight",
  "neuralNet.standard": "det.plan.f.neuralNet.standard",
  "neuralNet.file": "det.plan.f.neuralNet.file",
  "neuralNet.processor": "det.plan.processor",
  "neuralFilter.enabled": "det.neuralFilter",
  "neuralFilter.file": "det.nn.filterFile",
  "neuralFilter.processor": "det.plan.f.neuralFilter.processor",
  "ppeNets.segmentation": "det.k.ppe.seg",
  "ppeNets.classification": "det.act.ppeFiles",
  "ppeNets.standardInvert": "det.act.ppeStandard",
  "ppeNets.processor": "det.act.ppeProcessor",
};
export const VALUES: Readonly<Record<string, Readonly<Record<string, MessageKey>>>> = {
  "liveness.algorithm": {
    none: "det.k.none",
    photo1: "det.k.liveness.photo1",
    photo2: "det.k.liveness.photo2",
    photo3: "det.k.liveness.photo3",
    complex: "det.k.liveness.complex",
  },
  "faceAttributes.algorithm": { none: "det.k.none", fast: "det.k.attr.fast", accurate: "det.k.attr.accurate" },
};
/** Названия строк плана, которые не берут из схемы. */
export const NAMES: Readonly<Record<string, MessageKey>> = {
  detectorKind: "det.type",
  showTrackLifespan: "det.arc.lifespanLabel",
  minDurationSec: "det.plan.minDuration",
  confidence: "det.confidence",
  crowdMin: "det.crowdMin",
  crowdHoldSec: "det.plan.crowdHold",
  stillSec: "det.plan.still",
  countries: "det.plan.f.countries",
  scanWindow: "det.plan.f.scanWindow",
  processor: "det.plan.f.processor",
};
/** Как в старой: «Было» у свойства, которого нет, — значение по описанию профиля */
export const ABSENT: Readonly<Record<string, unknown>> = {
  recordMask: true,
  recordTracks: true,
  showMask: true,
  showTracks: false,
  showTrackLifespan: false,
  direction: "both",
  frameWidth: 1280,
  cameraPosition: "wall",
  // Нет поля — все события звука, а не первое из списка
  soundEvent: null,
};
