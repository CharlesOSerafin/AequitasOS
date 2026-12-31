// Keeps a workout that isn't saved yet on this device. The phone may lock, reload the page or be used for something else.

import type { ExerciseDraft } from "@/components/SetsEditor";

export type WorkoutDraft = {
  // Missing in drafts from when only lifts were kept.
  type?: string;
  meters?: number | null;
  date: string;
  duration: string;
  rpe: string;
  notes: string;
  exercises: ExerciseDraft[];
};

// The name is from before, so that a draft survives the update.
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
