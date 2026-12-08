import pathlib
import sys
import unittest
from collections import defaultdict
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2]/"scripts"/"scrinium-lexico"))
from finalize_verb_audit import disposition,make_gaffiot,lemma,render

def fixture(head="ĭnflŭō",model="lego",p="īnflŭāvī",s=None,inf="īnflŭĕrĕ",stems=("","")):
    return {"key":lemma(head),"head":head,"model":model,"uid":1,"line":1,"flags":[],
        "source":[head,model,*stems,""],"forms":{"121":[head],"139":[p] if p else [],
        "265":[s] if s else [],"187":[inf]}}

def run(row,entries=(),reason="no-complete-documented-tuple",ww=None,ls=None,extra=()):
    gi,aliases,gids=make_gaffiot(list(entries))
    heads=defaultdict(list)
    for r in [row,*extra]:
        heads[lemma(r["head"])].append(r)
    return disposition(row,reason,gi,aliases,gids,heads,ww or {},ls or {},{},{})

class FinalAudit(unittest.TestCase):
    def test_bad_nonfirst_default_never_invented(self):
        state,r,_=run(fixture())
        self.assertEqual(state,"partial")
        self.assertIsNone(r["parts"]["perfect"]["form"])
        self.assertNotIn("āvī",render(r))
        self.assertNotIn("–",render(r))
    def test_gaffiot_corrects_influo(self):
        row=fixture(head="īnflŭō")
        g={"id":1,"latin_raw":"influo","french":r"\des{flūxī, flūxum, ĕre,} tr."}
        ww={"influo":[(4,"3","TRANS",("influ","influ","influx","influx"),"influere")]}
        state,r,_=run(row,[g],reason="gaffiot-perfect-unresolved",ww=ww)
        self.assertEqual(state,"complete")
        self.assertEqual(r["parts"]["perfect"]["form"],"inflūxī")
        self.assertEqual(r["parts"]["supine"]["form"],"inflūxum")
    def test_first_conjugation(self):
        row=fixture("ămō","amo","ămāvī","ămātŭm","ămārĕ")
        state,r,_=run(row)
        self.assertEqual(state,"complete")
        self.assertEqual(render(r),"ămō, ămāvī, ămātŭm (1ª)")
    def test_unknown_not_dash(self):
        row=fixture("stŭdĕō","moneo","stŭdŭī",None,"stŭdērĕ",("stŭdŭ",""))
        state,r,_=run(row)
        self.assertEqual(state,"partial")
        self.assertEqual(render(r),"stŭdĕō, stŭdŭī (2ª)")
    def test_structural_sum(self):
        row=fixture("ādsŭm","sum","ādfŭī",None,"ādēssĕ",("ādfŭ",""))
        state,r,_=run(row)
        self.assertEqual(state,"complete")
        self.assertEqual(render(r),"ādsŭm, ādfŭī – (irr.)")
    def test_unresolved_conflict_is_blocked(self):
        row=fixture("mĭttō","lego","mīsī","mĭssŭm","mĭttĕrĕ",("mīs","mĭss"))
        state,rec,_=run(row,reason="external-explicit-conflict")
        self.assertEqual(state,"blocked")
        self.assertIsNone(rec)
    def test_identical_gaffiot_homographs(self):
        row=fixture("ămō","amo","ămāvī","ămātŭm","ămārĕ")
        gs=[{"id":i,"latin_raw":str(i)+" amo","french":r"\des{āvī, ātum, āre,} tr."} for i in (1,2)]
        state,r,_=run(row,gs,reason="gaffiot-identity-or-header")
        self.assertEqual(state,"complete")
        self.assertTrue(r["gaffiotConsensus"])
    def test_real_motor_homographs_not_guessed(self):
        row=fixture("mĭttō","lego","mīsī","mĭssŭm","mĭttĕrĕ",("mīs","mĭss"))
        state,_,_=run(row,extra=[dict(row,key="mitto2")])
        self.assertEqual(state,"blocked")
    def test_explicit_fourth_dash(self):
        row=fixture("stŭdĕō","moneo","stŭdŭī",None,"stŭdērĕ",("stŭdŭ",""))
        e={"id":"n1","head":"studeo","orth":["studeo"],"itype":["ŭī, —, 2"],"pos":["v. n."],"gen":[]}
        state,r,_=run(row,ls={"studeo":[e]})
        self.assertEqual(state,"complete")
        self.assertEqual(render(r),"stŭdĕō, stŭdŭī – (2ª)")
    def test_explicit_future_is_not_supine(self):
        row=fixture("cărĕō","moneo","cărŭī","cărĭtŭm","cărērĕ",("cărŭ","cărĭt"))
        g={"id":1,"latin_raw":"careo","french":r"\des{ŭī, ĭtūrus, ēre,} intr."}
        state,r,_=run(row,[g])
        self.assertEqual(state,"partial")
        self.assertIsNone(r["parts"]["supine"]["form"])

    def test_two_dictionaries_document_missing_fourth_citation(self):
        row=fixture("stŭdĕō","moneo","stŭdŭī",None,"stŭdērĕ",("stŭdŭ",""))
        g={"id":1,"latin_raw":"studeo","french":r"\des{dŭī, ēre} intr."}
        e={"id":"n1","head":"studeo","orth":["studeo"],"itype":["ŭī, 2"],"pos":["v. n."],"gen":[]}
        state,r,_=run(row,[g],ls={"studeo":[e]})
        self.assertEqual(state,"complete")
        self.assertEqual(render(r),"stŭdĕō, stŭdŭī – (2ª)")
        self.assertTrue(r["parts"]["supine"]["evidence"].startswith("citation-gap-gaffiot+"))
    def test_no_citation_dash_if_words_has_fourth(self):
        row=fixture("stŭdĕō","moneo","stŭdŭī",None,"stŭdērĕ",("stŭdŭ",""))
        g={"id":1,"latin_raw":"studeo","french":r"\des{dŭī, ēre} intr."}
        e={"id":"n1","head":"studeo","orth":["studeo"],"itype":["ŭī, 2"],"pos":["v. n."],"gen":[]}
        ww={"studeo":[(1,"2","TRANS",("stud","stud","studu","studit"),"studere")]}
        state,r,_=run(row,[g],ls={"studeo":[e]},ww=ww)
        self.assertEqual(state,"partial")
        self.assertEqual(r["parts"]["supine"]["state"],"unknown")
    def test_shared_homograph_citation(self):
        row=fixture("cōgĭtō","amo","cōgĭtāvī","cōgĭtātŭm","cōgĭtārĕ")
        gs=[{"id":1,"latin_raw":"1 cogito","french":r"\des{āvī, ātum, āre} tr."},
            {"id":2,"latin_raw":"2 cogito","french":r"\des{āre} intr."}]
        state,r,_=run(row,gs,reason="same-model-homograph",extra=[dict(row,key="cogito2")])
        self.assertEqual(state,"complete")
        self.assertEqual(r["gaffiotCandidateIds"],[1])
    def test_homograph_different_principal_parts_not_merged(self):
        row=fixture("cōgĭtō","amo","cōgĭtāvī","cōgĭtātŭm","cōgĭtārĕ")
        gs=[{"id":1,"latin_raw":"1 cogito","french":r"\des{āvī, ātum, āre} tr."},
            {"id":2,"latin_raw":"2 cogito","french":r"\des{uī, ĭtum, āre} intr."}]
        state,_,_=run(row,gs,reason="same-model-homograph",extra=[dict(row,key="cogito2")])
        self.assertEqual(state,"blocked")

if __name__=="__main__":
    unittest.main()
