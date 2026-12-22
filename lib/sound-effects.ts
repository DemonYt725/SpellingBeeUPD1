import type { ClickSound } from "@/lib/typing-preferences";

let audioContext: AudioContext | null = null;
let clickNoiseBuffer: AudioBuffer | null = null;

interface ClickSoundProfile {
  waveform: OscillatorType;
  frequencies: readonly number[];
  duration: number;
  gain: number;
  spacing?: number;
  glideTo?: number;
  noise?: {
    filter: BiquadFilterType;
    frequency: number;
    duration: number;
    gain: number;
  };
}

const clickSoundProfiles: Record<Exclude<ClickSound, "off">, ClickSoundProfile> = {
  click: {
    waveform: "triangle",
    frequencies: [560],
    duration: 0.045,
    gain: 0.055,
    noise: {
      filter: "highpass",
      frequency: 2200,
      duration: 0.014,
      gain: 0.035,
    },
  },
  beep: { waveform: "sine", frequencies: [880], duration: 0.075, gain: 0.07 },
  pop: {
    waveform: "sine",
    frequencies: [520],
    duration: 0.085,
    gain: 0.08,
    glideTo: 190,
    noise: {
      filter: "lowpass",
      frequency: 1200,
      duration: 0.018,
      gain: 0.03,
    },
  },
  typewriter: {
    waveform: "square",
    frequencies: [245],
    duration: 0.04,
    gain: 0.025,
    noise: {
      filter: "lowpass",
      frequency: 1700,
      duration: 0.026,
      gain: 0.03,
    },
  },
  osu: {
    waveform: "sine",
    frequencies: [1180, 1570],
    duration: 0.042,
    gain: 0.04,
    spacing: 0.012,
    noise: {
      filter: "highpass",
      frequency: 3200,
      duration: 0.01,
      gain: 0.045,
    },
  },
  hitmarker: {
    waveform: "square",
    frequencies: [1320, 1760],
    duration: 0.025,
    gain: 0.025,
    spacing: 0.035,
    noise: {
      filter: "highpass",
      frequency: 2600,
      duration: 0.009,
      gain: 0.025,
    },
  },
  sine: { waveform: "sine", frequencies: [620], duration: 0.05, gain: 0.05 },
  sawtooth: {
    waveform: "sawtooth",
    frequencies: [620],
    duration: 0.04,
    gain: 0.025,
  },
  square: {
    waveform: "square",
    frequencies: [620],
    duration: 0.04,
    gain: 0.025,
  },
  triangle: {
    waveform: "triangle",
    frequencies: [620],
    duration: 0.05,
    gain: 0.05,
  },
  pentatonic: {
    waveform: "sine",
    frequencies: [523, 659, 784, 1047],
    duration: 0.035,
    gain: 0.035,
    spacing: 0.012,
  },
  wholetone: {
    waveform: "sine",
    frequencies: [440, 554, 659, 831],
    duration: 0.035,
    gain: 0.035,
    spacing: 0.012,
  },
  "rubber-keys": {
    waveform: "triangle",
    frequencies: [420],
    duration: 0.06,
    gain: 0.05,
    glideTo: 270,
    noise: {
      filter: "lowpass",
      frequency: 950,
      duration: 0.025,
      gain: 0.025,
    },
  },
};

function getAudioContext(): AudioContext | null {
  if (
    typeof window === "undefined" ||
    typeof window.AudioContext === "undefined"
  ) {
    return null;
  }

  audioContext ??= new window.AudioContext();

  if (audioContext.state === "suspended") {
    void audioContext.resume().catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) {
        console.error("Unable to resume sound effects.", error);
      }
    });
  }

  return audioContext;
}

function getClickNoiseBuffer(context: AudioContext): AudioBuffer {
  if (clickNoiseBuffer) {
    return clickNoiseBuffer;
  }

  const sampleCount = Math.ceil(context.sampleRate * 0.08);
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const samples = buffer.getChannelData(0);

  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.random() * 2 - 1;
  }

  clickNoiseBuffer = buffer;
  return buffer;
}

function playNoiseBurst(
  context: AudioContext,
  startAt: number,
  profile: NonNullable<ClickSoundProfile["noise"]>,
  volume: number,
): void {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  const attack = Math.min(0.002, profile.duration / 4);

  source.buffer = getClickNoiseBuffer(context);
  filter.type = profile.filter;
  filter.frequency.setValueAtTime(profile.frequency, startAt);
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startAt + attack);
  envelope.gain.exponentialRampToValueAtTime(
    0.0001,
    startAt + profile.duration,
  );
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(context.destination);
  source.start(startAt);
  source.stop(startAt + profile.duration);
}

function playTone(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  volume: number,
  waveform: OscillatorType = "sine",
  glideTo?: number,
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const attack = Math.min(0.005, duration / 4);

  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  if (glideTo !== undefined) {
    oscillator.frequency.exponentialRampToValueAtTime(
      glideTo,
      startAt + duration,
    );
  }
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startAt + attack);
  envelope.gain.exponentialRampToValueAtTime(
    0.0001,
    startAt + duration,
  );
  oscillator.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration);
}

function normalizedVolume(volume: number): number {
  return Number.isFinite(volume)
    ? Math.max(0, Math.min(1, volume))
    : 0;
}

export function unlockSoundEffects(): void {
  getAudioContext();
}

export function playButtonSound(
  volume: number,
  sound: ClickSound = "click",
): void {
  const normalized = normalizedVolume(volume);
  const context = normalized > 0 ? getAudioContext() : null;

  if (!context || sound === "off") {
    return;
  }

  const profile = clickSoundProfiles[sound];
  const startAt = context.currentTime;
  profile.frequencies.forEach((frequency, index) => {
    playTone(
      context,
      frequency,
      startAt + index * (profile.spacing ?? 0),
      profile.duration,
      normalized * profile.gain,
      profile.waveform,
      profile.glideTo,
    );
  });
  if (profile.noise) {
    playNoiseBurst(
      context,
      startAt,
      profile.noise,
      normalized * profile.noise.gain,
    );
  }
}

export function playNotificationSound(volume: number): void {
  const normalized = normalizedVolume(volume);
  const context = normalized > 0 ? getAudioContext() : null;

  if (!context) {
    return;
  }

  const startAt = context.currentTime;
  playTone(context, 660, startAt, 0.09, normalized * 0.12);
  playTone(context, 880, startAt + 0.11, 0.12, normalized * 0.12);
}

export function playSuccessSound(volume: number): void {
  const normalized = normalizedVolume(volume);
  const context = normalized > 0 ? getAudioContext() : null;

  if (!context) {
    return;
  }

  const startAt = context.currentTime;
  playTone(context, 784, startAt, 0.1, normalized * 0.1);
  playTone(context, 1047, startAt + 0.08, 0.16, normalized * 0.1);
}
