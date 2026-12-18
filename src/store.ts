import { create } from "zustand";
import { newStory, uid, type Story, type Lorebook } from "./types";
import { attachImportedLorebooks, migrateLorebooks } from "./lore/library";
import { validLorebook } from "./lore/import";
import { storage } from "./storage/stories";
import { statesForText } from "./generation/stateHistory";
import { flattenBranches } from "./branches";
import {
  changesPreferences,
  writingPreferences,
} from "./storage/writingPreferences";
const WRITING = "writing-preferences";
const NAVIGATION = "story-navigation";
interface Navigation {
  current: string;
  selected: Record<string, string>;
}

export const undoLimits = { min: 5, max: 100, default: 20 };
const UNDO_LIMIT_PREF = "undo-limit";

function validUndoLimit(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= undoLimits.min &&
    value <= undoLimits.max
  );
}

function limitHistory(story: Story, limit: number): Story {
  if (story.past.length <= limit && story.future.length <= limit) return story;
  return {
    ...story,
    past: story.past.slice(-limit),
    future: story.future.slice(0, limit),
  };
}

interface State extends Navigation {
  stories: Story[];
  lorebooks: Lorebook[];
  setLorebooks: (books: Lorebook[]) => void;
  ready: boolean;
  saving: boolean;
  saveError: string;
  undoLimit: number;
  setUndoLimit: (limit: number) => void;
  init: () => Promise<void>;
  patch: (patch: Partial<Story>) => void;
  edit: (text: string) => void;
  replace: (text: string) => void;
  undo: () => void;
  redo: () => void;
  add: (story?: Story) => void;
  branch: (story: Story) => void;
  select: (id: string) => void;
  remove: (id: string) => Promise<void>;
  flush: () => Promise<void>;
}
let queue = Promise.resolve();
let initialization: Promise<void> | undefined;
const pendingSaves = new Map<string, Story>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let savingCount = 0;
let preferences = new Map<string, unknown>();
const removed = new Set<string>();
let lastEdit:
  { storyId: string; text: string; at: number; kind: string } | undefined;
function persist(story?: Story) {
  if (story) pendingSaves.set(story.id, story);
  if (!useStore.getState().saving) useStore.setState({ saving: true });
  // Coalesce typing/streaming snapshots. Never queue a full database write per token.
  if (!saveTimer) saveTimer = setTimeout(flushPending, 500);
}
function flushPending() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const stories = [...pendingSaves.values()];
  const prefs = preferences;
  preferences = new Map();
  const deletions = [...removed];
  removed.clear();
  pendingSaves.clear();
  if (!stories.length && !prefs.size && !deletions.length) return;
  savingCount++;
  queue = queue
    .then(async () => {
      if (prefs.size || deletions.length || stories.length > 1)
        await storage.saveBatch(stories, prefs, deletions);
      else await storage.save(stories[0]);
    })
    .then(() => {
      useStore.setState({ saveError: "" });
    })
    .catch(() => {
      useStore.setState({
        saveError: "Local save failed. Export your project to keep your work.",
      });
    })
    .finally(() => {
      savingCount--;
      useStore.setState({
        saving:
          savingCount > 0 ||
          pendingSaves.size > 0 ||
          preferences.size > 0 ||
          removed.size > 0,
      });
    });
}
export const useStore = create<State>((set, get) => ({
  stories: [],
  lorebooks: [],
  setLorebooks: (books) => {
    const ids = new Set(books.map((b) => b.id));
    const stories = get().stories.map((s) => {
      if (!s.activeLorebooks?.some((id) => !ids.has(id))) return s;
      const changed = {
        ...s,
        activeLorebooks: s.activeLorebooks.filter((id) => ids.has(id)),
      };
      pendingSaves.set(s.id, changed);
      return changed;
    });
    set({ lorebooks: books, stories });
    preferences.set("lorebooks", books);
    persist();
  },
  current: "",
  selected: {},
  ready: false,
  saving: false,
  saveError: "",
  undoLimit: undoLimits.default,
  setUndoLimit: (undoLimit) => {
    const state = get();
    if (!validUndoLimit(undoLimit) || state.undoLimit === undoLimit) return;
    const stories = state.stories.map((story) =>
      limitHistory(story, undoLimit),
    );
    preferences.set(UNDO_LIMIT_PREF, undoLimit);
    set({ stories, undoLimit, saving: true });
    if (!saveTimer) saveTimer = setTimeout(flushPending, 500);
  },
  init: () =>
    (initialization ??= (async () => {
      let stories: Story[] = [];
      try {
        stories = await storage.all();
        const [savedBooks, savedUndoLimit, savedWriting, navigation] =
          await Promise.all([
            storage.pref("lorebooks"),
            storage.pref(UNDO_LIMIT_PREF),
            storage.pref(WRITING),
            storage.pref(NAVIGATION),
          ]);
        const undoLimit = validUndoLimit(savedUndoLimit)
          ? savedUndoLimit
          : undoLimits.default;
        if (
          savedBooks !== undefined &&
          (!Array.isArray(savedBooks) || !savedBooks.every(validLorebook))
        )
          throw new Error("Invalid saved lorebook library.");
        const migrated = migrateLorebooks(stories, savedBooks || []);
        if (migrated.changed)
          await storage.saveLibrary(migrated.stories, migrated.library);
        stories = migrated.stories;
        if (!stories.length) {
          stories = [newStory(true)];
          await storage.save(stories[0]);
        }
        const normalized = flattenBranches(stories);
        const changed = normalized.filter((story, i) => story !== stories[i]);
        const recent = [...normalized].sort((a, b) => b.modified - a.modified);
        const active =
          recent.find((story) => story.id === navigation?.current) ?? recent[0];
        const shared = savedWriting ?? writingPreferences(active);
        const selected: Record<string, string> = {};
        for (const story of recent) {
          const root = story.parent ?? story.id;
          if (!selected[root] || navigation?.selected?.[root] === story.id)
            selected[root] = story.id;
        }
        selected[active.parent ?? active.id] = active.id;
        if (!savedWriting || changed.length)
          await storage.saveBatch(changed, new Map([[WRITING, shared]]));
        set({
          stories: normalized.map((story) =>
            limitHistory({ ...story, ...shared }, undoLimit),
          ),
          lorebooks: migrated.library,
          current: active.id,
          selected,
          ready: true,
          undoLimit,
        });
      } catch {
        const story = newStory();
        set({
          ready: true,
          saveError: "Local storage unavailable. Your work is not being saved.",
          stories: stories.length ? stories : [story],
          current: stories.length ? stories[0].id : story.id,
        });
      }
    })()),
  patch: (patch) => {
    const state = get();
    const current = state.stories.find((story) => story.id === state.current)!;
    const updated = limitHistory({ ...current, ...patch }, state.undoLimit);
    const shared = changesPreferences(patch)
      ? writingPreferences(updated)
      : undefined;
    const documentChanged =
      !shared || Object.keys(patch).some((key) => !Object.hasOwn(shared, key));
    if (documentChanged) updated.modified = Date.now();
    if (shared) preferences.set(WRITING, shared);
    set({
      stories: state.stories.map((story) => {
        if (story === current) return updated;
        return shared ? { ...story, ...shared } : story;
      }),
    });
    persist(documentChanged ? updated : undefined);
  },
  edit: (text) => {
    const s = get().stories.find((x) => x.id === get().current)!;
    if (text === s.text) return;
    const kind = text.length > s.text.length ? "insert" : "delete";
    const contiguous =
      (kind === "insert" && text.length === s.text.length + 1) ||
      (kind === "delete" && text.length === s.text.length - 1);
    const grouped =
      lastEdit?.storyId === s.id &&
      lastEdit.text === s.text &&
      lastEdit.kind === kind &&
      Date.now() - lastEdit.at < 1000 &&
      contiguous &&
      !text.endsWith("\n") &&
      !s.text.endsWith("\n");
    get().patch({
      text,
      past: grouped ? s.past : [...s.past, s.text],
      future: [],
    });
    lastEdit = { storyId: s.id, text, at: Date.now(), kind };
  },
  replace: (text) => {
    lastEdit = undefined;
    get().edit(text);
    lastEdit = undefined;
  },
  undo: () => {
    lastEdit = undefined;
    const s = get().stories.find((x) => x.id === get().current)!;
    if (!s.past.length) return;
    const target = s.past.at(-1)!;
    const segment = s.segments.findLast(
      (x) => x.after === s.text && x.before === target,
    );
    get().patch({
      text: target,
      past: s.past.slice(0, -1),
      future: [s.text, ...s.future],
      ...statesForText(s, target, segment?.statesBefore),
      ...(segment?.notesBefore
        ? { notes: structuredClone(segment.notesBefore), pending: [] }
        : {}),
    });
  },
  redo: () => {
    lastEdit = undefined;
    const s = get().stories.find((x) => x.id === get().current)!;
    if (!s.future.length) return;
    const segment = s.segments.findLast(
      (x) => x.before === s.text && x.after === s.future[0],
    );
    get().patch({
      text: s.future[0],
      future: s.future.slice(1),
      past: [...s.past, s.text],
      ...statesForText(s, s.future[0], segment?.statesAfter),
      ...(segment?.notesAfter
        ? { notes: structuredClone(segment.notesAfter), pending: [] }
        : {}),
    });
  },
  add: (story) => {
    const source = story ?? newStory();
    const attached = attachImportedLorebooks(source, get().lorebooks);
    if (attached.library.length !== get().lorebooks.length)
      get().setLorebooks(attached.library);
    const current = get().stories.find((s) => s.id === get().current);
    const created = limitHistory(
      {
        ...attached.stories[0],
        ...writingPreferences(current ?? source),
        id: uid(),
        parent: undefined,
        modified: Date.now(),
      },
      get().undoLimit,
    );
    set((state) => ({ stories: [...state.stories, created] }));
    pendingSaves.set(created.id, created);
    get().select(created.id);
  },
  branch: (story) => {
    const created = {
      ...story,
      id: uid(),
      parent: story.parent ?? story.id,
      modified: Date.now(),
    };
    set((state) => ({ stories: [...state.stories, created] }));
    pendingSaves.set(created.id, created);
    get().select(created.id);
  },
  select: (current) => {
    const state = get();
    const story = state.stories.find((s) => s.id === current);
    if (!story) return;
    lastEdit = undefined;
    const selected = { ...state.selected, [story.parent ?? current]: current };
    preferences.set(NAVIGATION, { current, selected });
    set({ current, selected, saving: true });
    flushPending();
  },
  remove: async (id) => {
    const state = get();
    const target = state.stories.find((story) => story.id === id);
    if (!target) return;
    const stories = state.stories.filter((story) => {
      if (story.id !== id && story.parent !== id) return true;
      pendingSaves.delete(story.id);
      removed.add(story.id);
      return false;
    });
    const selected = { ...state.selected };
    if (!target.parent) delete selected[id];
    else if (selected[target.parent] === id)
      selected[target.parent] = target.parent;
    set({ stories, selected });
    if (!stories.length)
      get().add({ ...newStory(), ...writingPreferences(target) });
    else {
      const root = stories.find((s) => !s.parent)!;
      const next =
        stories.find((s) => s.id === state.current)?.id ??
        target.parent ??
        selected[root.id] ??
        root.id;
      get().select(next);
    }
    await queue;
  },
  flush: async () => {
    flushPending();
    await queue;
  },
}));
