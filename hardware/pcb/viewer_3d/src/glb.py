import json,struct,numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def quat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
class G:
    def __init__(s,f):
        b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.b=b[28+n:]
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; d=np.dtype(CT[a['componentType']]); c=NC[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride') or d.itemsize*c; n=a['count']
        if st==d.itemsize*c: r=np.frombuffer(s.b,d,n*c,o).reshape(n,c)
        else: r=np.stack([np.frombuffer(s.b,d,c,o+k*st) for k in range(n)])
        return r
    def mesh(s,m):
        """list of (pos mm Nx3, nrm, idx, material)"""
        out=[]
        for p in s.j['meshes'][m]['primitives']:
            if p.get('mode',4)!=4: continue
            P=s.acc(p['attributes']['POSITION']).astype(float)*1000
            N=s.acc(p['attributes']['NORMAL']).astype(float) if 'NORMAL' in p['attributes'] else None
            I=s.acc(p['indices']).ravel().astype(np.int64) if 'indices' in p else np.arange(len(P))
            out.append((P,N,I.reshape(-1,3),p.get('material')))
        return out
    def walk(s,i,M=np.eye(4)):
        N=s.j['nodes'][i]; L=np.eye(4)
        if 'matrix' in N: L=np.array(N['matrix'],float).reshape(4,4).T; L[:3,3]*=1000
        else:
            if 'rotation' in N: L[:3,:3]=quat(N['rotation'])
            if 'scale' in N: L[:3,:3]=L[:3,:3]*np.array(N['scale'])
            if 'translation' in N: L[:3,3]=np.array(N['translation'])*1000
        M=M@L
        if 'mesh' in N: yield i,N['mesh'],M
        for c in N.get('children',[]): yield from s.walk(c,M)
