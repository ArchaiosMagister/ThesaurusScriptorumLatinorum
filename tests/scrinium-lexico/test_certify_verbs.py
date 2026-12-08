import collections
import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from certify_verbs import assess, exact_suffix, run
from crosscheck_verbs import gaffiot_index

def fixture():
    row={"key":"amo","head":"ămō","model":"amo","line":3,"uid":3,"flags":[],
         "forms":{"121":["ămō̆"],"139":["ămāvī"],"265":["ămātŭm"],"187":["ămārĕ"]}}
    cross={"key":"amo","uid":3,"model":"amo","line":3,"state":"three-source-candidate",
           "gaffiot_id":1,"prinparlat_matches":[["a","a_1"]],
           "candidate":{"infinitive":"amare","perfect":"amaui","supine":"amatum"}}
    g={"id":1,"latin_raw":"amo","french":r"\des{āvī, ātum, āre,} tr."}
    ls={"key":"amo","state":"ls-confirms-complete","ls_id":"n1"}
    entry={"id":"n1","head":"amo","orth":["amo"],"itype":["āvi, ātum, 1"],"pos":["v. a."],"gen":[]}
    return row,cross,ls,g,entry

def check(row=None,cross=None,ls=None,g=None,entry=None,ids=None,count=1):
    r,c,l,d,e=fixture()
    return assess(row or r,cross or c,ls or l,gaffiot_index([g or d]),ids or {1:1},
                  {"amo":count},{ "amo":[entry or e] })

class Certify(unittest.TestCase):
    def test_four_sources(self):
        r,why=check()
        self.assertIsNone(why)
        self.assertEqual(r[7:12],["ămō̆","ămāvī","ămātŭm","all-four","n1"])
    def test_three_sources_unparsed_ls(self):
        r,why=check(ls={"state":"ls-ambiguous-or-unparsed"},entry={"id":"n","orth":["amo"],"itype":[],"pos":[],"gen":[]})
        self.assertEqual(r[10],"gaffiot-collatinus-prinparlat")
        self.assertIsNone(r[11])
    def test_ls_independent_without_prinparlat(self):
        _,c,_,_,_=fixture()
        c["state"]="two-source-gaffiot-candidate"
        c["prinparlat_matches"]=[]
        self.assertEqual(check(cross=c)[0][10],"gaffiot-collatinus-ls")
        self.assertIsNone(check(cross=c,ls={"state":"ls-ambiguous-or-unparsed"})[0])
    def test_quantity(self):
        r,c,l,g,e=fixture()
        r["forms"]["265"]=["ămătŭm"]
        self.assertEqual(check(row=r)[1],"supine-quantity-or-expansion")
        r,c,l,g,e=fixture()
        r["forms"]["187"]=["ămărĕ"]
        self.assertEqual(check(row=r)[1],"infinitive-quantity-or-expansion")
        self.assertTrue(exact_suffix("cōnscēnsŭm","scēnsum","conscendo",3))
        self.assertFalse(exact_suffix("cōnscēnsŭm","scĕnsum","conscendo",3))
        self.assertFalse(exact_suffix("pērsụāsŭm","suāsum","persuadeo",3))
    def test_identity(self):
        self.assertIsNone(check(count=2)[0])
        self.assertIsNone(check(ids={1:2})[0])
        r,c,l,g,e=fixture()
        r["flags"]=["duplicate-source"]
        self.assertIsNone(check(row=r)[0])
    def test_unmatched_variant(self):
        r,c,l,g,e=fixture()
        g["french"]=r"\des{āvī} ou \des{ŭī, ātum, āre} tr."
        c["perfect_variants"]=["amaui","amui"]
        self.assertIsNone(check(row=r,cross=c,g=g)[0])
    def test_not_absence(self):
        r,c,l,g,e=fixture()
        g["french"]=r"\des{āvī, āre} tr."
        self.assertIsNone(check(g=g)[0])
    def test_conflict(self):
        self.assertIsNone(check(ls={"state":"gaffiot-preserved-ls-differs","mismatch_fields":["supine"]})[0])
    def test_anchored(self):
        self.assertFalse(exact_suffix("xāvī","āvī","amo",2))
        self.assertTrue(exact_suffix("ămāvī","āvī","amo",2))
    def test_ambiguous_quantities(self):
        self.assertFalse(exact_suffix("ămā̆vī","āvī","amo",2))
    def test_deponent(self):
        r={"key":"hortor","head":"hōrtŏr","model":"imitor","line":2,"uid":2,"flags":["deponent-model"],
           "forms":{"121":["hōrtŏr"],"187":["hōrtārī"],"375":["hōrtātŭs"]}}
        c={"key":"hortor","uid":2,"model":"imitor","line":2,"state":"three-source-candidate","gaffiot_id":2,
           "candidate":{"infinitive":"hortari","perfect":"hortatus sum"},"prinparlat_matches":[["h","h_1"]]}
        g={"id":2,"latin_raw":"hortor","french":r"\des{ātus sum, ārī} intr."}
        result,why=assess(r,c,{"state":"special-or-identity"},gaffiot_index([g]),{2:1},{"hortor":1},{})
        self.assertIsNone(why)
        self.assertEqual(result[6:10],["periphrastic","hōrtŏr","hōrtātŭs sum",None])
    def test_holdout_and_partition(self):
        r,c,l,g,e=fixture()
        q=[{"key":"amo","unique":4,"possible":5}]
        accepted,pending,summary=run([r],[c],[l],[g],{"amo":[e]},{},q)
        self.assertEqual(len(accepted),1)
        self.assertEqual(summary["pau"]["unique_auto"],4)
        self.assertEqual(pending,[])
        m={"key":"amo","uid":3,"sourceLine":3,"model":"amo","gaffiotId":1,"conjugation":"1ª","kind":"active",
           "parts":{"present":{"form":"ămō̆"},"perfect":{"form":"ămāvī"},"supine":{"form":"ămātŭm"}}}
        a,p,s=run([r],[c],[l],[g],{"amo":[e]},{"amo":m},q)
        self.assertEqual(a,[])
        self.assertEqual(s["holdout"]["same_plain"],1)
        m["parts"]["perfect"]["form"]="amui"
        a,p,s=run([r],[c],[l],[g],{"amo":[e]},{"amo":m},q)
        self.assertEqual(s["holdout"]["differences"],["amo"])

if __name__=="__main__":
    unittest.main()
