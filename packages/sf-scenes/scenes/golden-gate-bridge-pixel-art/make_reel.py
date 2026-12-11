"""Compose the journey north and encode: 12 s @ 24 fps, 1080x1920.
South tower in Day -> fog rolls in as the cables dip to mid-span -> Golden Hour rising to the north tower -> Night on the north side span.
Palette changes are top-down Bayer-dither wipes (new weather arrives from the north, the direction of travel)."""
import os, sys, subprocess
import numpy as np
from multiprocessing import Pool
import gen
OUT = gen.W + '/post'
# (start, end, from_scheme, to_scheme); schemes: 0 Day, 1 Karl the Fog, 2 Golden Hour, 3 Night
# whole bridge: SF shore F0, south tower F50, mid-span dip F143, north tower F237, Marin shore F287
BLENDS = [(68, 100, 0, 1), (158, 198, 1, 2), (246, 270, 2, 3)]
def scheme_at(F):
    cur = 0
    for a, b, s0, s1 in BLENDS:
        if F >= b: cur = s1
        elif F >= a: return s0, s1, (F - a + 1)/(b - a + 1)
    return cur, None, 0
def job(F):
    import post
    sl = post.slots(F); s0, s1, prog = scheme_at(F)
    a = post.render(F, s0, sl)
    if s1 is not None:
        b = post.render(F, s1, sl)
        thr = post.YY/post.NH*0.8 + post.BY*0.2
        a = np.where((thr < prog)[..., None], b, a)
    post.big(a).save('%s/p_%04d.png' % (OUT, F)); return F
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    fr = range(int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else range(gen.N)
    with Pool(6) as pool:
        for F in pool.imap_unordered(job, fr):
            if F % 60 == 0: print('post', F, flush=True)
    if len(sys.argv) <= 2:
        os.makedirs(gen.OUT + '/reel', exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', '24', '-i', OUT + '/p_%04d.png', '-frames:v', str(gen.N), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
                        '-tune', 'animation', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', gen.OUT + '/reel/goldengate_journey_north_short.mp4'], check=True)
        print('encoded', flush=True)
