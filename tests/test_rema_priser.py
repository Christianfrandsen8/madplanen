import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import rema_priser as r  # noqa: E402

CATALOGUE = {"data": {"name": "Rema1000 DK", "departments": [
    {"id": 20, "name": "Frugt & grønt", "categories": [
        {"id": 1, "name": "Grøntsager", "items": [
            {"id": 101, "name": "AGURK", "underline": "1 STK. / KLASSE 1",
             "pricing": {"price": 6, "normal_price": 6, "is_on_discount": False}},
            {"id": 102, "name": "PEBERFRUGTER", "underline": "3 STK. / SPANIEN",
             "pricing": {"price": 15, "normal_price": 20, "is_on_discount": True,
                         "price_changes_on": "2026-12-14", "price_changes_type": "campaign"}},
        ]}]},
    {"id": 60, "name": "Mejeri", "categories": [
        {"id": 2, "name": "Mælk", "items": [
            {"id": 201, "name": "LETMÆLK", "underline": "1 LTR. / ARLA", "bar_codes": ["5701234567890"],
             "pricing": {"price": 12.95, "normal_price": 12.95, "is_on_discount": False},
             "images": [{"small": "s.jpg", "medium": "m.jpg"}]},
            {"id": 202, "name": "YOGHURT", "underline": "2 X 500 GR.",
             "pricing": {"price": 20, "normal_price": 20}},
            {"id": 203, "name": "UDEN PRIS", "pricing": {}},
        ]}]},
]}}


class SizeTest(unittest.TestCase):
    def test_units(self):
        cases = {
            "500 GR. / KLASSE 1": (Decimal("500"), "g"),
            "1 KG": (Decimal("1000"), "g"),
            "1 LTR. / ARLA": (Decimal("1000"), "ml"),
            "1,5 L": (Decimal("1500"), "ml"),
            "33 CL": (Decimal("330"), "ml"),
            "2 X 125 GR.": (Decimal("250"), "g"),
            "6 STK.": (Decimal("6"), "stk"),
            "PR. BDT.": (None, None),
            "PR. KG. / SPANIEN": (Decimal("1000"), "g"),
            None: (None, None),
        }
        for text, (amount, unit) in cases.items():
            got = r.parse_size(text)
            self.assertEqual((got[0], got[1]), (amount if amount is None else amount.normalize(), unit), text)


class CatalogueTest(unittest.TestCase):
    def setUp(self):
        self.varer = {v.kaede_vare_id: v for v in r.parse_catalogue(CATALOGUE)}

    def test_products(self):
        self.assertEqual(set(self.varer), {"101", "102", "201", "202"})
        agurk = self.varer["101"]
        self.assertEqual((agurk.afdeling, agurk.kategori), ("Frugt & grønt", "Grøntsager"))
        self.assertEqual((agurk.normalpris, agurk.tilbudspris), (Decimal("6.00"), None))

    def test_offer(self):
        p = self.varer["102"]
        self.assertEqual((p.normalpris, p.tilbudspris), (Decimal("20.00"), Decimal("15.00")))
        self.assertEqual((p.tilbud_fra, p.tilbud_til), (None, "2026-12-13"))
        self.assertEqual((p.maengde, p.enhed), (Decimal("3"), "stk"))

    def test_fields(self):
        m = self.varer["201"]
        self.assertEqual((m.ean, m.billede_url, m.enhed), ("5701234567890", "m.jpg", "ml"))

    def test_only_changed_prices_are_saved(self):
        latest = {"101": (Decimal("6.00"), None, None, None),
                  "102": (Decimal("20.00"), None, None, None)}
        changed = {v.kaede_vare_id for v in r.plan_changes(list(self.varer.values()), latest)}
        self.assertEqual(changed, {"102", "201", "202"})

    def test_summary(self):
        text = r.summary(list(self.varer.values()))
        self.assertIn("| Mejeri | Mejeri og æg | 2 | 0 | 2 |", text)


if __name__ == "__main__":
    unittest.main()
