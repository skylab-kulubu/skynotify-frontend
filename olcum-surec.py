# CPU time by kind of process, sampled until stdin closes
import os,time,sys,select,collections
last={}
START=time.clock_gettime(time.CLOCK_BOOTTIME)
def kind(c):
    c=c.replace('\0',' ')
    if '--type=renderer' in c: return 'renderer'
    if '--type=gpu' in c: return 'gpu'
    if '--type=utility' in c: return 'chrome-utility'
    if '--type=zygote' in c: return 'zygote'
    if 'chrome-headless' in c or 'headless_shell' in c: return 'chrome-browser'
    if 'next' in c and 'node' in c or 'next-server' in c: return 'next'
    if 'workerProcessEntry' in c or 'common/process' in c: return 'pw-worker'
    if 'playwright' in c: return 'pw-main'
    return 'other:'+c[:40]
while not select.select([sys.stdin],[],[],0.08)[0]:
    for p in os.listdir('/proc'):
        if not p.isdigit(): continue
        try:
            s=open(f'/proc/{p}/stat').read().rsplit(')',1)[1].split(); k=(p,s[19])
            t=int(s[11])+int(s[12])
            if k not in last: last[k]=[0 if int(s[19])/100>START else t,t,kind(open(f'/proc/{p}/cmdline').read())]
            last[k][1]=t
            if last[k][2]=='zygote' or last[k][2].startswith('other'): last[k][2]=kind(open(f'/proc/{p}/cmdline').read())
        except (OSError,IndexError):
            pass
c=collections.Counter()
for a,b,k in last.values(): c[k]+=(b-a)/100
print('   CPU sn:',', '.join(f'{k}={v:.0f}' for k,v in c.most_common(9) if v>=1))
