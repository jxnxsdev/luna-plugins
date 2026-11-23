import { LunaUnload, Tracer } from "@luna/core";
import { ipcRenderer } from "@luna/lib";

export { Settings } from "./Settings";
import { handleAudioBands, handleAudioLevel } from "./Settings";
import { settings } from "./Settings";

export const unloads = new Set<LunaUnload>();
export const { trace } = Tracer("[PlayerTools]");

ipcRenderer.on(unloads, "client.playback.playersignal", (data) => {
  if (data?.signal === "media.audio.bands") {
    handleAudioBands(data.bands);
  } else if (data?.signal === "media.audio.level") {
    handleAudioLevel(data);
  }
});

async function initialize() {
  setCrossfade(
    settings.crossfadeMode,
    settings.crossfadeDuration,
    settings.crossfadeEnabled,
  );
  setEqualizer(settings.eqEnabled, settings.eq);
}

export async function setCrossfade(
  mode: string,
  duration: number,
  enabled: boolean,
  // example: {"command":"media.crossfade.configure","enabled":true,"seconds":5,"mode":"shared"
) {
  ipcRenderer.send(
    "player.message",
    JSON.stringify({
      command: "media.crossfade.configure",
      enabled: enabled,
      seconds: duration,
      mode: mode,
    }),
  );
}

export type EqualizerGains = Record<string, number>;

export function setEqualizer(enabled: boolean, gains: EqualizerGains) {
  ipcRenderer.send(
    "player.message",
    JSON.stringify({
      command: "media.equalizer.configure",
      enabled,
      gains,
    }),
  );
}

initialize();
