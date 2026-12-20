# Read the exact existing catalogue in a local LexiconClassicum git clone.
# No network, commit or modification to the source repo.
import hashlib,json,subprocess,sys,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
commit='385a987514c645d4c2d081bc871f78d86915dfce';path='experimental/phraseology/greek-phrases.json';pin='da9c3cd71f7208332452c9236f93786afc536edf'
data=subprocess.check_output(['git','-C',sys.argv[1],'show',commit+':'+path]);assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==pin
obj=json.loads(data);assert len(obj['entries'])==173 and len(obj['sources'])==6
out=root/'engine/private/greek-phrases.json';out.write_bytes(data);print('OK: 173 entries; exact blob',pin,out)
