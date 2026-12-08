import pathlib
import sys
import unittest
from collections import Counter
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from certify_supplements import assess, extended_gaffiot, source_header, run, ElementaryHeaders
from crosscheck_verbs import CELLS, gaffiot_index

def fixture():
    r={"key":"amo","head":"ămō","model":"amo","uid":3,"line":3,"flags":[],
       "forms":{"121":["ămō̆"],"139":["ămāvī"],"265":["ămātŭm"],"187":["ămārĕ"]}}
    g={"id":1,"latin_raw":"amo","french":r"\des{āre,} tr."}
    pp={"amo":{("a","a1"):dict(zip(CELLS,({"amare"},{"amaui"},{"amatum"})))}}
    ls={"id":"n1","head":"amo","orth":["amo"],"itype":["āvi, ātum, 1"],"pos":["v. a."],"gen":[]}
    return r,g,pp,ls

def check(r=None,g=None,pp=None,e=None,elementary=False):
    a,b,c,d=fixture()
    src={"amo":[e or d]}
    return assess(r or a,gaffiot_index([g or b]),{1:1},{"amo":1},pp if pp is not None else c,
                  {} if elementary else src,src if elementary else {})

class Supplement(unittest.TestCase):
    def test_elementary_p4_entities(self):
        p=ElementaryHeaders({"amo"})
        p.feed('<entry key="amo" id="n1"><form><orth>am&omacr;</orth></form><gramGrp><itype> &amacr;v&imacr;, &amacr;tus, &amacr;re, </itype></gramGrp><sense><itype>fake</itype></sense></entry>')
        p.close()
        self.assertEqual(p.index["amo"][0]["orth"],["amō"])
        self.assertEqual(p.index["amo"][0]["itype"],["āvī, ātus, āre,"])
    def test_supplement(self):
        row,why=check()
        self.assertIsNone(why)
        self.assertEqual(row[7:12],["ămō̆","ămāvī","ămātŭm","supplement-ls-prinparlat","ls:n1"])
        self.assertEqual(check(elementary=True)[0][10],"supplement-elementary-prinparlat")
    def test_partial_gaffiot(self):
        r,g,pp,e=fixture()
        g["french"]=r"\des{āvī, āre}"
        self.assertIsNone(check(g=g)[1])
    def test_missing_supine_not_inferred(self):
        r,g,pp,e=fixture()
        e["itype"]=["āvi, 1"]
        self.assertIsNone(check(e=e)[0])
    def test_omission_not_absence(self):
        r,g,pp,e=fixture()
        e["itype"]=["1"]
        self.assertIsNone(check(e=e)[0])
    def test_no_pp(self):
        self.assertIsNone(check(pp={})[0])
    def test_pp_split(self):
        r,g,pp,e=fixture()
        pp["amo"]={("a","1"):dict(zip(CELLS,({"amare"},{"amaui"},set()))),
                   ("a","2"):dict(zip(CELLS,({"amare"},set(),{"amatum"})))}
        self.assertIsNone(check(pp=pp)[0])
    def test_variant_header(self):
        r,g,pp,e=fixture()
        g["french"]=r"\es{(amo),} \des{āvī, ātum, āre}"
        self.assertEqual(check(g=g)[0][10],"expanded-gaffiot-prinparlat")
        g["french"]=r"\refch{other} \des{āvī, ātum, āre}"
        self.assertIsNone(extended_gaffiot(g))
    def test_quantities(self):
        r,g,pp,e=fixture()
        e["itype"]=["āvi, ătum, 1"]
        self.assertIsNone(check(e=e)[0])
    def test_multi_header(self):
        r,g,pp,e=fixture()
        e["itype"]=["āvi","ātum, 1"]
        self.assertIsNone(check(e=e)[1])
    def test_no_wrong_conjugation(self):
        r,g,pp,e=fixture()
        e["itype"]=["āvi, ātum, 2"]
        self.assertIsNone(check(e=e)[0])
    def test_unmarked_infinitive_requires_external_class(self):
        r,g,pp,e=fixture()
        g["french"]=r"\des{are}"
        self.assertIsNone(check(g=g)[1])
        e["itype"]=["āvi, ātum"]
        self.assertIsNone(check(g=g,e=e)[0])
    def test_external_conflict(self):
        r,g,pp,e=fixture()
        g["french"]=r"\des{ŭī, āre}"
        self.assertIsNone(check(g=g)[0])
    def test_empty_holdout_quarantines(self):
        r,g,pp,e=fixture()
        rows,s=run([r],[g],pp,{"amo":[e]},{},{},[],[])
        self.assertEqual(rows,[])
        self.assertEqual(s["quarantined"],1)

if __name__=="__main__":
    unittest.main()
