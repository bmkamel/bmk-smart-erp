import { describe, expect, it } from "vitest";
import {
  fixedAssetSaveArgs,
  isAssetCategoryPostable,
  validIsoDate,
  type AssetAccount,
} from "@/lib/bmk/fixedAssets";

const ids = {
  category: "11111111-1111-4111-8111-111111111111",
  asset: "22222222-2222-4222-8222-222222222222",
  accumulated: "33333333-3333-4333-8333-333333333333",
  expense: "44444444-4444-4444-8444-444444444444",
  wrong: "55555555-5555-4555-8555-555555555555",
};
const accounts: AssetAccount[] = [
  { id: ids.asset, category: "ASSET", normal_side: "D", active: true, postable: true },
  { id: ids.accumulated, category: "ASSET", normal_side: "C", active: true, postable: true },
  { id: ids.expense, category: "EXPENSE", normal_side: "D", active: true, postable: true },
  { id: ids.wrong, category: "ASSET", normal_side: "D", active: false, postable: true },
];
const category = {
  id: ids.category,
  asset_account_id: ids.asset,
  accum_depr_account_id: ids.accumulated,
  depr_expense_account_id: ids.expense,
};
const draft = {
  categoryId: ids.category,
  code: "FA-100",
  nameEn: "Production machine",
  nameAr: "آلة إنتاج",
  acquisitionDate: "2026-12-01",
  cost: "9007199254740993.125",
  salvageValue: "0.125",
  usefulLifeMonths: "120",
};

describe("fixed asset register controls", () => {
  it("requires active, postable, company chart mappings with the expected account classes", () => {
    expect(isAssetCategoryPostable(category, accounts)).toBe(true);
    expect(
      isAssetCategoryPostable({ ...category, accum_depr_account_id: ids.asset }, accounts),
    ).toBe(false);
    expect(
      isAssetCategoryPostable({ ...category, depr_expense_account_id: ids.wrong }, accounts),
    ).toBe(false);
    expect(isAssetCategoryPostable({ ...category, asset_account_id: null }, accounts)).toBe(false);
  });

  it("preserves exact financial text and maps bilingual asset fields to the RPC contract", () => {
    expect(fixedAssetSaveArgs(draft, [category])).toEqual({
      p_id: null,
      p_category_id: ids.category,
      p_code: "FA-100",
      p_name: "Production machine",
      p_name_ar: "آلة إنتاج",
      p_name_en: "Production machine",
      p_acq_date: "2026-12-01",
      p_cost: "9007199254740993.125",
      p_salvage: "0.125",
      p_useful_life_months: 120,
      p_cost_center: null,
      p_profit_center: null,
      p_segment: null,
    });
  });

  it("rejects dates, categories and amounts that are not safe for the selected company", () => {
    expect(validIsoDate("2026-02-29")).toBe(false);
    expect(() => fixedAssetSaveArgs({ ...draft, categoryId: ids.wrong }, [category])).toThrow(
      /category/i,
    );
    expect(() =>
      fixedAssetSaveArgs({ ...draft, acquisitionDate: "2026-13-01" }, [category]),
    ).toThrow(/date/i);
    expect(() => fixedAssetSaveArgs({ ...draft, cost: "not-money" }, [category])).toThrow(
      /decimal/i,
    );
    expect(() =>
      fixedAssetSaveArgs({ ...draft, salvageValue: "9007199254740994" }, [category]),
    ).toThrow(/exceed/i);
    expect(() => fixedAssetSaveArgs({ ...draft, usefulLifeMonths: "1.5" }, [category])).toThrow(
      /integer/i,
    );
  });
});
