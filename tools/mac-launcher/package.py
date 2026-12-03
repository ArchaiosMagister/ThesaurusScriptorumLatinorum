#!/usr/bin/env python3
"""Package the unchanged private web build as two macOS universal .app bundles.
Requires Go 1.23+, Python 3; build both Mach-O slices on any supported host.
Applies an ad-hoc seal on macOS, with no Developer ID, notarization or publication. Run from repository root.
"""
from pathlib import Path
import argparse, hashlib, json, os, plistlib, shutil, struct, subprocess, sys, tempfile, zipfile

HERE=Path(__file__).resolve().parent
REPO=HERE.parent.parent

def universal(slices):
    # FAT_MAGIC, one fat_arch per little-endian Mach-O 64-bit slice.
    header=bytearray(struct.pack('>II',0xcafebabe,len(slices)))
    offset=8+20*len(slices); parts=[]
    for data,align in slices:
        magic,cpu,subtype=struct.unpack_from('<III',data)
        assert magic==0xfeedfacf
        offset=(offset+(1<<align)-1)&~((1<<align)-1)
        header.extend(struct.pack('>IIIII',cpu,subtype,offset,len(data),align))
        parts.append((offset,data)); offset+=len(data)
    out=header
    for offset,data in parts:
        out.extend(bytes(offset-len(out)));out.extend(data)
        assert out[offset:offset+len(data)]==data
    return bytes(out)

def minimum_macos(data):
    ncmds=struct.unpack_from('<I',data,16)[0]
    pos=32
    for _ in range(ncmds):
        command,size=struct.unpack_from('<II',data,pos)
        if command in (0x24,0x32):
            value=struct.unpack_from('<I',data,pos+(12 if command==0x32 else 8))[0]
            return (value>>16,(value>>8)&255,value&255)
        pos+=size
    raise ValueError('El ejecutable no declara su versión mínima de macOS.')

def make_app(root,name,exe,identifier,universal_bin,minimum,dist=None):
    contents=root/(name+'.app')/'Contents'; macos=contents/'MacOS'; resources=contents/'Resources'
    macos.mkdir(parents=True); resources.mkdir()
    target=macos/exe;target.write_bytes(universal_bin);target.chmod(0o755)
    icon=(REPO/'dist-candidate/modulos/cuaderno-integrado/examinator-cuadernos/icons/icon-512.png').read_bytes()
    # ICNS PNG block for a 512px icon (ic09).
    chunk=b'ic09'+struct.pack('>I',8+len(icon))+icon
    (resources/'Thesaurus.icns').write_bytes(b'icns'+struct.pack('>I',8+len(chunk))+chunk)
    if dist:
        local_build = resources/'dist-candidate'
        shutil.copytree(dist, local_build)
        subprocess.run([sys.executable, str(HERE/'embed-bank.py'), str(local_build)], check=True)
    info={'CFBundleDevelopmentRegion':'es','CFBundleDisplayName':name,'CFBundleName':name,
          'CFBundleExecutable':exe,'CFBundleIdentifier':identifier,'CFBundleInfoDictionaryVersion':'6.0',
          'CFBundlePackageType':'APPL','CFBundleShortVersionString':'1.0.0','CFBundleVersion':'18',
          'CFBundleIconFile':'Thesaurus.icns','LSMinimumSystemVersion':minimum,'LSBackgroundOnly':True,
          'NSHighResolutionCapable':True}
    (contents/'Info.plist').write_bytes(plistlib.dumps(info));(contents/'PkgInfo').write_bytes(b'APPL????')
    if sys.platform == 'darwin':
        subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(contents.parent)], check=True)
        subprocess.run(['/usr/bin/codesign', '--verify', '--strict', str(contents.parent)], check=True)

README='''THESAURUS SCRIPTORUM LATINORUM — V1 R18 · CANDIDATA PRIVADA

MAC INTEL Y APPLE SILICON (macOS {minimum} o posterior)

1. Descomprime el ZIP con Finder. Mantén las dos aplicaciones en una carpeta; no abras archivos internos.
2. Abre «Thesaurus R18.app» con doble clic. Inicia el servidor privado y abre Safari en http://127.0.0.1:8125/ThesaurusLocal/ . No necesita Node.js, Terminal, conexión a internet ni instalar dependencias para los módulos locales.
3. Usa Safari normal (no navegación privada). Los datos quedan en el almacenamiento de Safari para ese origen, no dentro de las aplicaciones. No borres datos del sitio. Exporta una copia completa antes de sustituir revisiones. Si ya usaste R14 u otra revisión en el puerto 8125, cierra sus pestañas y detén su servidor anterior; R18 conserva el mismo origen y ruta local de R14 para mantener los datos. El banco se incorpora automáticamente. No requiere preparar el modo sin conexión. Comprueba que el título de la pestaña termina en «R18». Si no carga la nueva revisión, anota el error; no borres datos del sitio.
4. Cuando acabes, guarda tus cambios, cierra las pestañas de la candidata y abre «Cerrar Thesaurus R18.app». Confirma el cierre. El servidor sigue funcionando si solo cierras Safari; la aplicación de cierre detiene el servidor, no borra datos ni cierra Safari. La próxima vez vuelve a abrir Thesaurus R18.app.

SEGURIDAD
- Es una compilación privada, no está firmada con Developer ID ni notarizada por Apple. El primer inicio puede ser bloqueado por Gatekeeper. Si reconoces y confías en el archivo recibido, consulta Ajustes del Sistema > Privacidad y seguridad > Abrir igualmente, si macOS ofrece esa opción. No desactives Gatekeeper. Si macOS sigue bloqueando el archivo, comunica el mensaje exacto: no se considera certificada su ejecución en Mac.
- El servidor solo escucha en 127.0.0.1, no publica ni expone la aplicación a la red local. No introduzcas ni sincronices datos de Dropbox de producción en esta candidata. Los servicios externos necesitan red y autorización, y no están certificados aquí.
- El servidor identifica su propia revisión y no cierra procesos ajenos. Si el puerto 8125 está ocupado por una candidata anterior, detén esa versión primero; no cambia el puerto automáticamente porque se perdería acceso al almacenamiento del origen anterior.
- Esta variante es la misma compilación web candidata, no una maqueta ni un producto publicado. No es una app nativa de iPad/iPhone: para esos dispositivos queda pendiente la aceptación mediante una previsualización compatible.
- productionCertified=false. PR #57 no modificada ni publicada. D26 pendiente.
'''

def package(output):
    dist=REPO/'dist-candidate'
    assert (dist/'index.html').is_file() and (dist/'sw.js').is_file()
    with tempfile.TemporaryDirectory(prefix='thesaurus-mac-') as folder:
        tmp=Path(folder); slices=[]
        for arch,align in [('amd64',12),('arm64',14)]:
            target=tmp/arch
            subprocess.run(['go','build','-trimpath','-ldflags=-s -w','-o',str(target),'.'],cwd=HERE,
              env={**os.environ,'GOOS':'darwin','GOARCH':arch,'CGO_ENABLED':'0'},check=True)
            slices.append((target.read_bytes(),align))
        blob=universal(slices)
        minimum='.'.join(map(str,max(minimum_macos(data) for data,_ in slices)))
        package=tmp/'Thesaurus V1 R18';package.mkdir()
        make_app(package,'Thesaurus R18','Thesaurus','org.archaiosmagister.thesaurus.candidate',blob,minimum,dist)
        make_app(package,'Cerrar Thesaurus R18','CerrarThesaurus','org.archaiosmagister.thesaurus.candidate.close',blob,minimum)
        (package/'LEEME.txt').write_text(README.format(minimum=minimum),encoding='utf-8')
        manifest={p.relative_to(package).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(package.rglob('*')) if p.is_file()}
        (package/'SHA256.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding='utf-8')
        with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            for p in sorted(package.rglob('*')):
                if p.is_file():z.write(p,(Path(package.name)/p.relative_to(package)).as_posix())
        with zipfile.ZipFile(output) as z:
            assert z.testzip() is None
            for name,sha in manifest.items():
                info=z.getinfo(package.name+'/'+name);assert hashlib.sha256(z.read(info)).hexdigest()==sha
                if '/MacOS/' in name: assert (info.external_attr>>16)&0o111
            print(f'{len(manifest)} archivos verificados; ejecutables universales con permisos de ejecución.')

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('output',type=Path);args=parser.parse_args();package(args.output.resolve())
