import { decimalText, decimalTextCompare } from "./decimalText";

export type AssetAccount = {
  id: string;
  category: string;
  normal_side: string;
  postable: boolean;
  active: boolean;
};

export type AssetCategory = {
  id: string;
  asset_account_id: string | null;
  accum_depr_account_id: string | null;
  depr_expense_account_id: string | null;
};

export type AssetDraft = {
  categoryId: string;
  code: string;
  nameEn: string;
  nameAr: string;
  acquisitionDate: string;
  cost: string;
  salvageValue: string;
  usefulLifeMonths: string;
};

export function isAssetCategoryPostable(category: AssetCategory, accounts: AssetAccount[]) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const asset = category.asset_account_id ? accountById.get(category.asset_account_id) : undefined;
  const accumulated = category.accum_depr_account_id
    ? accountById.get(category.accum_depr_account_id)
    : undefined;
  const expense = category.depr_expense_account_id
    ? accountById.get(category.depr_expense_account_id)
    : undefined;
  return Boolean(
    asset?.active &&
    asset.postable &&
    asset.category === "ASSET" &&
    asset.normal_side === "D" &&
    accumulated?.active &&
    accumulated.postable &&
    accumulated.category === "ASSET" &&
    accumulated.normal_side === "C" &&
    expense?.active &&
    expense.postable &&
    expense.category === "EXPENSE" &&
    expense.normal_side === "D" &&
    new Set([asset.id, accumulated.id, expense.id]).size === 3,
  );
}

export function validIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function positiveInteger(value: string) {
  if (!/^\d+$/.test(value.trim())) throw new Error("Useful life must be a positive integer");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2147483647)
    throw new Error("Useful life must be a positive integer");
  return parsed;
}

export function fixedAssetSaveArgs(draft: AssetDraft, categories: AssetCategory[]) {
  const categoryId = draft.categoryId.trim();
  if (!categories.some((category) => category.id === categoryId))
    throw new Error("Select a category configured for the selected company");
  if (!draft.code.trim()) throw new Error("Asset code is required");
  if (!draft.nameEn.trim() && !draft.nameAr.trim())
    throw new Error("An English or Arabic asset name is required");
  if (!validIsoDate(draft.acquisitionDate)) throw new Error("Acquisition date is invalid");
  const cost = decimalText(draft.cost, "positive");
  const salvage = decimalText(draft.salvageValue, "nonnegative");
  if (decimalTextCompare(salvage, cost) > 0) throw new Error("Salvage value cannot exceed cost");
  return {
    p_id: null,
    p_category_id: categoryId,
    p_code: draft.code.trim(),
    p_name: (draft.nameEn.trim() || draft.nameAr.trim()).slice(0, 250),
    p_name_ar: draft.nameAr.trim() || null,
    p_name_en: draft.nameEn.trim() || null,
    p_acq_date: draft.acquisitionDate,
    p_cost: cost,
    p_salvage: salvage,
    p_useful_life_months: positiveInteger(draft.usefulLifeMonths),
    p_cost_center: null,
    p_profit_center: null,
    p_segment: null,
  };
}
