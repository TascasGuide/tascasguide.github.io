import { describe, expect, it } from "vitest";
import { closedWeekdays, isOpenOn, lisbonWeekday, weekdayName } from "../src/domain/hours.ts";

describe("closedWeekdays", () => {
  it.each([
    ["Domingo", [0]],
    ["Sábado", [6]],
    ["Segunda e terça", [1, 2]],
    ["Domingo e segunda", [0, 1]],
    ["Segunda a quinta", [1, 2, 3, 4]],
    ["Sábado a segunda", [0, 1, 6]],
    ["Terça-feira", [2]],
    ["Todos os dias", []],
    ["Todos os dias (segunda-feira encerra ao jantar conforme época)", []],
  ])("reads %s", (phrase, days) => {
    expect(closedWeekdays(phrase)).toEqual(days);
  });

  it("does not count a day the house only closes for part of", () => {
    expect(closedWeekdays("Domingo ao jantar")).toEqual([]);
    expect(closedWeekdays("Segunda (jantar)")).toEqual([]);
  });

  it("keeps the full rest day and drops the partial one in an aside", () => {
    expect(closedWeekdays("Segunda (e domingo à tarde)")).toEqual([1]);
    expect(closedWeekdays("Quarta (e quinta ao jantar)")).toEqual([3]);
    expect(closedWeekdays("Quinta (e último domingo do mês)")).toEqual([4]);
  });

  it("counts a seasonal rest day all year", () => {
    expect(closedWeekdays("Segunda e terça, de julho a dezembro")).toEqual([1, 2]);
  });

  it("gives up on a phrase it cannot read", () => {
    expect(closedWeekdays("Feriados")).toBeNull();
    expect(closedWeekdays("Segunda a quarta a sexta")).toBeNull();
    expect(closedWeekdays("(jantar)")).toBeNull();
  });
});

describe("isOpenOn", () => {
  it("answers yes, no, or unknown", () => {
    expect(isOpenOn({ closedDays: "Domingo" }, 0)).toBe(false);
    expect(isOpenOn({ closedDays: "Domingo" }, 1)).toBe(true);
    expect(isOpenOn({ closedDays: "Todos os dias" }, 0)).toBe(true);
    expect(isOpenOn({}, 0)).toBeNull();
    expect(isOpenOn({ closedDays: "Feriados" }, 0)).toBeNull();
  });
});

describe("lisbonWeekday", () => {
  it("uses the day in Portugal, not the day in UTC or on the device", () => {
    // 23:30 UTC on a summer Saturday is already Sunday 00:30 in Lisbon.
    expect(lisbonWeekday(new Date("2026-07-04T23:30:00Z"))).toBe(0);
    // In winter Lisbon is on UTC: still Saturday.
    expect(lisbonWeekday(new Date("2026-12-19T23:30:00Z"))).toBe(6);
  });

  it("names the weekday as it reads in a sentence", () => {
    expect(weekdayName(4)).toBe("quinta-feira");
    expect(weekdayName(0)).toBe("domingo");
  });
});
