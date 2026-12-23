// Folder tones: one complete current tone per physical folder, stored only in the state root.

import { createHash } from "node:crypto";
import { lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { compile } from "./compile.ts";
import { toCompileInput } from "./resolve.ts";
import type { Config, FolderTone } from "./config.ts";

/**
 * Whether the state root holds folder storage that may still mean something. Only a missing
 * `folders` directory or one holding nothing but empty per-folder directories, as releases leave,
 * proves there is none; links, files, other names, contents or unreadable entries all count.
 */
export function folderStoragePresent(root: string): boolean {
  const storage = join(root, "folders");
  try {
    const names = directoryEntries(storage);
    if (names === undefined) return false;
    return names === null || !names.every((name) => /^[0-9a-f]{64}$/.test(name) && directoryEntries(join(storage, name))?.length === 0);
  } catch {
    return true;
  }
}

/** A real directory's entries, unchanged while listed; null for any other entry, undefined when missing. */
function directoryEntries(path: string): string[] | null | undefined {
  const before = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (before === undefined) return undefined;
  if (!before.isDirectory()) return null;
  const names = readdirSync(path);
  const after = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return after?.isDirectory() && after.dev === before.dev && after.ino === before.ino &&
    after.mtimeNs === before.mtimeNs && after.ctimeNs === before.ctimeNs ? names : null;
}

/** The folder entry for a tone, with the digest of the exact artifact bytes it compiles to. */
export function toFolderTone(config: Config): FolderTone {
  const tone = {
    enabled: config.enabled, preset: config.preset, unsaved: config.unsaved, axes: { ...config.axes },
    persona: structuredClone(config.persona), safeword: config.safeword,
    speech_level: config.speech_level, address_frequency: config.address_frequency,
  };
  const sha256 = createHash("sha256").update(compile(toCompileInput({ ...config, ...tone })), "utf8").digest("hex");
  return { ...tone, sha256 };
}

/** The stored config with one folder's tone in place of the shared tone; shared settings stay. */
export function folderView(stored: Config, tone: FolderTone): Config {
  const { sha256: _, ...fields } = structuredClone(tone);
  return { ...structuredClone(stored), ...fields };
}

/**
 * A folder's physical identity: symlinks resolved and, on a case-insensitive volume, the case the
 * volume stores, so `proj` and `Proj` are one folder. A deleted folder keeps its surviving parents'
 * physical path, so its tone can still be found and released.
 */
export function physicalFolder(path: string): string {
  const lexical = resolve(path);
  try {
    const missing: string[] = [];
    let existing = lexical;
    while (lstatSync(existing, { throwIfNoEntry: false }) === undefined && dirname(existing) !== existing) {
      missing.unshift(basename(existing));
      existing = dirname(existing);
    }
    const real = realpathSync.native(existing);
    if (!statSync(real).isDirectory()) throw new RangeError(`${lexical} is not a directory`);
    return join(real, ...missing);
  } catch (cause) {
    if (cause instanceof RangeError) throw cause;
    throw new RangeError(`cannot read ${lexical}: ${(cause as Error).message}`);
  }
}

/**
 * The nearest assigned folder at or above a physical path, or null for the shared tone. `home` is the
 * folder of a bot run by its own tool: entries above it belong to other bots, so they are skipped.
 */
export function nearestFolder(folders: Config["folders"], start: string, home: string | null = null): string | null {
  if (folders === undefined) return null;
  for (let folder = start; ; folder = dirname(folder)) {
    if (Object.hasOwn(folders, folder) && !(home !== null && folder !== home && coversHome(folder, home))) return folder;
    if (dirname(folder) === folder) return null;
  }
}

/** Whether `folder` is `home` or above it. The user's home and its ancestors cannot hold a folder tone. */
export function coversHome(folder: string, home: string): boolean {
  const path = relative(folder, home);
  return path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}
