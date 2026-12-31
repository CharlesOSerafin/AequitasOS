"use client";

import { useState } from "react";

// Asks before it does anything. Goes in a row that can wrap.
export default function DeleteButton({
  question,
  onDelete,
}: {
  question: string;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="button button-quiet button-danger"
      >
        Delete
      </button>
    );
  }

  return (
    <div role="group" aria-label="Delete" className="w-full space-y-2">
      <p>{question}</p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onDelete}
          className="button button-danger flex-1 border-danger"
        >
          Yes, delete
        </button>
        <button
          type="button"
          autoFocus
          onClick={() => setAsking(false)}
          className="button flex-1"
        >
          Keep it
        </button>
      </div>
    </div>
  );
}
