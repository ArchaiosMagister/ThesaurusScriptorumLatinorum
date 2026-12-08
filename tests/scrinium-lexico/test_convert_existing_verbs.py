import pathlib
import sys
import unittest
from collections import defaultdict
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from convert_existing_verbs import convert, make_gaffiot, lemma

def fixture(model="lego", head="mĭttō", p="mīsī", s="mĭssŭm", inf="mĭttĕrĕ"):
    return {"key":"mitto","head":head,"model":model,"uid":10,"line":10,"flags":[],
            "source":["mitto",model,"mīs","mĭss",""],
            "forms":{"121":[head],"139":[p] if p else [],"265":[s] if s else [],"187":[inf]}}

def run(row, entries=(), reason="no-complete-documented-tuple", extra=()):
    gi, aliases, gids = make_gaffiot(list(entries))
    heads=defaultdict(list)
    for r in [row,*extra]:
        heads[lemma(r["head"])].append(r)
    return convert(row,reason,gi,aliases,gids,heads)

class ExistingFormat(unittest.TestCase):
    def test_mitto(self):
        r,why=run(fixture())
        self.assertIsNone(why)
        self.assertEqual(r["text"],"mĭttō, mīsī, mĭssŭm (3ª)")
        self.assertFalse(r["externallyCertified"])
    def test_mixed(self):
        r=fixture("capio","căpĭō","cēpī","căptŭm","căpĕrĕ")
        self.assertEqual(run(r)[0]["conjugation"],"mx.")
    def test_inherited_model_is_format_only(self):
        r=fixture("amo","ămō","ămāvī","ămātŭm","ămārĕ")
        r["source"][2:4]=["",""]
        result,_=run(r)
        self.assertEqual(result["source"]["perfect"],"collatinus-existing-model-form")
        self.assertEqual(result["source"]["supine"],"collatinus-existing-model-form")
    def test_deponent(self):
        r=fixture("sequor","sĕquŏr",None,None,"sĕquī")
        r["forms"]["375"]=["sĕcūtŭs"]
        r["source"][3]="sĕcūt"
        result,why=run(r)
        self.assertIsNone(why)
        self.assertEqual(result["text"],"sĕquŏr, sĕcūtŭs sum (3ª)")
        self.assertIsNone(result["parts"]["supine"])
    def test_missing_is_not_absent(self):
        r=fixture(s=None)
        self.assertEqual(run(r),(None,"no-existing-supine"))
    def test_conflict_not_overwritten(self):
        self.assertEqual(run(fixture(),reason="external-explicit-conflict"),(None,"external-explicit-conflict"))
    def test_gaffiot_unresolved_identity(self):
        self.assertEqual(run(fixture(),reason="gaffiot-identity-or-header"),(None,"gaffiot-identity-or-header"))
    def test_ambiguous_motor(self):
        r=fixture()
        self.assertEqual(run(r,extra=[dict(r,key="mitto2")]),(None,"motor-head-ambiguous"))
    def test_gaffiot_preferred_variant(self):
        r=fixture("amo","ămō","ămāvī","ămātŭm","ămārĕ")
        r["key"]="amo"
        r["forms"]["139"]=["ămāvī","ămŭī"]
        g={"id":1,"latin_raw":"amo","french":r"\des{ŭī, āre,} tr."}
        result,why=run(r,[g])
        self.assertIsNone(why)
        self.assertEqual(result["parts"]["perfect"],"ămŭī")
        self.assertTrue(result["gaffiotPreferenceApplied"])
    def test_gaffiot_future_not_supine(self):
        r=fixture("amo","ămō","ămāvī","ămātŭm","ămārĕ")
        r["key"]="amo"
        g={"id":1,"latin_raw":"amo","french":r"\des{āvī, ātūrus, āre}"}
        self.assertEqual(run(r,[g]),(None,"gaffiot-future-not-supine"))

if __name__=="__main__":
    unittest.main()
