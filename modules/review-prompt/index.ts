import { requireNativeModule } from 'expo';

type ReviewPromptShape = {
  noteOpen: () => boolean;
  noteValue: () => boolean;
};

let mod: ReviewPromptShape | null = null;
try {
  mod = requireNativeModule<ReviewPromptShape>('ReviewPrompt');
} catch {
  mod = null;
}

export function noteOpen(): boolean {
  try {
    return mod ? !!mod.noteOpen() : false;
  } catch {
    return false;
  }
}

export function noteValue(): boolean {
  try {
    return mod ? !!mod.noteValue() : false;
  } catch {
    return false;
  }
}
