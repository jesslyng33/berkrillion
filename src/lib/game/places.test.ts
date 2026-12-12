import { describe, expect, it } from "vitest";
import { nameFits, typeFits } from "./places";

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
  const restaurant = ["restaurant", "*_restaurant", "meal_takeaway"];
  const dimSum = ["dim_sum_restaurant", "dumpling_restaurant", "chinese_restaurant", "food"];

  it("matches any of a prompt's place types, with * as a wildcard", () => {
    expect(typeFits(restaurant, dimSum)).toBe(true);
    expect(typeFits(["cafe", "tea_house"], dimSum)).toBe(false);
    expect(typeFits(["pizza*", "*_pizza*"], ["pizza_restaurant"])).toBe(true);
    expect(typeFits(["*dessert*"], ["dessert_shop"])).toBe(true);
    expect(typeFits(["*"], ["dentist"])).toBe(true);
    expect(typeFits(["store", "*_store"], ["clothing_store"])).toBe(true);
    expect(typeFits(["store", "*_store"], ["restaurant"])).toBe(false);
  });
});
