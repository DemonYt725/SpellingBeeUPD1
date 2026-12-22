import type { SpellingPracticeSelection } from "./game";

export const SPELLING_PRACTICE_STORAGE_KEY =
  "spelling-bee-practice-words";
export const SPELLING_PRACTICE_STORAGE_ERROR =
  "__spelling_practice_storage_error__";

const practiceStorageEvent = "spelling-practice-words-updated";

export function getSpellingPracticeSnapshot(): string | null {
  try {
    return window.sessionStorage.getItem(SPELLING_PRACTICE_STORAGE_KEY);
  } catch {
    return SPELLING_PRACTICE_STORAGE_ERROR;
  }
}

export function getServerSpellingPracticeSnapshot(): null {
  return null;
}

export function subscribeToSpellingPractice(
  listener: () => void,
): () => void {
  window.addEventListener("storage", listener);
  window.addEventListener(practiceStorageEvent, listener);

  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(practiceStorageEvent, listener);
  };
}

export function saveSpellingPractice(
  words: readonly SpellingPracticeSelection[],
): void {
  window.sessionStorage.setItem(
    SPELLING_PRACTICE_STORAGE_KEY,
    JSON.stringify(words),
  );
  window.dispatchEvent(new Event(practiceStorageEvent));
}

export function clearSpellingPractice(): void {
  window.sessionStorage.removeItem(SPELLING_PRACTICE_STORAGE_KEY);
  window.dispatchEvent(new Event(practiceStorageEvent));
}
