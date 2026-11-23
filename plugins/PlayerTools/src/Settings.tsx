import * as React from "react";

import { ReactiveStore } from "@luna/core";
import { LunaSettings, LunaTextSetting, LunaSelectSetting, LunaSelectItem, LunaButtonSetting, LunaSwitchSetting} from "@luna/ui";

import { setCrossfade, setEqualizer, type EqualizerGains } from ".";

export const storage = ReactiveStore.getStore("PlayerTools");
const bands = ["31Hz", "62Hz", "125Hz", "250Hz", "500Hz", "1kHz", "2kHz", "4kHz", "8kHz", "16kHz"];
const defaultEq: EqualizerGains = Object.fromEntries(bands.map((band) => [band, 0]));
export type AudioBand = { frequency: number; level: number; db: number };
export type AudioLevel = { level: number; db: number };
let currentAudioBands: AudioBand[] = [];
let currentAudioLevel: AudioLevel | null = null;
const audioVisualListeners = new Set<() => void>();
const eqBandFrequencies = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

function notifyAudioVisualListeners() {
    audioVisualListeners.forEach((listener) => listener());
}
function updateOutputText(output: HTMLOutputElement | null, value: string) {
    if (output?.firstChild) output.firstChild.nodeValue = value;
}
export function handleAudioBands(bands: unknown) {
    if (!Array.isArray(bands)) return;
    const validBands = bands.filter((band): band is AudioBand =>
        band !== null && typeof band === "object" &&
        Number.isFinite((band as AudioBand).frequency) && (band as AudioBand).frequency > 0 &&
        Number.isFinite((band as AudioBand).level) &&
        Number.isFinite((band as AudioBand).db)
    );
    currentAudioBands = validBands;
    notifyAudioVisualListeners();
}
export function handleAudioLevel(level: unknown) {
    if (level === null || typeof level !== "object") return;
    const audioLevel = level as AudioLevel;
    if (!Number.isFinite(audioLevel.level) || !Number.isFinite(audioLevel.db)) return;
    currentAudioLevel = audioLevel;
    notifyAudioVisualListeners();
}
const presets: Record<string, EqualizerGains> = {
    flat: defaultEq,
    bass: {"31Hz":6,"62Hz":5,"125Hz":4,"250Hz":2,"500Hz":0,"1kHz":0,"2kHz":0,"4kHz":0,"8kHz":1,"16kHz":1},
    vocal: {"31Hz":-2,"62Hz":-1,"125Hz":0,"250Hz":1,"500Hz":2,"1kHz":3,"2kHz":3,"4kHz":2,"8kHz":1,"16kHz":0},
    rock: {"31Hz":4,"62Hz":3,"125Hz":2,"250Hz":1,"500Hz":-1,"1kHz":0,"2kHz":1,"4kHz":2,"8kHz":3,"16kHz":3},
    treble: {"31Hz":-2,"62Hz":-1,"125Hz":0,"250Hz":0,"500Hz":0,"1kHz":1,"2kHz":2,"4kHz":3,"8kHz":4,"16kHz":5},
};
export const settings = await ReactiveStore.getPluginStorage("PlayerTools", { crossfadeMode: "shared" as "shared" | "resample", crossfadeDuration: 0, crossfadeEnabled: false, eqEnabled: true, eq: defaultEq });

export const Settings = () => {

    const [crossfadeMode, setCrossfadeMode] = React.useState(settings.crossfadeMode);
    const [crossfadeDuration, setCrossfadeDuration] = React.useState(settings.crossfadeDuration);
    const [crossfadeEnabled, setCrossfadeEnabled] = React.useState(settings.crossfadeEnabled);
    const [eqEnabled, setEqEnabled] = React.useState(settings.eqEnabled);
    const [eqPreset, setEqPreset] = React.useState("custom");
    const meterRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
    const audioLevelRef = React.useRef<HTMLOutputElement>(null);
    const eqValuesRef = React.useRef<EqualizerGains>({ ...settings.eq });
    const gainInputRefs = React.useRef<Record<string, HTMLInputElement | null>>({});
    const gainOutputRefs = React.useRef<Record<string, HTMLOutputElement | null>>({});
    const equalizerApplyTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const applyEqualizer = (enabled = settings.eqEnabled) => {
        if (equalizerApplyTimer.current) clearTimeout(equalizerApplyTimer.current);
        equalizerApplyTimer.current = undefined;
        settings.eq = { ...eqValuesRef.current };
        setEqualizer(enabled, settings.eq);
    };

    const queueEqualizerApply = () => {
        if (equalizerApplyTimer.current) clearTimeout(equalizerApplyTimer.current);
        equalizerApplyTimer.current = setTimeout(() => {
            applyEqualizer();
        }, 100);
    };

    const updateEqControls = (gains: EqualizerGains) => {
        eqValuesRef.current = { ...gains };
        bands.forEach((band) => {
            const value = gains[band] ?? 0;
            if (gainInputRefs.current[band]) gainInputRefs.current[band]!.value = String(value);
            updateOutputText(gainOutputRefs.current[band] ?? null, `${value > 0 ? "+" : ""}${value} dB`);
        });
    };

    React.useEffect(() => {
        const updateAudioMeters = () => {
            if (audioLevelRef.current) {
                updateOutputText(audioLevelRef.current, currentAudioLevel ? `${currentAudioLevel.db.toFixed(1)} dB` : "— dB");
            }
            bands.forEach((band, index) => {
                const meter = meterRefs.current[band];
                if (!meter) return;
                const targetHz = eqBandFrequencies[index];
                const spectrumBand = currentAudioBands.reduce<AudioBand | undefined>((nearest, candidate) =>
                    !nearest || Math.abs(Math.log(candidate.frequency / targetHz)) < Math.abs(Math.log(nearest.frequency / targetHz)) ? candidate : nearest,
                undefined);
                const level = spectrumBand ? Math.max(0, Math.min(1, (spectrumBand.db + 70) / 60)) : 0;
                meter.style.transform = `scaleY(${level})`;
                meter.style.opacity = spectrumBand ? "0.85" : "0";
                meter.title = spectrumBand ? `${band} audio level: ${spectrumBand.db.toFixed(1)} dB` : "Waiting for audio levels";
            });
        };
        audioVisualListeners.add(updateAudioMeters);
        updateAudioMeters();
        return () => {
            audioVisualListeners.delete(updateAudioMeters);
            if (equalizerApplyTimer.current) clearTimeout(equalizerApplyTimer.current);
        };
    }, []);
    
    return (
        <LunaSettings>
            <LunaSwitchSetting
                title="Enable Crossfade"
                desc="Enable or disable crossfade between tracks."
                checked={crossfadeEnabled}
                onChange={(_, checked: boolean) => {
                    setCrossfadeEnabled((settings.crossfadeEnabled = checked));
                    setCrossfade(settings.crossfadeMode, settings.crossfadeDuration, settings.crossfadeEnabled);
                }}
            />
            <LunaSelectSetting
                id="player-tools-crossfade-mode"
                title="Crossfade Mode"
                desc="Choose the crossfade mode to use."
                value={crossfadeMode}
                onChange={(event: any) => {
                    const value = event.target.value as "shared" | "resample";
                    setCrossfadeMode((settings.crossfadeMode = value));
                    setCrossfade(settings.crossfadeMode, settings.crossfadeDuration, settings.crossfadeEnabled);
                }}
            >
                <LunaSelectItem value="shared">Shared</LunaSelectItem>
                <LunaSelectItem value="resample">Resample</LunaSelectItem>
            </LunaSelectSetting>
            <input
                    type="range"
                    min="0"
                    max="15"
                    value={crossfadeDuration}
                    onChange={(event: any) => {
                        const value = parseInt(event.target.value);
                        setCrossfadeDuration((settings.crossfadeDuration = value));
                        setCrossfade(settings.crossfadeMode, settings.crossfadeDuration, settings.crossfadeEnabled);
                    }}
                />
                <span>{settings.crossfadeDuration} seconds</span>

            <section style={{ marginTop: 24 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                    <h3 style={{ marginBottom: 4 }}>Equalizer</h3>
                    <output ref={audioLevelRef} aria-label="Current audio level" style={{ minWidth: 72, textAlign: "right", fontSize: 12, fontVariantNumeric: "tabular-nums", opacity: 0.7 }}>
                        {currentAudioLevel ? `${currentAudioLevel.db.toFixed(1)} dB` : "— dB"}
                    </output>
                </div>
                <LunaSwitchSetting
                    title="Enable Equalizer"
                    desc="Apply your equalizer settings to audio playback."
                    checked={eqEnabled}
                    onChange={(_, checked: boolean) => {
                        setEqEnabled((settings.eqEnabled = checked));
                        applyEqualizer(checked);
                    }}
                />
                <LunaSelectSetting
                    id="player-tools-eq-preset"
                    title="Equalizer Preset"
                    desc="Start with a preset, then fine tune the bands."
                    value={eqPreset}
                    onChange={(event: React.ChangeEvent<HTMLSelectElement>) => {
                        const preset = event.target.value;
                        setEqPreset(preset);
                        if (preset === "custom") return;
                        const nextEq = { ...presets[preset] };
                        updateEqControls(nextEq);
                        queueEqualizerApply();
                    }}
                >
                    <LunaSelectItem value="custom">Custom</LunaSelectItem>
                    <LunaSelectItem value="flat">Flat</LunaSelectItem>
                    <LunaSelectItem value="bass">Bass Boost</LunaSelectItem>
                    <LunaSelectItem value="vocal">Vocal</LunaSelectItem>
                    <LunaSelectItem value="rock">Rock</LunaSelectItem>
                    <LunaSelectItem value="treble">Treble Boost</LunaSelectItem>
                </LunaSelectSetting>
                <style>{`
                    .player-tools-eq-meter { appearance: none; -webkit-appearance: none; background: transparent; cursor: pointer; }
                    .player-tools-eq-meter::-webkit-slider-runnable-track { background: transparent; }
                    .player-tools-eq-meter::-webkit-slider-thumb {
                        appearance: none; -webkit-appearance: none; width: 16px; height: 16px;
                        border: 2px solid white; border-radius: 50%; background: #8b5cf6;
                        box-shadow: 0 1px 4px #0008;
                    }
                    .player-tools-eq-meter::-moz-range-track { background: transparent; }
                    .player-tools-eq-meter::-moz-range-thumb {
                        width: 12px; height: 12px; border: 2px solid white; border-radius: 50%;
                        background: #8b5cf6; box-shadow: 0 1px 4px #0008;
                    }
                `}</style>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 6, padding: "20px 8px 8px", opacity: eqEnabled ? 1 : 0.5 }}>
                    {bands.map((band) => (
                        <div key={band} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, minWidth: 48 }}>
                            <output ref={(element) => { gainOutputRefs.current[band] = element; }} style={{ display: "block", width: 48, textAlign: "center", fontSize: 12, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{(settings.eq[band] ?? 0) > 0 ? "+" : ""}{settings.eq[band] ?? 0} dB</output>
                            <div style={{ position: "relative", height: 168, width: 28, display: "flex", justifyContent: "center", alignItems: "stretch", overflow: "hidden", borderRadius: 14, background: "rgba(127,127,127,0.12)" }}>
                                <div ref={(element) => { meterRefs.current[band] = element; }} aria-hidden="true" style={{ position: "absolute", inset: 0, height: "100%", transform: "scaleY(0)", transformOrigin: "bottom", willChange: "transform", transition: "transform 100ms ease-out, opacity 100ms linear", opacity: 0, borderRadius: 14, background: "linear-gradient(to top, rgba(139,92,246,0.4), rgba(139,92,246,0.85))" }} />
                                <input
                                className="player-tools-eq-meter"
                                ref={(element) => { gainInputRefs.current[band] = element; }}
                                id={`player-tools-eq-${band}`}
                                type="range"
                                min={-12}
                                max={12}
                                step={0.5}
                                defaultValue={settings.eq[band] ?? 0}
                                disabled={!eqEnabled}
                                aria-label={`${band} gain`}
                                title={`${band}: ${settings.eq[band] ?? 0} dB`}
                                style={{ position: "relative", zIndex: 1, writingMode: "vertical-lr", direction: "rtl", height: 168, width: 28, background: "transparent" }}
                                onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                                    const value = Number(event.target.value);
                                    settings.eq[band] = value;
                                    eqValuesRef.current[band] = value;
                                    updateOutputText(gainOutputRefs.current[band] ?? null, `${value > 0 ? "+" : ""}${value} dB`);
                                    if (eqPreset !== "custom") setEqPreset("custom");
                                    queueEqualizerApply();
                                }}
                            />
                            </div>
                            <label htmlFor={`player-tools-eq-${band}`} style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}>{band}</label>
                        </div>
                    ))}
                </div>
            </section>
        </LunaSettings>
    );
}
