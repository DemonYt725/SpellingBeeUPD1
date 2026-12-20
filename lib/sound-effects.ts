let audioContext: AudioContext | null = null;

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

function playTone(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  volume: number,
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, startAt);
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startAt + 0.01);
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

export function playButtonSound(volume: number): void {
  const normalized = normalizedVolume(volume);
  const context = normalized > 0 ? getAudioContext() : null;

  if (!context) {
    return;
  }

  playTone(context, 560, context.currentTime, 0.045, normalized * 0.06);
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
