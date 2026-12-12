/** Where the scene's artwork lives. Shared by the scene (client) and the root layout's preloads (server). */
export const SCENE_ART_DIR = "/scene";

/** The daytime art the first screen needs. */
export const SCENE_DAY_ART: readonly string[] = ["horizon", "tower", "ground", "tree"].map((n) => `${SCENE_ART_DIR}/${n}.webp`);
