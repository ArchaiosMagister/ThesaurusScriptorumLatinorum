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
        self.assertEqual(check(row(perfect="aavi"))["reason"],"gaffiot-abbreviation-supports-alternatives")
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

    def extended(self,r,entries,paradigms):
        h=a.lemma(r["head"])
        gi={h:entries}
        pi={h:paradigms}
        count=Counter({h:1})
        return a.advanced_assess(r,gi,pi,count,a.assess(r,gi,pi,count))
    def test_partial_not_absence(self):
        result=self.extended(row(),[g(r"\des{āvī, āre,} tr.")],p())
        self.assertEqual(result["state"],"partial-gaffiot-candidate")
        self.assertEqual(result["supine_state"],"unknown")
        self.assertNotIn("supine",result["candidate"])
    def test_infinitive_only_not_full_paradigm(self):
        result=self.extended(row(),[g(r"\des{āre,} tr.")],p())
        self.assertEqual(result["state"],"infinitive-only-candidate")
        self.assertNotIn("perfect",result["candidate"])
    def test_no_prinparlat(self):
        self.assertEqual(self.extended(row(),[g()],{})["state"],"two-source-gaffiot-candidate")
    def test_numbered_noun_not_a_verb_homograph(self):
        noun={"id":2,"latin_raw":"2 amo","french":r"\des{ōnis,} \gen{m.}"}
        self.assertEqual(self.extended(row(),[g(),noun],p())["state"],"three-source-candidate")
    def test_unidentified_homograph_remains_pending(self):
        other={"id":2,"latin_raw":"2 amo","french":"See elsewhere"}
        self.assertEqual(self.extended(row(),[g(),other],p())["state"],"review")
    def test_alternative_perfects(self):
        r=row("audio","audio","audire","audiui","auditum")
        r["forms"]["139"].append("audii")
        ent={"id":3,"latin_raw":"audio","french":r"\des{īvī} et \des{ĭī, ītum, īre} tr."}
        pp={("a","a_1"):dict(zip(a.CELLS,({"audire"},{"audiui"},{"auditum"}))),
            ("a","a_2"):dict(zip(a.CELLS,({"audire"},{"audii"},{"auditum"})))}
        result=self.extended(r,[ent],pp)
        self.assertEqual(result["state"],"three-source-candidate")
        self.assertEqual(result["perfect_variants"],["audiui","audii"])
    def test_deponent(self):
        r=row("proficiscor","sequor","proficisci","", "")
        r["flags"]=["deponent-model"]
        r["forms"]["375"]=["profectus"]
        ent={"id":4,"latin_raw":"proficiscor","french":r"\des{fectus sum, ī} intr."}
        pp={("a","a_1"):{a.PASSIVE_INF:{"proficisci"},a.CELLS[2]:{"profectum"}}}
        result=self.extended(r,[ent],pp)
        self.assertEqual(result["state"],"three-source-candidate")
        self.assertEqual(result["candidate"]["perfect"],"profectus sum")
        self.assertNotIn("supine",result["candidate"])
    def test_semideponent(self):
        r=row("audeo","moneo","audere","", "")
        r["flags"]=["periphrastic-source"]
        r["forms"]["303"]=["ausus"]
        ent={"id":4,"latin_raw":"audeo","french":r"\des{ausus sum, audēre,} tr."}
        pp={("a","a_1"):{a.CELLS[0]:{"audere"},a.CELLS[2]:{"ausum"}}}
        result=self.extended(r,[ent],pp)
        self.assertEqual(result["candidate"]["perfect"],"ausus sum")
    def test_no_accidental_suffix(self):
        self.assertEqual(a.expand("avi",{"xavi","amavi"},2,"amo"),{"amavi"})

if __name__=="__main__":
    unittest.main()
