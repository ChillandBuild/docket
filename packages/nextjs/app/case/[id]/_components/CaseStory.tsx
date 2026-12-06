"use client";

import { useState } from "react";
import { WHY } from "./CheckpointsCard";
import { describeChange } from "./ObjectionCard";
import { type StoryTone, buildStory } from "~~/utils/docket/story";
import type { CaseDetail } from "~~/utils/docket/types";

const DOT: { [k in StoryTone]: string } = {
  neutral: "bg-base-300",
  good: "bg-success text-success-content",
  bad: "bg-error text-error-content",
  warn: "bg-warning text-warning-content",
  protected: "bg-base-content text-base-100",
};
const LINE: { [k in StoryTone]: string } = {
  neutral: "bg-base-300",
  good: "bg-success",
  bad: "bg-error",
  warn: "bg-warning",
  protected: "bg-base-content/60",
};
const STEP_MS = 350;
const MARK: { [k in StoryTone]: string } = { neutral: "·", good: "✓", bad: "✕", warn: "!", protected: "⛨" };

/** The case as an animated story: each step in order, each linked to the transaction that proves it. */
export const CaseStory = ({ c }: { c: CaseDetail }) => {
  const [run, setRun] = useState(0);
  const steps = buildStory(c, { describeChange, why: WHY });
  if (steps.length < 2) return null;

  return (
    <section className="panel lg:flex lg:max-h-[calc(100svh-6rem)] lg:flex-col" aria-labelledby="story">
      <div className="flex min-h-0 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="story" className="m-0 text-xl">
            The case, step by step
          </h2>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setRun(r => r + 1)}
            aria-label="replay the story"
          >
            ↻ Replay
          </button>
        </div>
        <p className="text-xs text-base-content/60">
          STAGED crisis on Hedera testnet and Sepolia. Every step links to its real transaction.
        </p>
        <ul key={run} className="timeline timeline-vertical timeline-compact -ml-2 min-h-0 overflow-y-auto pr-1">
          {steps.map((s, i) => (
            <li key={s.key} className="story-step" style={{ animationDelay: `${i * STEP_MS}ms` }}>
              {i > 0 && <hr className={LINE[s.tone]} />}
              <div className="timeline-middle">
                <span
                  className={`mono flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-medium ${DOT[s.tone]}`}
                  aria-hidden
                >
                  {MARK[s.tone]}
                </span>
              </div>
              <div className="timeline-end mb-3 ml-2">
                <div className="text-sm font-medium">{s.title}</div>
                <div className="text-sm text-base-content/70 break-words">
                  {s.detail}
                  {s.href && (
                    <>
                      {" · "}
                      <a href={s.href} target="_blank" rel="noopener noreferrer" className="link">
                        proof
                      </a>
                    </>
                  )}
                </div>
              </div>
              {i < steps.length - 1 && <hr className={LINE[steps[i + 1]!.tone]} />}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
