/** The current giveaway message, shown on the blimp's banner (two lines) and in the ticker under the home title. */
export const PROMO_LINES = ["10 random winners that play today", "and tomorrow will win $25 in duffl cash!"] as const;

/** The whole message on one line, for the ticker and screen readers. */
export const PROMO_TEXT = PROMO_LINES.join(" ");

/** How to enter, shown in the name box. */
export const PROMO_ENTRY = "Put your IG @ as your name to enter the duffl cash raffle!";
