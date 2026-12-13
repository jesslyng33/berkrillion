/**
 * The real prompt bank from the local files, for tests. A fresh clone doesn't have the files until
 * `npm run content:pull`, so tests that need them use `describe.skipIf(!HAS_CONTENT)`.
 */
import { buildBank, type Bank } from "@/data/bank";
import { hasLocalContent, readLocalFiles } from "@/lib/content/localFiles";
import type { ContentFiles } from "@/lib/content/types";

export const HAS_CONTENT = hasLocalContent();

let files: ContentFiles | null = null;
let bank: Bank | null = null;

export const localFiles = (): ContentFiles => (files ??= readLocalFiles());
export const localBank = (): Bank => (bank ??= buildBank(localFiles()));
