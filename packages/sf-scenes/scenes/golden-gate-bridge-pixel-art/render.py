"""Render the Constructive3D passes: python3 render.py build | frames F1,F2 | all [passes]"""
import subprocess, sys, os, shutil
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryDirectory
import gen
D, W = gen.D, gen.W
NF = gen.N
SIZE = {'id': '864x1536', 'lit': '432x768'}
def embed(p):
    subprocess.run([sys.executable, D + '/lib/embed_textures.py', os.path.basename(p)], cwd=W, check=True, stdout=subprocess.DEVNULL)
def render_range(pas, a, b):
    out = gen.OUT + '/frames/%s' % pas; os.makedirs(out, exist_ok=True)
    with TemporaryDirectory(prefix='ggr_') as temp:
        for k in range(5):
            tmp = os.path.join(temp, str(k))
            r = subprocess.run(['node', D + '/lib/render_v2.js', 'gg_%s_embedded.c3d' % pas, '--frames', '%d-%d' % (a, b), '--out', tmp, '--camera', 'Cam',
                                '--size', SIZE[pas], '--frame-count', str(NF)] + (['--shadow-map-size', '4096'] if pas == 'lit' else []), cwd=W, capture_output=True, text=True)
            if r.returncode == 0 and os.path.isdir(tmp) and len(os.listdir(tmp)) == b - a + 1: break
            print('retry', pas, a, r.stderr[-800:], flush=True)
        else:
            raise RuntimeError('Could not render %s frames %d-%d' % (pas, a, b))
        for i, f in enumerate(sorted(os.listdir(tmp))): shutil.move(tmp + '/' + f, '%s/f_%04d.png' % (out, a + i))
if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'build':
        for p in ('id', 'lit'): embed(gen.build(p))
    elif mode == 'frames':
        Fs = [int(x) for x in sys.argv[2].split(',')]; ps = sys.argv[3:] or ['id', 'lit']
        with ThreadPoolExecutor(4) as ex: list(ex.map(lambda j: render_range(*j), [(p, F, F) for p in ps for F in Fs]))
    elif mode == 'all':
        ps = sys.argv[2:] or ['id', 'lit']
        jobs = [(p, a, min(NF - 1, a + 29)) for p in ps for a in range(0, NF, 30)]
        with ThreadPoolExecutor(4) as ex: list(ex.map(lambda j: render_range(*j), jobs))
        print('done', flush=True)
