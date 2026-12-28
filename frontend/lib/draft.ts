// Keeps an unsaved lifting workout on this device. Between sets the phone may
// lock, reload the page or be used for something else.

import type { ExerciseDraft } from "@/components/SetsEditor";

export type WorkoutDraft = {
  date: string;
  duration: string;
  rpe: string;
  notes: string;
  exercises: ExerciseDraft[];
};

const PREFIX = "aequitas_lifting_draft:";

// Storage can be turned off or full. The form works without it.
export function loadDraft(owner: string): WorkoutDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(PREFIX + owner) ?? "null");
    return Array.isArray(draft?.exercises) ? draft : null;
  } catch {
    return null;
  }
}

export function saveDraft(owner: string, draft: WorkoutDraft | null) {
  try {
    if (draft) localStorage.setItem(PREFIX + owner, JSON.stringify(draft));
    else localStorage.removeItem(PREFIX + owner);
  } catch {}
}
