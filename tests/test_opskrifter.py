import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import opskrifter as o  # noqa: E402


def page(recipe):
    return f'<html><head><script type="application/ld+json">{json.dumps(recipe)}</script></head></html>'


RECIPE = {"@context": "https://schema.org", "@graph": [
    {"@type": "WebPage", "name": "x"},
    {"@type": "Recipe", "name": "Kylling i karry", "recipeYield": ["4", "4 personer"],
     "totalTime": "PT1H15M", "recipeCategory": "Aftensmad", "keywords": "kylling, hverdag",
     "image": {"url": "https://example.dk/k.jpg"},
     "recipeIngredient": ["1½ agurk", "2-3 fed hvidløg", "1,5 dl piskefløde, kold", "salt og peber",
                          "evt. 1 spsk sukker", "500 g kyllingebryst", "1/2 tsk karry"]}]}


class IngredientTest(unittest.TestCase):
    def check(self, line, maengde, enhed, navn):
        r = o.parse_ingredient(line)
        self.assertEqual((r["maengde"], r["enhed"], r["navn"]), (maengde, enhed, navn), line)

    def test_lines(self):
        self.check("1½ agurk", 1.5, "stk", "agurk")
        self.check("1,5 dl piskefløde, kold", 1.5, "dl", "piskefløde")
        self.check("2-3 fed hvidløg", 3.0, "fed", "hvidløg")
        self.check("1/2 tsk karry", 0.5, "tsk", "karry")
        self.check("½ bdt. persille", 0.5, "bundt", "persille")
        self.check("salt og peber", None, None, "salt og peber")
        self.check("3 stængler frisk timian", 3.0, "staengel", "frisk timian")
        self.check("2 håndfulde persille, finthakket", 2.0, "haandfuld", "persille")

    def test_optional_and_slug(self):
        r = o.parse_ingredient("evt. 1 spsk sukker")
        self.assertTrue(r["valgfri"])
        self.assertEqual((r["maengde"], r["enhed"], r["navn"]), (1.0, "spsk", "sukker"))
        self.assertEqual(o.slug("Hakket oksekød"), "hakket-oksekoed")


class RecipeTest(unittest.TestCase):
    def test_json_ld(self):
        r = o.parse_recipe(page(RECIPE), "https://www.valdemarsro.dk/kylling/")
        self.assertEqual(r["titel"], "Kylling i karry")
        self.assertEqual(r["portioner"], 4)
        self.assertEqual(r["tid_min"], 75)
        self.assertEqual(r["tags"], ["kylling", "hverdag"])
        self.assertEqual(r["billede_url"], "https://example.dk/k.jpg")
        self.assertEqual(len(r["ingredienser"]), 7)
        self.assertNotIn("fremgangsmaade", r)

    def test_no_recipe(self):
        self.assertIsNone(o.parse_recipe("<html></html>", "u"))


class FetcherTest(unittest.TestCase):
    def make(self, robots):
        site = "https://s.dk"
        pages = {
            f"{site}/robots.txt": robots,
            f"{site}/sitemap_index.xml": "<sitemapindex><sitemap><loc>https://s.dk/opskrift-sitemap.xml</loc></sitemap>"
                                         "<sitemap><loc>https://s.dk/page-sitemap.xml</loc></sitemap>"
                                         "<sitemap><loc>https://s.dk/post_tag-sitemap.xml</loc></sitemap></sitemapindex>",
            f"{site}/opskrift-sitemap.xml": "<urlset><url><loc>https://s.dk/a/</loc></url><url><loc>https://s.dk/privat/b/</loc></url></urlset>",
            f"{site}/a/": page(RECIPE),
        }
        self.opened, self.slept = [], []
        clock = iter(range(0, 1000))

        def opener(url):
            self.opened.append(url)
            return pages[url]
        return o.Fetcher(site, opener=opener, sleep=self.slept.append, clock=lambda: next(clock))

    def test_obeys_robots_and_delay(self):
        f = self.make("User-agent: *\nDisallow: /privat/\nCrawl-delay: 10\n")
        self.assertEqual(f.delay, 10)
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "o.jsonl"
            self.assertEqual(o.fetch_all(f, out, log=lambda *_: None), 1)
            self.assertNotIn("https://s.dk/privat/b/", self.opened)
            self.assertNotIn("https://s.dk/page-sitemap.xml", self.opened)
            self.assertNotIn("https://s.dk/post_tag-sitemap.xml", self.opened)
            self.assertTrue(self.slept and all(s > 0 for s in self.slept))
            # A second run skips what is already saved.
            self.assertEqual(o.fetch_all(f, out, log=lambda *_: None), 0)
            self.assertEqual(o.summary(out)["opskrifter"], 1)

    def test_minimum_delay(self):
        self.assertEqual(self.make("User-agent: *\nAllow: /\n").delay, o.DELAY_MIN)


if __name__ == "__main__":
    unittest.main()


class MicrodataTest(unittest.TestCase):
    def test_valdemarsro_page(self):
        page = (Path(__file__).parent / "valdemarsro_aeblekage.html").read_text(encoding="utf-8")
        r = o.parse_recipe(page, "https://www.valdemarsro.dk/gammeldags-aeblekage/")
        self.assertEqual(r["titel"], "Gammeldags Æblekage")
        self.assertEqual((r["portioner"], r["tid_min"]), (4, 60))
        self.assertEqual(r["kategorier"], ["Dessert"])
        self.assertIn("Efterår", r["tags"])
        self.assertEqual(len(r["ingredienser"]), 11)
        first = r["ingredienser"][0]
        self.assertEqual((first["maengde"], first["enhed"], first["navn"], first["gruppe"]),
                         (800, "g", "æble", "Æblegrød"))
        self.assertEqual(r["ingredienser"][-1]["gruppe"], "Flødeskum")


import ingredienser as ing  # noqa: E402


class IngrediensTest(unittest.TestCase):
    def test_resolve(self):
        self.assertEqual(ing.resolve("frisk timian"), "timian")
        self.assertEqual(ing.resolve("gulerødder"), "gulerod")
        self.assertEqual(ing.resolve("øko citron"), "citron")
        self.assertEqual(ing.resolve("salt og friskkværnet peber"), "salt-og-peber")
        self.assertEqual(ing.resolve("vand til det dækker"), "vand")
        self.assertEqual(ing.resolve("kyllingefilet"), "kylling")

    def test_aisles(self):
        self.assertEqual(ing.aisle("kokosmælk"), "kolonial")
        self.assertEqual(ing.aisle("tørret timian"), "krydderier")
        self.assertEqual(ing.aisle("timian"), "frugt-groent")
        self.assertEqual(ing.aisle("hakket svinekød"), "koed-fisk")
        self.assertEqual(ing.aisle("frosne hindbær"), "frost")
        self.assertEqual(ing.aisle("hvid portvin"), "drikkevarer")

    def test_build_and_sql(self):
        r = o.parse_recipe(page(RECIPE), "https://www.valdemarsro.dk/k/")
        items, recipes = ing.build([r])
        self.assertEqual(items["hvidloeg"]["navn"], "Hvidløg")          # seed kept
        self.assertEqual(recipes[0]["ingredienser"][5]["ingrediens_id"], "kylling")
        r2 = o.parse_recipe(page(dict(RECIPE["@graph"][1], recipeIngredient=["200 g frosne hindbær"])), "u2")
        items, _ = ing.build([r2])
        self.assertEqual((items["frosne-hindbaer"]["kategori_id"], items["frosne-hindbaer"]["basisenhed"]), ("frost", "g"))
        sql = ing.recipe_sql(recipes[0])
        self.assertIn("on conflict (kilde_url)", sql)
        self.assertIn("'Kylling i karry'", sql)
        self.assertIn("insert into public.ingrediens", ing.ingrediens_sql(items))


class SaveRestTest(unittest.TestCase):
    def test_calls(self):
        calls = []

        class FakeDb:
            def call(self, method, path, body=None, prefer=None):
                calls.append((method, path.split("?")[0], prefer))
                if path.startswith("opskrift?"):
                    return [{"id": f"id{n}", "kilde_url": b["kilde_url"]} for n, b in enumerate(body)]

        r = o.parse_recipe(page(RECIPE), "https://www.valdemarsro.dk/k/")
        items, recipes = ing.build([r])
        result = ing.save_rest(FakeDb(), recipes, items, log=lambda *_: None)
        self.assertEqual(result["opskrifter"], 1)
        self.assertEqual([c[:2] for c in calls], [("POST", "ingrediens"), ("POST", "opskrift"),
                                                  ("DELETE", "opskrift_ingrediens"), ("POST", "opskrift_ingrediens")])
        self.assertEqual(calls[0][2], "resolution=ignore-duplicates")
