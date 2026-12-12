import { describe, expect, it } from "vitest";
import { isPlacePrompt, nameFits, placeKey, typeFits } from "./places";

describe("nameFits", () => {
  it("accepts the place the player meant", () => {
    expect(nameFits("dumplings family", "Dumplings Family")).toBe(true);
    expect(nameFits("dumpling family", "Dumplings Family")).toBe(true);
    expect(nameFits("chahalo", "ChaHalo 茶话弄 - Berkeley")).toBe(true);
    expect(nameFits("cha halo", "ChaHalo")).toBe(true);
    expect(nameFits("peets", "Peet's Coffee")).toBe(true);
    expect(nameFits("Asha Tea House", "Asha Tea House")).toBe(true);
    expect(nameFits("sharetae", "Sharetea")).toBe(true); // one typo
  });

  it("rejects Google's loose look-alikes and generic guesses", () => {
    expect(nameFits("dumplings family", "Dumpling Time")).toBe(false);
    expect(nameFits("dumpling", "Dumpling Kitchen")).toBe(false);
    expect(nameFits("coffee", "Coffee Shop")).toBe(false);
    expect(nameFits("the cafe", "Cafe Strada")).toBe(false);
    expect(nameFits("ab", "AB")).toBe(false);
    expect(nameFits("pizza", "Pizza Pizzazz")).toBe(false);
  });
});

describe("typeFits", () => {
  it("takes the kind of place each prompt asks for", () => {
    const dimSum = ["dim_sum_restaurant", "dumpling_restaurant", "chinese_restaurant", "restaurant", "food"];
    expect(typeFits("food-berkeley-restaurant", dimSum)).toBe(true);
    expect(typeFits("food-berkeley-food-spot", dimSum)).toBe(true);
    expect(typeFits("food-berkeley-boba-or-coffee-spot", dimSum)).toBe(false);
    expect(typeFits("food-berkeley-boba-or-coffee-spot", ["tea_house", "cafe", "food"])).toBe(true);
    expect(typeFits("food-berkeley-pizza-or-dessert-spot", ["pizza_restaurant", "restaurant"])).toBe(true);
    expect(typeFits("food-berkeley-dining-hall-or-grocery-store", ["gas_station", "convenience_store"])).toBe(true);
    expect(typeFits("location-berkeley-store", ["clothing_store", "store"])).toBe(true);
    expect(typeFits("location-berkeley-store", ["restaurant"])).toBe(false);
  });

  it("only place prompts take the check", () => {
    expect(isPlacePrompt("food-berkeley-restaurant")).toBe(true);
    expect(isPlacePrompt("clubs-berkeley-tech-club")).toBe(false);
    expect(typeFits("clubs-berkeley-tech-club", ["restaurant"])).toBe(false);
  });
});

describe("placeKey", () => {
  it("saves a guess under its normalized words", () => {
    expect(placeKey("The Cheese Board!")).toBe(placeKey("cheese board"));
    expect(placeKey("  Dumplings   Family ")).toBe("dumplings family");
  });
});
