"""Offline UECOA master export; requires artifact_tool. Does not write to ERP."""
import argparse
import json
from pathlib import Path
from artifact_tool import Blob, SpreadsheetFile

COLUMNS = "code name_ar name_en parent_code level category normal_balance is_active is_postable legacy_only is_contra subledger_hint control_candidate intercompany_candidate statement_hint ifrs18_hint cashflow_policy reference_hint version template_account_id origin approval".split()
FLAGS = {"is_active", "is_postable", "legacy_only", "is_contra", "control_candidate", "intercompany_candidate"}


def export(source: Path, destination: Path) -> None:
    sheet = SpreadsheetFile.import_xlsx(Blob.load(str(source))).worksheets.get_item("UECOA_Master")
    values = sheet.get_used_range().values
    if not values or values[0] != COLUMNS:
        raise ValueError("Unexpected UECOA master headers")
    rows = []
    for line, values_row in enumerate(values[1:], 2):
        if all(value is None or value == "" for value in values_row):
            continue
        if len(values_row) != len(COLUMNS):
            raise ValueError(f"Row {line}: unexpected column count")
        row = dict(zip(COLUMNS, values_row))
        if row["parent_code"] is None:
            row["parent_code"] = ""
        for key, value in row.items():
            expected = bool if key in FLAGS else int if key == "level" else str
            if type(value) is not expected:
                raise ValueError(f"Row {line}: invalid {key}")
        rows.append(row)
    if not 1 <= len(rows) <= 10000:
        raise ValueError("Invalid row count")
    destination.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    export(args.source, args.destination)
