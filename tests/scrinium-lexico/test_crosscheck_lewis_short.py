import pathlib
import sys
import unittest
from collections import Counter
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
import crosscheck_lewis_short as ls
from review_ls_headers import review_ls_headers

def entry(itype="āvi, ātum, 1"):
    return {"id":"n1","head":"amo","orth":["ămo"],"itype":[itype],"pos":["v. a."],"gen":[]}

def row():
    return {"key":"amo","head":"amo","model":"amo","flags":[],"forms":{"187":["amare"],"139":["amavi"],"265":["amatum"]}}

def base(state="infinitive-only-candidate"):
    return {"state":state,"gaffiot_ids":[1],"candidate":{"infinitive":"amare"}}

def check(b=None,e=None,pp=True):
    return ls.contrast(row(),b or base(),{"amo":[e or entry()]},
                       {"amo":{("a","a_1"):dict(zip(ls.CELLS,({"amare"},{"amaui"},{"amatum"})))}} if pp else {},Counter({"amo":1}))

class LewisShort(unittest.TestCase):
    def test_numeric(self):
        self.assertEqual(ls.ls_parts(entry(),"amo"),{"perfect":"āvi","supine":"ātum"})
    def test_wrong_conjugation(self):
        self.assertIsNone(ls.ls_parts(entry("āvi, ātum, 2"),"amo"))
    def test_full_supplement(self):
        self.assertEqual(check()["state"],"ls-supplement-gaffiot-candidate")
    def test_missing_supine_is_not_absence(self):
        self.assertEqual(check(e=entry("āvi, āre, 1"))["state"],"ls-incomplete-no-absence-inference")
    def test_without_prinparlat(self):
        self.assertFalse(check(pp=False)["prinparlat_confirmed"])
    def test_gaffiot_priority(self):
        b=base("partial-gaffiot-candidate")
        b["candidate"]["perfect"]="amui"
        self.assertEqual(check(b=b)["state"],"gaffiot-preserved-ls-differs")
    def test_gaffiot_alternative_not_discrepancy(self):
        b=base("three-source-candidate")
        b["candidate"].update(perfect="amui",supine="amatum")
        b["perfect_variants"]=["amui","amaui"]
        self.assertEqual(check(b=b)["state"],"ls-confirms-complete")
    def test_alternative_does_not_replace_primary(self):
        b=base("partial-gaffiot-candidate")
        b["candidate"]["perfect"]="amui"
        b["perfect_variants"]=["amui","amaui"]
        self.assertEqual(check(b=b)["state"],"ls-confirms-gaffiot-alternative-no-primary-supplement")
    def test_no_override_unparsed_gaffiot(self):
        b=base("review")
        b.pop("candidate")
        self.assertEqual(check(b=b)["state"],"gaffiot-unresolved-no-override")
    def test_missing_gaffiot(self):
        self.assertEqual(check(b={"state":"review","gaffiot_ids":[]})["state"],"ls-no-gaffiot-candidate")
    def test_stream_header_only(self):
        p=ls.LexicalHeaders({"amo"})
        p.feed('<entryFree id="n1" key="amo"><orth>ămo</orth><itype>āvi, ātum, 1</itype><pos>v. a.</pos><sense><itype>unrelated</itype></sense></entryFree>')
        p.close()
        self.assertEqual(p.index["amo"][0]["itype"],["āvi, ātum, 1"])
    def test_manual_review_preserves_all_homographs(self):
        rows=[{"key":"amo","uid":1,"head":"ămo","revisit":True},{"key":"x","uid":2,"head":"x"}]
        entries=[entry(),dict(entry(),id="n2")]
        result=review_ls_headers(rows,{"amo":entries})
        self.assertEqual(result[0]["entries"],entries)
        self.assertTrue(result[0]["revisit"])
        self.assertEqual(result[1]["entries"],[])
    def test_no_false_noun(self):
        e=entry()
        e["gen"]=["m."]
        self.assertIsNone(ls.ls_parts(e,"amo"))

if __name__=="__main__":
    unittest.main()
