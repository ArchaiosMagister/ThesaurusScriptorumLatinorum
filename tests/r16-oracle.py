"""Independent R16 audit: original sealed matrix and evidence, unpruned slots.
Does not import application code or read its solver's LP. SciPy MILP is a
second formulation of the block/quarter coverage maximisation problem.
"""
import json, sys
from pathlib import Path
from collections import defaultdict
import numpy as np
from scipy.optimize import milp, Bounds, LinearConstraint
from scipy.sparse import coo_matrix
bundle=json.loads(Path(sys.argv[1]).read_text())
ev=Path(sys.argv[2]); x=bundle['exchange']; cat=bundle['catalogue']['concepts']
texts={t['id']:t for t in x['bank']['payload']['corpus']['texts']}; ann={a['id']:a for a in x['annotations']}
slots={r['id']:{tuple(s['slot']) for s in r['slots'] if s['status']=='admitido_en_modelo'} for r in bundle['matrix']['rows']}
blocks={(t,b):set(ids) for t in range(1,4) for b,ids in enumerate(bundle['matrix']['program']['T'+str(t)],1)}
confirmed={i:{k for k,v in a['featureStates'].items() if v['state']=='presencia_confirmada'} for i,a in ann.items()}
objectives={c['id']:tuple(c['introducedAt']) for c in cat if c['diagnosticRequired']}
pairs=[tuple(p['ids']) for p in bundle['duplicates']['pairs'] if p['blockSameWorkbook']]
assert (len(texts),len(blocks),len(objectives),len(pairs))==(401,19,57,114)

def solve(pau,verse,rescue):
    edges=[]; by_id=defaultdict(list); by_block=defaultdict(list); by_goal=defaultdict(list); counts=defaultdict(set)
    for i,t in texts.items():
        if (not pau and ann[i]['PAU']) or (t['literaryForm']!='prose' and not (verse and t['literaryForm']=='poetry')):continue
        for b in sorted(slots[i]):
            introduction=bool(blocks[b]&confirmed[i]); credits=[g for g,p in objectives.items() if p[0]==b[0] and p[1]<=b[1] and g in confirmed[i]]
            if not (credits or introduction):continue
            j=len(edges); edges.append((i,b)); by_id[i].append(j)
            if introduction: by_block[b].append(j); counts[b].add(i)
            for g in credits:by_goal[g].append(j)
    n=len(edges); group=[*blocks,*objectives]; cost=[1+(500 if rescue and ann[i]['PAU'] else 0) for i,b in edges]+[-10_000_000]*len(blocks)+[-100_000]*len(objectives)
    rows=[];cols=[];values=[];ub=[]
    def add(d,cap):
        k=len(ub);ub.append(cap)
        for j,v in d.items():rows.append(k);cols.append(j);values.append(v)
    for ids in by_id.values():add(dict.fromkeys(ids,1),1)
    for a,b in pairs:
        ix=by_id[a]+by_id[b]
        if ix:add(dict.fromkeys(ix,1),1)
    for k,key in enumerate(group):
        ix=by_block[key] if key in blocks else by_goal[key];add({**dict.fromkeys(ix,-1),n+k:1},0)
    matrix=coo_matrix((values,(rows,cols)),shape=(len(ub),len(cost))).tocsc()
    result=milp(cost,integrality=np.ones(len(cost)),bounds=Bounds(0,1),constraints=LinearConstraint(matrix,-np.inf,np.array(ub)),options={'time_limit':25,'mip_rel_gap':0})
    assert result.success, result.message
    block_count=round(sum(result.x[n:n+19])); goal_count=round(sum(result.x[n+19:])); chosen=[edge for j,edge in enumerate(edges) if result.x[j]>.5]
    return {'blocks':block_count,'goals':goal_count,'cards':len(chosen),'pau':sum(ann[i]['PAU'] for i,b in chosen),'candidatesPerBlock':{'.'.join(map(str,b)):len(counts[b]) for b in blocks}}

def validate(name,pau,verse,rescue):
    output=solve(pau,verse,rescue)
    filename=ev/(name+'.json')
    if filename.exists():
        actual=json.loads(filename.read_text()); chosen=actual['selected']; ids=set(); credited=set(); introduced=set()
        for row in chosen:
            i=row['id']; b=tuple(row['position']); assert b in slots[i] and i not in ids
            assert (pau or not ann[i]['PAU']) and (texts[i]['literaryForm']=='prose' or verse and texts[i]['literaryForm']=='poetry')
            assert ann[i]['profile']['imperativeD26']=='ausencia_confirmada'
            assert row['latin']==texts[i]['latin']; ids.add(i)
            if blocks[b]&confirmed[i]:introduced.add(b)
            credited|={g for g,p in objectives.items() if p[0]==b[0] and p[1]<=b[1] and g in confirmed[i]}
        assert not any(a in ids and b in ids for a,b in pairs)
        assert [len(introduced),len(credited),len(chosen),sum(ann[i]['PAU'] for i in ids)] == [output['blocks'],output['goals'],output['cards'],output['pau']] if rescue else [len(introduced),len(credited),len(chosen)] == [output['blocks'],output['goals'],output['cards']]
        output['validatedEngineRows']=len(chosen)
    return output
results={}
for name,pau,verse,rescue in [('personal',False,False,False),('rescate',True,False,True),('pau',True,False,False),('personal-verso',False,True,False),('rescate-verso',True,True,True),('pau-verso',True,True,False)]:
    results[name]=validate(name,pau,verse,rescue)
    print(name,results[name],flush=True)
(ev/'oracle.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
