/**
 * Every prompt in the game, grouped by category, ordered broad → specific within each category.
 * Answers live separately in ./answers/<category>.json, keyed by prompt id.
 * A prompt with no answers yet is listed in UPCOMING_PROMPTS and is not playable.
 */
import type { CategoryId, PackId } from "./schema";

export interface Question {
  id: string;
  category: CategoryId;
  pack: PackId;
  text: string;
}

export const QUESTIONS: Question[] = [
  // ---- academic ----
  { id: "academic-berkeley-major", category: "academic", pack: "lore", text: "Name a Berkeley major" },
  { id: "academic-berkeley-minor", category: "academic", pack: "lore", text: "Name a Berkeley minor" },
  { id: "academic-berkeley-professor", category: "academic", pack: "lore", text: "Name a Berkeley professor" },
  { id: "academic-berkeley-cs-professor", category: "academic", pack: "lore", text: "Name a Berkeley CS professor" },
  { id: "academic-berkeley-haas-professor", category: "academic", pack: "lore", text: "Name a Berkeley Haas professor" },
  { id: "academic-berkeley-class", category: "academic", pack: "lore", text: "Name a Berkeley class" },
  { id: "academic-berkeley-cs-class", category: "academic", pack: "lore", text: "Name a Berkeley CS class" },
  { id: "academic-berkeley-decal", category: "academic", pack: "lore", text: "Name a Berkeley DeCal" },
  { id: "academic-berkeley-college", category: "academic", pack: "lore", text: "Name a Berkeley college" },
  { id: "academic-berkeley-research-lab", category: "academic", pack: "lore", text: "Name a Berkeley research lab" },
  // ---- clubs ----
  { id: "clubs-berkeley-club", category: "clubs", pack: "lore", text: "Name a Berkeley club" },
  { id: "clubs-berkeley-consulting-club", category: "clubs", pack: "lore", text: "Name a Berkeley consulting club" },
  { id: "clubs-berkeley-tech-consulting-club", category: "clubs", pack: "lore", text: "Name a Berkeley tech consulting club" },
  { id: "clubs-berkeley-tech-club", category: "clubs", pack: "lore", text: "Name a Berkeley tech club" },
  { id: "clubs-berkeley-business-club", category: "clubs", pack: "lore", text: "Name a Berkeley business club" },
  { id: "clubs-berkeley-startup-club", category: "clubs", pack: "lore", text: "Name a Berkeley startup club" },
  { id: "clubs-berkeley-health-club", category: "clubs", pack: "lore", text: "Name a Berkeley health club" },
  { id: "clubs-berkeley-engineering-club", category: "clubs", pack: "lore", text: "Name a Berkeley engineering club" },
  { id: "clubs-berkeley-dance-team", category: "clubs", pack: "lore", text: "Name a Berkeley dance team" },
  { id: "clubs-berkeley-club-sport", category: "clubs", pack: "lore", text: "Name a Berkeley club sport" },
  { id: "clubs-person-in-a-berkeley-consulting-club", category: "clubs", pack: "lore", text: "Name a person in a Berkeley consulting club" },
  { id: "clubs-person-in-a-berkeley-tech-club", category: "clubs", pack: "lore", text: "Name a person in a Berkeley tech club" },
  { id: "clubs-person-in-berkeley-consulting-diversatech-or-voyag", category: "clubs", pack: "lore", text: "Name a person in Berkeley Consulting, DiversaTech, or Voyager" },
  { id: "clubs-person-in-vcg-the-berkeley-group-or-180-degrees-co", category: "clubs", pack: "lore", text: "Name a person in VCG, The Berkeley Group, or 180 Degrees Consulting" },
  { id: "clubs-person-in-codebase-blueprint-or-launchpad", category: "clubs", pack: "lore", text: "Name a person in Codebase, Blueprint, or Launchpad" },
  // ---- people ----
  { id: "people-famous-berkeley-alum", category: "people", pack: "lore", text: "Name a famous Berkeley alum" },
  { id: "people-berkeley-founder", category: "people", pack: "lore", text: "Name a Berkeley founder" },
  { id: "people-yc-berkeley-founder", category: "people", pack: "lore", text: "Name a YC Berkeley founder" },
  { id: "people-berkeley-cal-athlete", category: "people", pack: "lore", text: "Name a Berkeley Cal athlete" },
  { id: "people-cal-football-player", category: "people", pack: "lore", text: "Name a Cal football player" },
  { id: "people-cal-basketball-player", category: "people", pack: "lore", text: "Name a Cal basketball player" },
  { id: "people-cal-olympian", category: "people", pack: "lore", text: "Name a Cal Olympian" },
  { id: "people-berkeley-microinfluencer", category: "people", pack: "lore", text: "Name a Berkeley microinfluencer" },
  { id: "people-berkeley-content-creator", category: "people", pack: "lore", text: "Name a Berkeley content creator" },
  { id: "people-berkeley-student-everyone-knows", category: "people", pack: "lore", text: "Name a Berkeley student everyone knows" },
  // ---- greek ----
  { id: "greek-berkeley-frat", category: "greek", pack: "lore", text: "Name a Berkeley frat" },
  { id: "greek-berkeley-sorority", category: "greek", pack: "lore", text: "Name a Berkeley sorority" },
  { id: "greek-berkeley-business-frat", category: "greek", pack: "lore", text: "Name a Berkeley business frat" },
  { id: "greek-berkeley-professional-frat", category: "greek", pack: "lore", text: "Name a Berkeley professional frat" },
  { id: "greek-person-in-a-berkeley-frat", category: "greek", pack: "lore", text: "Name a person in a Berkeley frat" },
  { id: "greek-person-in-a-berkeley-sorority", category: "greek", pack: "lore", text: "Name a person in a Berkeley sorority" },
  { id: "greek-person-in-a-berkeley-business-frat", category: "greek", pack: "lore", text: "Name a person in a Berkeley business frat" },
  // ---- places ----
  { id: "places-berkeley-food-spot", category: "places", pack: "eats", text: "Name a Berkeley food spot" },
  { id: "places-berkeley-restaurant", category: "places", pack: "eats", text: "Name a Berkeley restaurant" },
  { id: "places-berkeley-boba-spot", category: "places", pack: "eats", text: "Name a Berkeley boba spot" },
  { id: "places-berkeley-coffee-shop", category: "places", pack: "eats", text: "Name a Berkeley coffee shop" },
  { id: "places-berkeley-late-night-food-spot", category: "places", pack: "eats", text: "Name a Berkeley late night food spot" },
  { id: "places-berkeley-dining-hall", category: "places", pack: "eats", text: "Name a Berkeley dining hall" },
  { id: "places-berkeley-bar", category: "places", pack: "eats", text: "Name a Berkeley bar" },
  { id: "places-berkeley-library", category: "places", pack: "eats", text: "Name a Berkeley library" },
  { id: "places-berkeley-study-spot", category: "places", pack: "eats", text: "Name a Berkeley study spot" },
  { id: "places-berkeley-dorm", category: "places", pack: "eats", text: "Name a Berkeley dorm" },
  { id: "places-berkeley-building", category: "places", pack: "eats", text: "Name a Berkeley building" },
  { id: "places-berkeley-landmark", category: "places", pack: "eats", text: "Name a Berkeley landmark" },
  // ---- bayarea ----
  { id: "bayarea-city-near-berkeley", category: "bayarea", pack: "hills", text: "Name a city near Berkeley" },
  { id: "bayarea-bay-area-city", category: "bayarea", pack: "hills", text: "Name a Bay Area city" },
  { id: "bayarea-bart-stop", category: "bayarea", pack: "hills", text: "Name a BART stop" },
  { id: "bayarea-bart-line", category: "bayarea", pack: "hills", text: "Name a BART line" },
  { id: "bayarea-spot-in-sf", category: "bayarea", pack: "hills", text: "Name a spot in SF" },
  { id: "bayarea-sf-neighborhood", category: "bayarea", pack: "hills", text: "Name an SF neighborhood" },
  { id: "bayarea-spot-in-oakland", category: "bayarea", pack: "hills", text: "Name a spot in Oakland" },
  { id: "bayarea-bay-area-day-trip", category: "bayarea", pack: "hills", text: "Name a Bay Area day trip" },
  { id: "bayarea-bay-area-hike", category: "bayarea", pack: "hills", text: "Name a Bay Area hike" },
  { id: "bayarea-bay-area-beach", category: "bayarea", pack: "hills", text: "Name a Bay Area beach" },
  { id: "bayarea-bay-area-tourist-spot", category: "bayarea", pack: "hills", text: "Name a Bay Area tourist spot" },
  { id: "bayarea-bay-area-bridge", category: "bayarea", pack: "hills", text: "Name a Bay Area bridge" },
  { id: "bayarea-bay-area-airport", category: "bayarea", pack: "hills", text: "Name a Bay Area airport" },
  { id: "bayarea-bay-area-mall", category: "bayarea", pack: "hills", text: "Name a Bay Area mall" },
  { id: "bayarea-bay-area-concert-venue", category: "bayarea", pack: "hills", text: "Name a Bay Area concert venue" },
  { id: "bayarea-bay-area-sports-team", category: "bayarea", pack: "hills", text: "Name a Bay Area sports team" },
  { id: "bayarea-bay-area-athlete", category: "bayarea", pack: "hills", text: "Name a Bay Area athlete" },
  { id: "bayarea-bay-area-tech-company", category: "bayarea", pack: "hills", text: "Name a Bay Area tech company" },
  { id: "bayarea-bay-area-college", category: "bayarea", pack: "hills", text: "Name a Bay Area college" },
  { id: "bayarea-bay-area-food-chain", category: "bayarea", pack: "hills", text: "Name a Bay Area food chain" },
  { id: "bayarea-bay-area-artist", category: "bayarea", pack: "hills", text: "Name a Bay Area artist" },
  { id: "bayarea-bay-area-slang-word", category: "bayarea", pack: "hills", text: "Name a Bay Area slang word" },
  // ---- misc ----
  { id: "misc-place-to-live-in-berkeley", category: "misc", pack: "lore", text: "Name a place to live in Berkeley" },
  { id: "misc-berkeley-apartment-building", category: "misc", pack: "lore", text: "Name a Berkeley apartment building" },
  { id: "misc-berkeley-street-to-live-on", category: "misc", pack: "lore", text: "Name a Berkeley street to live on" },
  { id: "misc-berkeley-neighborhood", category: "misc", pack: "lore", text: "Name a Berkeley neighborhood" },
  { id: "misc-berkeley-student-discount", category: "misc", pack: "lore", text: "Name a Berkeley student discount" },
  { id: "misc-berkeley-food-deal", category: "misc", pack: "lore", text: "Name a Berkeley food deal" },
  { id: "misc-free-thing-berkeley-students-get", category: "misc", pack: "lore", text: "Name a free thing Berkeley students get" },
  { id: "misc-subscription-berkeley-students-get-free", category: "misc", pack: "lore", text: "Name a subscription Berkeley students get free" },
  { id: "misc-berkeley-student-job", category: "misc", pack: "lore", text: "Name a Berkeley student job" },
  { id: "misc-way-to-get-around-berkeley", category: "misc", pack: "lore", text: "Name a way to get around Berkeley" },
  { id: "misc-berkeley-store", category: "misc", pack: "lore", text: "Name a Berkeley store" },
  { id: "misc-place-to-work-out-in-berkeley", category: "misc", pack: "lore", text: "Name a place to work out in Berkeley" },
  { id: "misc-thing-to-do-in-berkeley-on-a-weekend", category: "misc", pack: "lore", text: "Name a thing to do in Berkeley on a weekend" },
  { id: "misc-berkeley-app", category: "misc", pack: "lore", text: "Name a Berkeley app" },
  { id: "misc-berkeley-event", category: "misc", pack: "lore", text: "Name a Berkeley event" },
  { id: "misc-berkeley-tradition", category: "misc", pack: "lore", text: "Name a Berkeley tradition" },
  { id: "misc-berkeley-slang-word", category: "misc", pack: "lore", text: "Name a Berkeley slang word" },
];
