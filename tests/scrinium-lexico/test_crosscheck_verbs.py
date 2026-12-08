import importlib.util
import pathlib
import unittest
import tempfile
from collections import Counter

path=pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"/"crosscheck_verbs.py"
spec=importlib.util.spec_from_file_location("crosscheck",path)
a=importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)

def row(key="amo",model="amo",inf="amare",perfect="amavi",supine="amatum"):
    return {"key":key,"head":key,"model":model,"uid":1,"line":1,"flags":[],
            "forms":{"187":[inf],"139":[perfect],"265":[supine]}}

def g(header=r"\des{āvī, ātum, āre,} tr."):
    return {"id":1,"latin_raw":"amo","french":header}

def p(inf="amare",perfect="amaui",supine="amatum"):
    return {("a","a_1"):dict(zip(a.CELLS,({inf},{perfect},{supine})))}

def check(r=None,entry=None,paradigms=None,count=1):
    r=r or row()
    return a.assess(r,{"amo":[entry or g()]},{"amo":paradigms or p()},Counter({"amo":count}))

class Audit(unittest.TestCase):
    def test_three_sources(self):
        self.assertEqual(check()["state"],"three-source-candidate")
    def test_gaffiot_priority(self):
        result=check(row(perfect="amui"))
        self.assertEqual(result["state"],"gaffiot-preferred-candidate")
        self.assertEqual(result["candidate"]["perfect"],"amaui")
        self.assertEqual(result["collatinus_disagreement_fields"],["perfect"])
    def test_abbreviation_ambiguity(self):
        self.assertEqual(check(row(perfect="amivavi"))["reason"],"gaffiot-abbreviation-supports-alternatives")
    def test_no_supine(self):
        self.assertEqual(check(entry=g(r"\des{āvī, āre,} tr."))["state"],"review")
    def test_alternatives(self):
        self.assertIsNone(a.simple_header(g(r"\des{āvī, ātum, āre} ou \des{āvī, ātum, āre} tr.")))
    def test_quantity(self):
        self.assertEqual(check(entry=g(r"\des{āvī, ātum, ēre} tr."))["reason"],"conjugation-not-confirmed")
    def test_homograph(self):
        self.assertEqual(check(count=2)["reason"],"homograph")
    def test_do_not_merge_flexemes(self):
        pp={("a","a_1"):dict(zip(a.CELLS,({"amare"},{"amaui"},set()))),
            ("a","a_2"):dict(zip(a.CELLS,({"amare"},set(),{"amatum"})))}
        self.assertEqual(check(paradigms=pp)["state"],"review")
    def test_special(self):
        r=row()
        r["flags"]=["impersonal"]
        self.assertEqual(check(r)["reason"],"special-or-identity")
    def test_shared_flexeme_form(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d)
            (root/"lexemes.csv").write_text("lexeme_id,label,POS\na,amo,verb\n")
            (root/"flexemes.csv").write_text("flexeme_id,inflection_class\na_1,1\na_2,2\n")
            (root/"forms.csv").write_text("form_id,lexeme,cell,orth_form,analysed_orth_form,flexeme\n0,a,prs.act.inf,amare,,a_1;a_2\n")
            result=a.read_index(root)["amo"]
            self.assertEqual(len(result),2)
            self.assertEqual(result[("a","a_1")]["prs.act.inf"],{"amare"})
            self.assertEqual(result[("a","a_2")]["prs.act.inf"],{"amare"})
    def test_unknown_not_absent(self):
        self.assertEqual(check(paradigms=p(supine=""))["state"],"review")

if __name__=="__main__":
    unittest.main()
