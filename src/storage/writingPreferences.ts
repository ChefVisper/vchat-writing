import type { Story } from "../types";

const sharedKeys = [
  "connection",
  "noteConnection",
  "noteConnectionMode",
  "settings",
  "loreBudget",
  "writingPreset",
  "writersBlock",
  "ff54",
  "promptTemplate",
  "writersBlockTemplate",
  "notePromptTemplate",
] as const;
export type WritingPreferences = Pick<Story, (typeof sharedKeys)[number]>;

export function writingPreferences(story: Story): WritingPreferences {
  return Object.fromEntries(
    sharedKeys.map((key) => [key, story[key]]),
  ) as WritingPreferences;
}

export function changesPreferences(patch: Partial<Story>) {
  return sharedKeys.some((key) => Object.hasOwn(patch, key));
}
