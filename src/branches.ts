import type { Story } from "./types";

// Legacy saves can link to another branch. Resolve the chain once at startup
// so removing an intermediate branch cannot orphan its descendants.
export function flattenBranches(stories: Story[]) {
  const byId = new Map(stories.map((story) => [story.id, story]));
  return stories.map((story) => {
    if (!story.parent) return story;
    let root = story;
    const seen = new Set<string>();
    while (root.parent) {
      if (seen.has(root.id)) return { ...story, parent: undefined };
      seen.add(root.id);
      const parent = byId.get(root.parent);
      if (!parent) break;
      root = parent;
    }
    const parent = story === root ? undefined : root.id;
    return story.parent === parent ? story : { ...story, parent };
  });
}

export function storyCards(stories: Story[], selected: Record<string, string>) {
  const byId = new Map(stories.map((story) => [story.id, story]));
  return stories
    .filter((s) => !s.parent)
    .map((root) => {
      const last = byId.get(selected[root.id]);
      const active = last?.parent === root.id ? last : root;
      return { root, active };
    })
    .sort((a, b) => b.active.modified - a.active.modified);
}

export function branchLabel(story: Story) {
  if (!story.parent) return "Main";
  return (
    story.title.match(/ · (Branch \d+)$/i)?.[1] || story.title || "Untitled"
  );
}
