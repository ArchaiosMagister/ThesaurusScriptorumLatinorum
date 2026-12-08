import pathlib
import sys
import tempfile
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from certify_whitaker import words_index, assess, elementary_fourth
from crosscheck_verbs import CELLS, gaffiot_index

def fixture():
    r={"key":"amo","head":"ămō","model":"amo","uid":3,"line":3,"flags":[],
       "forms":{"121":["ămō̆"],"139":["ămāvī"],"265":["ămātŭm"],"187":["ămārĕ"]}}
    g={"id":1,"latin_raw":"amo","french":r"\des{āre,} tr."}
    pp={"amo":{("a","a1"):dict(zip(CELLS,({"amare"},{"amaui"},{"amatum"})))}}
    ww={"amo":[(1,"1","TRANS",("am","am","amav","amat"),"amare")]}
    return r,g,pp,ww

def check(r=None,g=None,pp=None,ww=None,elementary=None):
    a,b,c,d=fixture()
    return assess(r or a,gaffiot_index([g or b]),{1:1},{"amo":1},pp if pp is not None else c,{},elementary or {},ww if ww is not None else d)

class Words(unittest.TestCase):
    def test_stored_fourth(self):
        r,why=check()
        self.assertIsNone(why)
        self.assertEqual(r[7:12],["ămō̆","ămāvī","ămātŭm","words-explicit-fourth-prinparlat","words:1"])
    def test_missing_stem(self):
        r,g,pp,ww=fixture()
        ww["amo"][0]=(1,"1","TRANS",("am","am","amav","zzz"),"amare")
        self.assertIsNone(check(ww=ww)[0])
    def test_multiple_paradigms(self):
        r,g,pp,ww=fixture()
        ww["amo"].append((2,"1","TRANS",("am","am","amu","amit"),"amare"))
        self.assertIsNone(check(ww=ww)[0])
    def test_no_pp(self):
        self.assertIsNone(check(pp={})[0])
    def test_no_negative_inference(self):
        r,g,pp,ww=fixture()
        g["french"]=r"\des{āre} sans supin"
        self.assertIsNone(check(g=g)[0])
    def test_elementary_dash(self):
        e={"id":"n1","head":"amo","orth":["amo"],"itype":["āvī, —, āre"],"pos":[],"gen":[]}
        self.assertTrue(elementary_fourth(e,"amo",False)["negative"])
        self.assertIsNone(check(elementary={"amo":[e]})[0])
    def test_fixed_width(self):
        def row(stems,c,v,kind):
            return "".join(f"{s:<19}" for s in stems)+f"V      {c} {v} {kind:<12} X X X A O text\n"
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"dict"
            p.write_text(row(("am","am","amav","amat"),1,1,"TRANS")+row(("capi","cap","cep","capt"),3,1,"TRANS")+row(("hort","hort","zzz","hortat"),1,1,"DEP"),encoding="ascii")
            i=words_index(p)
            self.assertEqual(i["amo"][0][1],"1")
            self.assertEqual(i["capio"][0][1],"mx")
            self.assertEqual(i["hortor"][0][4],"hortari")

if __name__=="__main__":
    unittest.main()
