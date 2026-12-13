/** Server only: a prompt's live check looked up by id, which needs the answer bank (kept out of live.ts, which the browser loads). */
import { PROMPTS_BY_ID } from "@/data/bank";
import type { LiveCheck } from "@/data/schema";
import { liveCheckOf } from "./live";

export const liveCheck = (promptId: string): LiveCheck | null => liveCheckOf(PROMPTS_BY_ID.get(promptId));
export const isLivePrompt = (promptId: string): boolean => liveCheck(promptId) !== null;
