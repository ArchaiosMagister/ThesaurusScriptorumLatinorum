import pathlib
import sys
import unittest
from collections import defaultdict
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from close_remaining_verbs import *
from crosscheck_verbs import CELLS

def fixture():
    r={"key":"amo","head":"ămō","model":"amo","uid":3,"line":3,"flags":[],
       "source":["amo","amo","ămāv","ămāt",""],
       "forms":{"121":["ămō̆"],"139":["ămāvī"],"265":["ămātŭm"],"187":["ămārĕ"]}}
    g={"id":1,"latin_raw":"amo","french":r"\des{āvī, ātum, āre,} tr."}
    pp={"amo":{("a","a1"):dict(zip(CELLS,({"amare"},{"amaui"},{"amatum"})))}}
    ls={"id":"n1","head":"amo","orth":["amo"],"itype":["āvi, ātum, 1"],"pos":["v. a."],"gen":[]}
    return r,g,pp,ls

def check(r=None,gs=None,pp=None,ls=None,elementary=None,ww=None,other=None):
    a,b,c,d=fixture()
    r=r or a
    direct,alias,ids=make_gaffiot([b] if gs is None else gs)
    heads=defaultdict(list)
    for x in [r]+(other or []):
        heads[lemma(x["head"])].append(x)
    return assess(r,direct,alias,ids,heads,c if pp is None else pp,{} if ls is None else ls,
                  elementary or {},ww or {})

class Closure(unittest.TestCase):
    def test_explicit_header_without_pp(self):
        r,why=check(pp={})
        self.assertIsNone(why)
        self.assertEqual(r[7:12],["ămō̆","ămāvī","ămātŭm","closure-gaffiot-direct",None])
    def test_parenthesized_variant(self):
        r,g,pp,ls=fixture()
        g["french"]=r"(\es{amō}), \des{āvī, ātum, āre,} tr."
        self.assertEqual(check(gs=[g])[0][10],"closure-gaffiot-variant")
    def test_variant_alias(self):
        r={"key":"adpeto","model":"lego","head":"ādpĕtō","uid":4,"line":4,"source":["adpeto","lego","ādpētīv","ādpētīt",""],"flags":[],
           "forms":{"121":["ādpĕtō̆"],"187":["ādpĕtĕrĕ"],"139":["ādpētīvī"],"265":["ādpētītŭm"]}}
        g={"id":2,"latin_raw":"appeto","french":r"(\es{adp-}), \des{īvī, ītum, ĕre,} tr."}
        self.assertEqual(check(r=r,gs=[g])[0][4],2)
    def test_redirect(self):
        r={"key":"deicio","model":"capio","head":"dēĭcĭō","uid":4,"line":4,"source":["deicio","capio","dējēc","dējēct",""],"flags":[],
           "forms":{"121":["dēĭcĭō̆"],"187":["dēĭcĕrĕ"],"139":["dējēcī"],"265":["dējēctŭm"]}}
        a={"id":2,"latin_raw":"deicio","french":r"v. \latv{dejicio.}"}
        b={"id":3,"latin_raw":"dejicio","french":r"\des{jēcī, jectum, ĕre} tr."}
        self.assertEqual(check(r=r,gs=[a,b])[0][4],3)
    def test_wrong_semantic_redirect(self):
        g={"id":1,"latin_raw":"amo","french":r"v. \latv{hortor}."}
        self.assertIsNone(check(gs=[g])[0])
    def test_quantity_overlay(self):
        r,g,pp,ls=fixture()
        r["forms"]["265"]=["ămătŭm"]
        result,why=check(r=r)
        self.assertIsNone(why)
        self.assertEqual(result[9:11],["ămātŭm","closure-gaffiot-quantity"])
    def test_no_default(self):
        r,g,pp,ls=fixture()
        r["source"][2:4]=["",""]
        g["french"]=r"\des{āre,}"
        self.assertIsNone(check(r=r,gs=[g])[0])
    def test_explicit_stems(self):
        r,g,pp,ls=fixture()
        g["french"]=r"\des{āre,}"
        result,why=check(gs=[g])
        self.assertEqual(result[10],"closure-explicit-motor-stems")
    def test_explicit_ls_supplement(self):
        r,g,pp,ls=fixture()
        g["french"]=r"\des{āvī, āre}"
        self.assertEqual(check(gs=[g],ls={"amo":[ls]})[0][10],"closure-ls-complete")
    def test_no_gaffiot_with_explicit_ls(self):
        r,g,pp,ls=fixture()
        result,why=check(gs=[],ls={"amo":[ls]})
        self.assertIsNone(why)
        self.assertIsNone(result[4])
        self.assertEqual(result[10],"closure-ls-complete")
    def test_external_dash_block(self):
        r,g,pp,ls=fixture()
        g["french"]=r"\des{āre}"
        e={"id":"e","head":"amo","orth":["amo"],"itype":["āvī, —, āre"],"pos":[],"gen":[]}
        self.assertEqual(check(gs=[g],elementary={"amo":[e]})[1],"external-explicit-restriction")
    def test_distinct_homograph_block(self):
        r,g,pp,ls=fixture()
        g2={"id":2,"latin_raw":"2 amo","french":r"\des{āre,}"}
        self.assertIsNone(check(gs=[g,g2])[0])
    def test_explicit_nonverb(self):
        g2={"id":2,"latin_raw":"2 amo","french":"adv., example"}
        _,g,_,_=fixture()
        self.assertIsNotNone(check(gs=[g,g2])[0])
    def test_future_not_supine(self):
        _,g,_,_=fixture()
        g["french"]=r"\des{āvī, ātūrus, āre}"
        self.assertIsNone(parse_header(g)["supine"])
    def test_conjugation_mismatch(self):
        _,g,_,_=fixture()
        g["french"]=r"\des{āvī, ātum, ēre}"
        self.assertIsNone(check(gs=[g])[0])
    def test_sum_family(self):
        r={"key":"adsum","model":"sum","head":"ādsŭm","uid":5,"line":5,"source":["adsum","sum","ādfŭ","ăd",""],"flags":["irregular-model"],
           "forms":{"121":["ādsŭm"],"187":["ādēssĕ"],"139":["ādfŭī"],"265":[]}}
        g={"id":5,"latin_raw":"adsum","french":r"(\es{ass-}), \des{adfŭī, ădesse,} intr."}
        # Explicit Gaffiot quantity on the infinitive must still agree.
        r["forms"]["187"]=["ădesse"]
        result,why=check(r=r,gs=[g])
        self.assertIsNone(why)
        self.assertEqual(result[9:11],[None,"closure-gaffiot-sum-absence"])
    def test_partition(self):
        r,g,pp,ls=fixture()
        a,p,s=run([r],[g],pp,{}, {}, {}, {}, [], [])
        self.assertEqual((len(a),len(p),s["processed_pending"]),(1,0,1))

if __name__=="__main__":
    unittest.main()
