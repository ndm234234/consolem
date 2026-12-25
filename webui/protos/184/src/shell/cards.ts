import { channelCard } from "../cards/channel";
import { recorderCard } from "../cards/ipsrv";
import { periphCards } from "../cards/periph";
import { pluginCard } from "../cards/plugin";
import { serviceCards } from "../cards/services";
import { trackerCard } from "../cards/tracker";
import { acsCards } from "../cards/vms.acs";
import { domainCard } from "../cards/core.domain";
import { folderCard } from "../cards/core.folder";
import { workCards } from "../cards/core.work";
import { archiveCard } from "../cards/vms.archive";
import { OptionPlanNote, optionPlanLines } from "../sections/options";
import { cameraCard } from "../cards/vms.camera";
import { scriptCard } from "../cards/vms.script";
import { streamCard } from "../cards/vms.camera/streams/plan";
import { detectorCard, subdetectorCard } from "../cards/vms.detector";
import { edgeCard } from "../cards/vms.edge";
import { serverCard } from "../cards/vms.server";
import { inputCard } from "../cards/vms.input";
import { posCard } from "../cards/vms.pos";
import { speakerCard } from "../cards/vms.talk";
import { volumeCard } from "../cards/vms.volume";
import type { ProfileCard } from "../core/kinds/card";
import { setMenuCards } from "../core/kinds/cardMenu";

// Новая карточка — строка здесь. Убрать строку — объект откроется формой по схеме
export const CARDS: readonly ProfileCard[] = [
  cameraCard,
  streamCard,
  detectorCard,
  subdetectorCard,
  // Опции домена правит раздел «Опции»: его слова — и в плане карточки
  { ...domainCard, planLines: optionPlanLines, PlanNote: OptionPlanNote },
  folderCard,
  scriptCard,
  serverCard,
  { ...serverCard, for: "kind:platform.server" },
  recorderCard,
  channelCard,
  ...acsCards,
  // После СКУД: реле СКУД — её подобъект
  ...periphCards,
  ...serviceCards,
  speakerCard,
  inputCard,
  posCard,
  archiveCard,
  volumeCard,
  edgeCard,
  trackerCard,
  ...workCards,
  // Последней: у плагина с профилем слова профиля главнее
  pluginCard,
];
setMenuCards(CARDS);
