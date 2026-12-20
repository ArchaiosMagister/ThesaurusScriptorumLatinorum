# Verify the extracted rows against the actual original blob in a local clone.
import hashlib,json,subprocess,sys,pathlib
root=pathlib.Path(__file__).parent
p=subprocess.check_output(['git','-C',sys.argv[1],'show','c8ee78ed5314a50c0baca1116acd4c464507bdf1:required-latin-units.js'])
assert hashlib.sha1(b'blob '+str(len(p)).encode()+b'\0'+p).hexdigest()=='d838e5c4a58f96bbbe4335fdb9cddb6fdb1ed66c'
s=p.decode();o=json.loads(s[s.index('{'):s.index('\n};')+2]);t='';last=''
for r in o['rows']:
 k=r['course']+'/'+r['unit']
 if k!=last:t+='\n#'+k+'\n';last=k
 t+=r['entry']+'\t'+r['meaning']+'\n'
assert t.encode()==(root/'exigible-20261211.tsv').read_bytes();assert sum(len(a) for c in o['courses'].values() for a in c.values())==len(o['rows'])==416
print('OK: 416 exact source rows and blob SHA-1')
