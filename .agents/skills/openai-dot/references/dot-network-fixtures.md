# Source fixtures for the Dot networking runbook

Use the extraction command in [the runbook](dot-network-runbook.md). These bounded diagnostic fixtures use a fixed public object and synthetic peer names and addresses. They are not part of the Charly runtime and never configure the host network.

## boundaries.py

<!-- fixture: boundaries.py -->
```python
import errno, os, platform, socket, sys, tempfile
print("machine="+platform.machine()+" linux="+str(sys.platform=="linux"))
with tempfile.TemporaryDirectory(prefix="sock-",dir=".") as tmp:
 try:
  s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
 except OSError as e:
  print(f"named_unix create=refused errno={e.errno} ({errno.errorcode.get(e.errno)})")
 else:
  with s:
   try:
    fn=os.path.join(tmp,"local.sock")
    s.bind(fn); s.listen(1)
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as c:
     c.settimeout(1); c.connect(fn)
     peer,_=s.accept()
     with peer:
      c.sendall(b"x"); assert peer.recv(1)==b"x"
    print("named_unix create=ok bind=ok exchanged=1")
   except OSError as e:
    print(f"named_unix bind_or_exchange=refused errno={e.errno} ({errno.errorcode.get(e.errno)})")
try:
 with socket.socket(socket.AF_NETLINK,socket.SOCK_RAW,socket.NETLINK_ROUTE):
  print("routing_socket open=ok (no config change)")
except OSError as e:
 print(f"routing_socket open=refused errno={e.errno} ({errno.errorcode.get(e.errno)})")
```

## bridge-group.py

<!-- fixture: bridge-group.py -->
```python
import os,select,subprocess,sys,time,tempfile
host=sys.argv[1]; outer=os.readlink("/proc/self/ns/net"); assert outer!=host,"refuse host net"
children=[]
def run(a):
 p=subprocess.run(a,capture_output=True,text=True,timeout=4)
 if p.returncode: print("failed",a[0],a[1:],p.stderr.strip(),flush=True); p.check_returncode()
def spawn(a,**kwargs):
 p=subprocess.Popen(a,**kwargs);children.append(p);return p
def ns(pid):
 return os.readlink("/proc/%d/ns/net"%pid)
def childnet():
 q=spawn(["unshare","--net","--","sleep","22"])
 for _ in range(40):
  if q.poll() is not None: raise RuntimeError("cannot allocate peer namespace")
  if ns(q.pid)!=outer: return q.pid
  time.sleep(.05)
 raise TimeoutError("peer namespace")
def cmd(pid,self,peer,name,mode):
 return ["nsenter","-t",str(pid),"-n","--","setpriv","--ambient-caps=-all","--inh-caps=-all","--","bwrap","--unshare-user","--unshare-pid","--disable-userns","--die-with-parent","--clearenv","--proc","/proc","--ro-bind",os.getcwd()+"/room","/room","--ro-bind","/etc/ssl/certs/ca-certificates.crt","/ca","--","/room",host,self,peer,name,mode]
try:
 for _ in range(50):
  if os.path.exists("tap.ready"): break
  time.sleep(.08)
 else: raise TimeoutError("uplink handshake")
 run(["ip","link","add","cbridge","type","bridge"])
 run(["ip","addr","add","10.0.2.90/24","dev","cbridge"])
 run(["ip","link","set","cbridge","up"])
 run(["ip","link","set","tap0","master","cbridge"])
 run(["ip","link","set","tap0","up"])
 p1,p2=childnet(),childnet()
 assert len({ns(p1),ns(p2),outer,host})==4
 for i,p in enumerate((p1,p2)):
  n=str(i); hostv="brp"+n; peerv="gr"+n; ip="10.0.2."+str(101+i)
  run(["ip","link","add",hostv,"type","veth","peer","name",peerv])
  run(["ip","link","set",hostv,"master","cbridge"]);run(["ip","link","set",hostv,"up"])
  run(["ip","link","set",peerv,"netns",str(p)])
  pref=["nsenter","-t",str(p),"-n","--"]
  run(pref+["ip","link","set",peerv,"name","peer0"])
  run(pref+["ip","addr","add",ip+"/24","dev","peer0"])
  run(pref+["ip","link","set","peer0","up"])
  run(pref+["ip","link","set","lo","up"])
  run(pref+["ip","route","add","default","via","10.0.2.2","dev","peer0"])
 with tempfile.TemporaryFile() as log:
  dns=spawn(["dnsmasq","--no-daemon","--port=1053","--listen-address=10.0.2.90","--bind-interfaces","--no-resolv","--no-hosts","--host-record=red.charly,10.0.2.101","--host-record=blue.charly,10.0.2.102","--pid-file="],stdout=log,stderr=log)
  time.sleep(.25)
  if dns.poll() is not None: log.seek(0);print(log.read(3000).decode(),flush=True);raise RuntimeError("private DNS failed")
  server=spawn(cmd(p1,"10.0.2.101","10.0.2.102","blue.charly","server"),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
  for _ in range(12):
   assert select.select([server.stdout],[],[],12)[0],"server deadline"
   line=server.stdout.readline().strip()
   if not line: print(server.stderr.read(2000)); raise RuntimeError("server failed")
   print(line,flush=True)
   if line=="server-listening": break
  else: raise RuntimeError("no listener")
  c=subprocess.run(cmd(p2,"10.0.2.102","10.0.2.101","red.charly","client"),capture_output=True,text=True,timeout=12)
  print(c.stdout.strip());assert c.returncode==0,c.stderr
  assert server.wait(timeout=6)==0,server.stderr.read()
  print("bridge private, two distinct peer netns and IPs, both name lookups passed")
finally:
 for p in reversed(children):
  if p.poll() is None: p.terminate()
  try:p.wait(timeout=2)
  except subprocess.TimeoutExpired:p.kill();p.wait()
 print("owned fixture processes reaped",flush=True)
```

## bridge-host.py

<!-- fixture: bridge-host.py -->
```python
import os,select,subprocess,time
orig=os.readlink("/proc/self/ns/net")
owner=subprocess.Popen(["unshare","--user","--map-current-user","--keep-caps","--net","--","python3","group.py",orig])
slirp=None
r,w=os.pipe()
try:
 for _ in range(40):
  if owner.poll() is not None: raise RuntimeError("private owner exited")
  if os.readlink(f"/proc/{owner.pid}/ns/net")!=orig: break
  time.sleep(.05)
 else: raise TimeoutError("private owner didn't isolate")
 slirp=subprocess.Popen(["slirp4netns","--disable-host-loopback","--ready-fd",str(w),str(owner.pid),"tap0"],pass_fds=(w,))
 os.close(w);w=-1
 if not select.select([r],[],[],4)[0] or not os.read(r,1): raise RuntimeError("slirp no ready")
 open("tap.ready","x").close()
 rc=owner.wait(timeout=26); print(f"bridge plus slirp exit={rc}",flush=True)
 if rc:raise SystemExit(rc)
finally:
 os.close(r)
 if w>=0:os.close(w)
 for p in (slirp,owner):
  if p and p.poll() is None:p.terminate()
  if p:
   try:p.wait(timeout=2)
   except subprocess.TimeoutExpired:p.kill();p.wait()
 print("owned network owner and uplink reaped",flush=True)
```

## bridge-room.go

<!-- fixture: bridge-room.go -->
```go
package main
import("context";"crypto/sha256";"crypto/tls";"crypto/x509";"net/http";"fmt";"io";"net";"os";"time")
func main(){
 host:=os.Args[1]; ns,e:=os.Readlink("/proc/self/ns/net");if e!=nil||ns==host{panic("worker host network")}
 ifs,e:=net.Interfaces();if e!=nil{panic(e)}
 var name string
 for _,i:=range ifs{if i.Name!="lo"{if name!=""{panic("extra interface")};name=i.Name}}
 if name!="peer0"{panic("unexpected private network interface: "+name)}
 self:=os.Args[2];peer:=os.Args[3];peerName:=os.Args[4]
 r:=&net.Resolver{PreferGo:true,Dial:func(ctx context.Context,network,address string)(net.Conn,error){return (&net.Dialer{}).DialContext(ctx,network,"10.0.2.90:1053")}}
 ctx,cancel:=context.WithTimeout(context.Background(),2*time.Second);defer cancel()
 a,e:=r.LookupHost(ctx,peerName);if e!=nil||len(a)!=1||a[0]!=peer{panic(fmt.Sprintf("name %v %v",a,e))}
 fmt.Printf("private endpoint=%s peer-name=%s resolved=%s\n",self,peerName,a[0])
 ca,e:=os.ReadFile("/ca");if e!=nil{panic(e)};pool:=x509.NewCertPool();if !pool.AppendCertsFromPEM(ca){panic("CA missing")}
 external:=&net.Resolver{PreferGo:true,Dial:func(ctx context.Context,n,_ string)(net.Conn,error){fmt.Printf("public DNS transport=%s\n",n);return (&net.Dialer{}).DialContext(ctx,n,"1.1.1.1:53")}}
 pub,e:=external.LookupIP(ctx,"ip4","example.com");if e!=nil||len(pub)==0{panic(fmt.Sprintf("external DNS failed: %v",e))}
 hc:=&http.Client{Timeout:8*time.Second,CheckRedirect:func(r *http.Request,v []*http.Request)error{return http.ErrUseLastResponse},Transport:&http.Transport{DialContext:(&net.Dialer{Resolver:external}).DialContext,TLSClientConfig:&tls.Config{RootCAs:pool,MinVersion:tls.VersionTLS12}}}
 result,e:=hc.Get("https://raw.githubusercontent.com/opencharly/spec/6886dbca49307ba47677a809215a1c7530c1fee7/spec/candy_module_test.go");if e!=nil{panic(e)}
 data,e:=io.ReadAll(io.LimitReader(result.Body,32769));result.Body.Close()
 if e!=nil||result.StatusCode!=200||len(data)!=2165||fmt.Sprintf("%x",sha256.Sum256(data))!="061a3c2a3688cfc31e81d3932c14999880a1feaf73d32eb3fac5c7676bd0d537"{panic("unverified HTTPS")}
 fmt.Printf("peer %s direct TLS=200 bytes=%d pinned=true\n",self,len(data))
 if os.Args[5]=="server"{
  l,e:=net.Listen("tcp4",self+":18083");if e!=nil{panic(e)};defer l.Close()
  fmt.Println("server-listening");l.(*net.TCPListener).SetDeadline(time.Now().Add(6*time.Second))
  c,e:=l.Accept();if e!=nil{panic(e)};defer c.Close();c.SetDeadline(time.Now().Add(time.Second))
  b:=make([]byte,3);_,e=io.ReadFull(c,b);if e!=nil||string(b)!="hey"{panic("invalid bridge request")};c.Write([]byte("yes"))
 } else {
  c,e:=net.DialTimeout("tcp4",a[0]+":18083",2*time.Second);if e!=nil{panic(e)};defer c.Close()
  c.SetDeadline(time.Now().Add(time.Second));c.Write([]byte("hey"));b:=make([]byte,3);_,e=io.ReadFull(c,b);if e!=nil||string(b)!="yes"{panic("invalid bridge reply")};fmt.Println("bridge-peer-payload=yes")
 }
}
```

## pasta-room.go

<!-- fixture: pasta-room.go -->
```go
package main
import("context";"crypto/sha256";"crypto/tls";"crypto/x509";"fmt";"io";"net";"net/http";"os";"time")
func main(){
 n,e:=os.Readlink("/proc/self/ns/net")
 if e!=nil||n==os.Args[1]{panic("not private")}
 ctx,cancel:=context.WithTimeout(context.Background(),5*time.Second);defer cancel()
 r:=&net.Resolver{PreferGo:true,Dial:func(ctx context.Context,n,_ string)(net.Conn,error){return (&net.Dialer{}).DialContext(ctx,n,"1.1.1.1:53")}}
 answers,e:=r.LookupIP(ctx,"ip4","example.com");if e!=nil||len(answers)==0{panic(fmt.Sprintf("external DNS failed: %v",e))}
 fmt.Printf("private room public resolver returned %d IPv4 answer(s)\n",len(answers))
 ca,e:=os.ReadFile("/ca");if e!=nil{panic(e)}
 pool:=x509.NewCertPool();if !pool.AppendCertsFromPEM(ca){panic("missing trust")}
 c:=&http.Client{Timeout:8*time.Second,CheckRedirect:func(r *http.Request,v []*http.Request)error{return http.ErrUseLastResponse},Transport:&http.Transport{DialContext:(&net.Dialer{Resolver:r}).DialContext,TLSClientConfig:&tls.Config{RootCAs:pool,MinVersion:tls.VersionTLS12}}}
 res,e:=c.Get("https://raw.githubusercontent.com/opencharly/spec/6886dbca49307ba47677a809215a1c7530c1fee7/spec/candy_module_test.go");if e!=nil{panic(e)}
 defer res.Body.Close();b,e:=io.ReadAll(io.LimitReader(res.Body,32769))
 d:=fmt.Sprintf("%x",sha256.Sum256(b))
 if e!=nil||res.StatusCode!=200||len(b)!=2165||d!="061a3c2a3688cfc31e81d3932c14999880a1feaf73d32eb3fac5c7676bd0d537"{panic("unverified HTTP")}
 fmt.Printf("private room direct TLS=%d bytes=%d pinned=true\n",res.StatusCode,len(b))
}
```

## vm-bridge-init.go

<!-- fixture: vm-bridge-init.go -->
```go
package main
import("context";"fmt";"io";"net";"os";"os/exec";"strings";"syscall";"time";"unsafe";"bufio";"path/filepath";"net/http";"encoding/base64";"crypto/sha256")
const alpha="10.77.0.2"
const beta="10.77.0.3"
func must(e error){if e!=nil{panic(e)}}
func ip(args ...string){out,e:=exec.Command("/ip",args...).CombinedOutput();if e!=nil{panic(fmt.Sprintf("ip %v: %v: %s",args,e,out))}}
func link()string{n,e:=os.Readlink("/proc/self/ns/net");must(e);return n}
func peer(mode,ip string, wrap bool)*exec.Cmd{
 args:=[]string{"netns","exec",mode}
 if wrap{args=append(args,"/bwrap","--unshare-user","--uid","1000","--gid","1000","--unshare-pid","--disable-userns","--die-with-parent","--clearenv","--proc","/proc","--ro-bind","/init","/init"); if mode=="alpha" {args=append(args,"--ro-bind","/tmp/fixture-input","/fixture-input")};args=append(args,"--")}
 args=append(args,"/init",mode,ip)
 return exec.Command("/ip",args...)
}
func server(){
 udp,e:=net.ListenPacket("udp4",alpha+":5353");must(e);defer udp.Close()
 tcp,e:=net.Listen("tcp4",alpha+":8080");must(e);defer tcp.Close()
 go func(){for{
  b:=make([]byte,512);n,a,e:=udp.ReadFrom(b);if e!=nil{return};b=b[:n]
  if n<12{continue}
  i:=12; var labels []string
  for i<len(b)&&b[i]!=0{l:=int(b[i]);i++;if i+l>len(b){break};labels=append(labels,string(b[i:i+l]));i+=l}
  if i+5>len(b)||strings.Join(labels,".")!="alpha.test"||b[i+1]!=0||b[i+2]!=1{continue}
  r:=append([]byte(nil),b[:i+5]...);r[2]=0x81;r[3]=0x80;r[6]=0;r[7]=1;r[10]=0;r[11]=0
  r=append(r,0xc0,0x0c,0,1,0,1,0,0,0,10,0,4,10,77,0,2)
  udp.WriteTo(r,a)
 }}()
 artifact,e:=os.ReadFile("/fixture-input");must(e);verifyBytes(artifact)
 listener,e:=net.Listen("tcp4",alpha+":8081");must(e);defer listener.Close()
 httpd:=&http.Server{Handler:http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){if r.Method!="GET"{w.WriteHeader(405);return};if r.URL.Path!="/input/spec-fixture-v1"||r.URL.RawQuery!=""{w.WriteHeader(404);return};w.Write(artifact)})}
 defer httpd.Close();go httpd.Serve(listener)
 httpProbe("alpha")
 fmt.Printf("SERVER ip=%s uid=%d ns=%s\n",alpha,os.Getuid(),link())
 c,e:=tcp.Accept();must(e);defer c.Close();c.SetDeadline(time.Now().Add(2*time.Second))
 if !strings.HasPrefix(c.RemoteAddr().String(),beta+":"){panic(c.RemoteAddr())}
 _,e=io.WriteString(c,"bridge-payload-ok");must(e)
}
func client(){
 ctx,cancel:=context.WithTimeout(context.Background(),3*time.Second);defer cancel()
 r:=net.Resolver{PreferGo:true,Dial:func(ctx context.Context,n,a string)(net.Conn,error){return (&net.Dialer{}).DialContext(ctx,"udp4",alpha+":5353")}}
 names,e:=r.LookupIP(ctx,"ip4","alpha.test.");must(e)
 if len(names)!=1||names[0].String()!=alpha{panic(names)}
 httpProbe("beta")
 c,e:=(&net.Dialer{}).DialContext(ctx,"tcp4",names[0].String()+":8080");must(e)
 defer c.Close();c.SetDeadline(time.Now().Add(2*time.Second));b,e:=io.ReadAll(c);must(e)
 if string(b)!="bridge-payload-ok"{panic(string(b))}
 fmt.Printf("CLIENT ip=%s DNS alpha.test=%s payload=%s uid=%d ns=%s\n",beta,names[0],b,os.Getuid(),link())
}
func load(n string){p,e:=os.ReadFile("/mods/"+n+".ko");must(e);p2:=[]byte{0};_,_,errno:=syscall.Syscall(syscall.SYS_INIT_MODULE,uintptr(unsafe.Pointer(&p[0])),uintptr(len(p)),uintptr(unsafe.Pointer(&p2[0])));if errno!=0{panic(fmt.Sprintf("init_module %s: %v",n,errno))}}
func main(){
 if len(os.Args)>1 {switch os.Args[1]{case "alpha":server();case "beta":client()};return}
 defer func(){if e:=recover();e!=nil{fmt.Println("BRIDGE_FAIL",e)};syscall.Reboot(syscall.LINUX_REBOOT_CMD_POWER_OFF)}()
 if os.Getenv("GUEST_STAGE") == "" {
must(syscall.Mount("devtmpfs","/dev","devtmpfs",0,""));must(syscall.Mount("proc","/proc","proc",0,""));must(syscall.Mount("sysfs","/sys","sysfs",0,""))
 must(os.Mkdir("/newroot",0755))
 must(syscall.Mount("tmpfs","/newroot","tmpfs",0,""))
 for _,p:=range []string{"dev","proc","sys","run","tmp"}{must(os.Mkdir("/newroot/"+p,0755))}
 for _,base:=range []string{"init","ip","bwrap","lib","lib64","mods","etc"}{
  must(filepath.Walk("/"+base,func(path string,info os.FileInfo,e error)error{
   if e!=nil{return e}
   dst:="/newroot"+path
   if info.IsDir(){return os.Mkdir(dst,info.Mode().Perm())}
   b,e:=os.ReadFile(path);if e!=nil{return e}
   return os.WriteFile(dst,b,info.Mode().Perm())
  }))
 }
 must(syscall.Exec("/switch_root",[]string{"switch_root","/newroot","/init"},[]string{"GUEST_STAGE=1"}))
 }

 for _,n:=range []string{"llc","stp","bridge","veth"}{load(n)}
 ip("link","add","br-test","type","bridge");ip("link","set","br-test","up")
 for _,row:=range [][2]string{{"alpha",alpha},{"beta",beta}}{
  n,a:=row[0],row[1];ip("netns","add",n)
  ip("link","add","p-"+n,"type","veth","peer","name","e-"+n)
  ip("link","set","p-"+n,"master","br-test");ip("link","set","p-"+n,"up")
  ip("link","set","e-"+n,"netns",n);ip("-n",n,"addr","add",a+"/24","dev","e-"+n)
  ip("-n",n,"link","set","e-"+n,"up");ip("-n",n,"link","set","lo","up")
 }
 defer func(){ip("netns","del","beta");ip("netns","del","alpha");ip("link","del","br-test");fmt.Println("BRIDGE_CLEANUP namespace alpha,beta and bridge deleted")}()
 wrap:=false
 raw,_:=os.ReadFile("/proc/cmdline");wrap=strings.Contains(string(raw),"test_bwrap=1")
 hostArtifact()
 s:=peer("alpha",alpha,wrap); s.Stderr=os.Stderr
 o,e:=s.StdoutPipe();must(e);must(s.Start());defer s.Process.Kill()
 reader:=bufio.NewReader(o); var a string; for {v,e:=reader.ReadString('\n');must(e);fmt.Print(v);if strings.HasPrefix(v,"SERVER "){a=v;break}}
 c:=peer("beta",beta,wrap);b,e:=c.CombinedOutput();if e!=nil{panic(fmt.Sprintf("client: %v %s",e,b))};fmt.Print(string(b))
 must(s.Wait())
 field:=func(x string)string{for _,f:=range strings.Fields(x){if strings.HasPrefix(f,"ns="){return strings.TrimPrefix(f,"ns=")}};return ""}
 na,nb:=field(a),field(string(b))
 if na==""||nb==""||na==nb||na==link()||nb==link(){panic("namespace identity")}
 fmt.Printf("BRIDGE_OK distinct peer netns IPs=%s,%s guest DNS and TCP bwrap=%t\n",alpha,beta,wrap)
}
const fixtureHash="061a3c2a3688cfc31e81d3932c14999880a1feaf73d32eb3fac5c7676bd0d537"
func verifyBytes(b []byte){if len(b)!=2165||fmt.Sprintf("%x",sha256.Sum256(b))!=fixtureHash{panic("fixed artifact did not verify")}}
func hostArtifact(){
 fmt.Println("DOT_FRAME_V1 GET spec-fixture-v1")
 line,e:=bufio.NewReader(io.LimitReader(os.Stdin,3500)).ReadString('\n');must(e)
 s:=strings.TrimSpace(line)
 if !strings.HasPrefix(s,"DOT_BYTES_V1 "){panic("missing fixed host artifact frame")}
 b,e:=base64.StdEncoding.DecodeString(strings.TrimPrefix(s,"DOT_BYTES_V1 "));must(e);verifyBytes(b)
 must(os.WriteFile("/tmp/fixture-input",b,0444))
}
func httpProbe(peer string){
 client:=&http.Client{Timeout:2*time.Second, Transport:&http.Transport{Proxy:nil},CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
 for _,tc:=range []struct{method,path string; want int}{{"POST","/input/spec-fixture-v1",405},{"GET","/input/unlisted",404},{"GET","/input/spec-fixture-v1",200}}{
  req,e:=http.NewRequest(tc.method,"http://"+alpha+":8081"+tc.path,nil);must(e)
  resp,e:=client.Do(req);must(e)
  data,e:=io.ReadAll(io.LimitReader(resp.Body,8192));resp.Body.Close();must(e)
  if resp.StatusCode!=tc.want{panic(resp.Status)}
  if tc.want==200{verifyBytes(data);fmt.Printf("BRIDGE_HTTP peer=%s uid=%d HTTP=%d bytes=%d sha256=%s proxy=false\n",peer,os.Getuid(),resp.StatusCode,len(data),fixtureHash)}else{fmt.Printf("BRIDGE_DENY peer=%s %s %s HTTP=%d\n",peer,tc.method,tc.path,resp.StatusCode)}
 }
}
```

## vm-broker.py

<!-- fixture: vm-broker.py -->
```python
import base64, hashlib, os, pathlib, select, subprocess, sys, time
Q=pathlib.Path(sys.argv[1]); init=pathlib.Path(sys.argv[2])
URL='https://raw.githubusercontent.com/opencharly/spec/6886dbca49307ba47677a809215a1c7530c1fee7/spec/candy_module_test.go'
SHA='061a3c2a3688cfc31e81d3932c14999880a1feaf73d32eb3fac5c7676bd0d537'
command=[str(Q/'usr/bin/qemu-system-x86_64'),'-L',str(Q/'usr/share/qemu'),'-bios',str(Q/'usr/share/seabios/bios-256k.bin'),'-machine','pc','-accel','tcg','-m','256','-smp','1','-nodefaults','-display','none','-monitor','none','-serial','stdio','-nic','none','-no-reboot','-kernel',str(Q/'boot/vmlinuz-6.12.117+deb13-cloud-amd64'),'-initrd',str(init),'-append','console=ttyS0 quiet rdinit=/init test_bwrap=1']
cmd_env={'PATH':'/usr/bin:/bin','LD_LIBRARY_PATH':str(Q/'usr/lib/x86_64-linux-gnu')}
count=0; proof=set(); timeout=time.monotonic()+35
with subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,env=cmd_env) as p:
 try:
  buf=b''
  while True:
   left=timeout-time.monotonic()
   if left<=0 or not select.select([p.stdout],[],[],left)[0]: raise TimeoutError('VM serial deadline')
   s=os.read(p.stdout.fileno(),4096)
   if not s: break
   buf+=s
   if len(buf)>8192: raise ValueError('oversized VM serial line')
   while b'\n' in buf:
    line,buf=buf.split(b'\n',1);line=line.rstrip(b'\r')
    if line==b'DOT_FRAME_V1 GET spec-fixture-v1':
     if count: raise ValueError('duplicate guest fetch request')
     count+=1
     env={'PATH':'/usr/bin:/bin'}
     for k in ('https_proxy','HTTPS_PROXY','SSL_CERT_FILE','SSL_CERT_DIR','CURL_CA_BUNDLE'):
      if k in os.environ: env[k]=os.environ[k]
     g=subprocess.run(['/usr/bin/curl','-q','--silent','--max-time','12','--connect-timeout','8','--proto','=https','--max-redirs','0','--max-filesize','8192','--write-out','\n%{http_code}',URL],env=env,capture_output=True,timeout=14)
     body,_,status=g.stdout.rpartition(b'\n')
     if g.returncode or status!=b'200' or len(body)!=2165 or hashlib.sha256(body).hexdigest()!=SHA: raise ValueError(f'approved host fetch refused curl={g.returncode} status={status!r}')
     print(f'HOST one GET HTTP=200 bytes={len(body)} sha256={SHA}',flush=True)
     p.stdin.write(b'DOT_BYTES_V1 '+base64.b64encode(body)+b'\n');p.stdin.flush()
    elif line.startswith(b'DOT_BYTES_V1 '): pass
    elif line.startswith((b'BRIDGE_HTTP ',b'BRIDGE_DENY ',b'BRIDGE_OK',b'BRIDGE_CLEANUP',b'SERVER ',b'CLIENT ')):
     proof.add(line);print(line.decode(),flush=True)
    elif line: print(line.decode(errors='replace'),flush=True)
  code=p.wait(1)
  assert code==0 and count==1 and sum(s.startswith(b'BRIDGE_HTTP ') for s in proof)==2 and sum(s.startswith(b'BRIDGE_DENY ') for s in proof)==4 and any(s.startswith(b'BRIDGE_CLEANUP') for s in proof) and any(s.startswith(b'BRIDGE_OK') and b'bwrap=true' in s for s in proof)
  print('VM exit=0 host GET=1 denied upstream=0 NIC=none',flush=True)
 finally:
  if p.poll() is None: p.kill();p.wait(3)
```

## vm-pack.py

<!-- fixture: vm-pack.py -->
```python
import os,pathlib,subprocess,re,shutil,sys,lzma
d=pathlib.Path('.')
q=pathlib.Path(sys.argv[1])
r=d/'root'
for name in ['proc','sys','dev','run','etc','mods']: (r/name).mkdir(parents=True,exist_ok=True)
os.symlink('/proc/self/fd',r/'dev/fd')
(r/'etc/resolv.conf').write_text('nameserver 10.77.0.2\n')
for cmd in ['/usr/sbin/ip','/usr/bin/bwrap','/usr/sbin/switch_root']:
 bin=pathlib.Path(cmd)
 shutil.copyfile(bin,r/bin.name); (r/bin.name).chmod(0o755)
 for line in subprocess.check_output(['ldd',cmd],text=True).splitlines():
  for p in re.findall(r'(/[^\s]+)',line):
   f=r/p.lstrip('/');f.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,f);f.chmod(0o755)
for n in ['llc','stp','bridge','veth']:
 src=next((q/'usr/lib/modules').rglob(n+'.ko.xz'));(r/'mods'/f'{n}.ko').write_bytes(lzma.decompress(src.read_bytes()))
def entry(name,mode,data):
 name=name.encode()+b'\0'
 h=b'070701'+b''.join(f'{v:08x}'.encode() for v in [0,mode,0,0,1,0,len(data),0,0,0,0,len(name),0])
 pad=lambda x:x+b'\0'*((-len(x))%4)
 return pad(h+name)+pad(data)
with open('bridge.cpio','wb') as out:
 for p in sorted(r.rglob('*')):
  mode=p.lstat().st_mode
  data=os.readlink(p).encode() if p.is_symlink() else p.read_bytes() if p.is_file() else b''
  out.write(entry(str(p.relative_to(r)),mode,data))
 out.write(entry('TRAILER!!!',0,b''))
```

## vm-routed-init.go

<!-- fixture: vm-routed-init.go -->
```go
package main
import("context";"fmt";"io";"net";"os";"os/exec";"strings";"syscall";"time";"unsafe";"bufio";"path/filepath";"net/http";"encoding/base64";"crypto/sha256")
const alpha="10.77.21.2"
const beta="10.77.21.6"
func must(e error){if e!=nil{panic(e)}}
func ip(args ...string){out,e:=exec.Command("/ip",args...).CombinedOutput();if e!=nil{panic(fmt.Sprintf("ip %v: %v: %s",args,e,out))}}
func link()string{n,e:=os.Readlink("/proc/self/ns/net");must(e);return n}
func peer(mode,ip string, wrap bool)*exec.Cmd{
 args:=[]string{"netns","exec",mode}
 if wrap{args=append(args,"/bwrap","--unshare-user","--uid","1000","--gid","1000","--unshare-pid","--disable-userns","--die-with-parent","--clearenv","--proc","/proc","--ro-bind","/init","/init"); if mode=="alpha" {args=append(args,"--ro-bind","/tmp/fixture-input","/fixture-input")};args=append(args,"--")}
 args=append(args,"/init",mode,ip)
 return exec.Command("/ip",args...)
}
func server(){
 udp,e:=net.ListenPacket("udp4",alpha+":5353");must(e);defer udp.Close()
 tcp,e:=net.Listen("tcp4",alpha+":8080");must(e);defer tcp.Close()
 go func(){for{
  b:=make([]byte,512);n,a,e:=udp.ReadFrom(b);if e!=nil{return};b=b[:n]
  if n<12{continue}
  i:=12; var labels []string
  for i<len(b)&&b[i]!=0{l:=int(b[i]);i++;if i+l>len(b){break};labels=append(labels,string(b[i:i+l]));i+=l}
  if i+5>len(b)||strings.Join(labels,".")!="alpha.test"||b[i+1]!=0||b[i+2]!=1{continue}
  r:=append([]byte(nil),b[:i+5]...);r[2]=0x81;r[3]=0x80;r[6]=0;r[7]=1;r[10]=0;r[11]=0
  r=append(r,0xc0,0x0c,0,1,0,1,0,0,0,10,0,4,10,77,21,2)
  udp.WriteTo(r,a)
 }}()
 artifact,e:=os.ReadFile("/fixture-input");must(e);verifyBytes(artifact)
 listener,e:=net.Listen("tcp4",alpha+":8081");must(e);defer listener.Close()
 httpd:=&http.Server{Handler:http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){if r.Method!="GET"{w.WriteHeader(405);return};if r.URL.Path!="/input/spec-fixture-v1"||r.URL.RawQuery!=""{w.WriteHeader(404);return};w.Write(artifact)})}
 defer httpd.Close();go httpd.Serve(listener)
 httpProbe("alpha")
 fmt.Printf("SERVER ip=%s uid=%d ns=%s\n",alpha,os.Getuid(),link())
 c,e:=tcp.Accept();must(e);defer c.Close();c.SetDeadline(time.Now().Add(2*time.Second))
 if !strings.HasPrefix(c.RemoteAddr().String(),beta+":"){panic(c.RemoteAddr())}
 _,e=io.WriteString(c,"bridge-payload-ok");must(e)
}
func client(){
 ctx,cancel:=context.WithTimeout(context.Background(),3*time.Second);defer cancel()
 r:=net.Resolver{PreferGo:true,Dial:func(ctx context.Context,n,a string)(net.Conn,error){return (&net.Dialer{}).DialContext(ctx,"udp4",alpha+":5353")}}
 names,e:=r.LookupIP(ctx,"ip4","alpha.test.");must(e)
 if len(names)!=1||names[0].String()!=alpha{panic(names)}
 httpProbe("beta")
 c,e:=(&net.Dialer{}).DialContext(ctx,"tcp4",names[0].String()+":8080");must(e)
 defer c.Close();c.SetDeadline(time.Now().Add(2*time.Second));b,e:=io.ReadAll(c);must(e)
 if string(b)!="bridge-payload-ok"{panic(string(b))}
 fmt.Printf("CLIENT ip=%s DNS alpha.test=%s payload=%s uid=%d ns=%s\n",beta,names[0],b,os.Getuid(),link())
}
func load(n string){p,e:=os.ReadFile("/mods/"+n+".ko");must(e);p2:=[]byte{0};_,_,errno:=syscall.Syscall(syscall.SYS_INIT_MODULE,uintptr(unsafe.Pointer(&p[0])),uintptr(len(p)),uintptr(unsafe.Pointer(&p2[0])));if errno!=0{panic(fmt.Sprintf("init_module %s: %v",n,errno))}}
func main(){
 if len(os.Args)>1 {switch os.Args[1]{case "alpha":server();case "beta":client()};return}
 defer func(){if e:=recover();e!=nil{fmt.Println("BRIDGE_FAIL",e)};syscall.Reboot(syscall.LINUX_REBOOT_CMD_POWER_OFF)}()
 if os.Getenv("GUEST_STAGE") == "" {
must(syscall.Mount("devtmpfs","/dev","devtmpfs",0,""));must(syscall.Mount("proc","/proc","proc",0,""));must(syscall.Mount("sysfs","/sys","sysfs",0,""))
 must(os.Mkdir("/newroot",0755))
 must(syscall.Mount("tmpfs","/newroot","tmpfs",0,""))
 for _,p:=range []string{"dev","proc","sys","run","tmp"}{must(os.Mkdir("/newroot/"+p,0755))}
 for _,base:=range []string{"init","ip","bwrap","lib","lib64","mods","etc"}{
  must(filepath.Walk("/"+base,func(path string,info os.FileInfo,e error)error{
   if e!=nil{return e}
   dst:="/newroot"+path
   if info.IsDir(){return os.Mkdir(dst,info.Mode().Perm())}
   b,e:=os.ReadFile(path);if e!=nil{return e}
   return os.WriteFile(dst,b,info.Mode().Perm())
  }))
 }
 must(syscall.Exec("/switch_root",[]string{"switch_root","/newroot","/init"},[]string{"GUEST_STAGE=1"}))
 }

 load("veth")
 must(os.WriteFile("/proc/sys/net/ipv4/ip_forward",[]byte("1"),0644))
 defer func(){must(os.WriteFile("/proc/sys/net/ipv4/ip_forward",[]byte("0"),0644));ip("netns","del","beta");ip("netns","del","alpha");fmt.Println("BRIDGE_CLEANUP namespace alpha,beta and routed links deleted; guest forwarding off")}()
 for _,row:=range [][4]string{{"alpha",alpha,"10.77.21.1",beta},{"beta",beta,"10.77.21.5",alpha}}{
  n,a,g,other:=row[0],row[1],row[2],row[3];ip("netns","add",n)
  ip("link","add","p-"+n,"type","veth","peer","name","e-"+n)
  ip("addr","add",g+"/30","dev","p-"+n);ip("link","set","p-"+n,"up")
  ip("link","set","e-"+n,"netns",n);ip("-n",n,"addr","add",a+"/30","dev","e-"+n)
  ip("-n",n,"link","set","e-"+n,"up");ip("-n",n,"link","set","lo","up")
  ip("-n",n,"route","add",other+"/32","via",g)
  result,e:=exec.Command("/ip","-n",n,"route","show","default").CombinedOutput();must(e);if len(result)!=0{panic("unexpected default route")}
 }
 for _,n:=range []string{"alpha","beta"}{a,e:=os.ReadFile("/sys/class/net/p-"+n+"/type");must(e);if strings.TrimSpace(string(a))!="1"{panic("unexpected veth type")}}
 if _,e:=os.Stat("/sys/class/net/br-test");!os.IsNotExist(e){panic("bridge present")}
 fmt.Println("ROUTED_POINT_TO_POINT forwarding=guest-only links=veth bridge=absent peer_default_routes=absent")
 wrap:=false
 raw,_:=os.ReadFile("/proc/cmdline");wrap=strings.Contains(string(raw),"test_bwrap=1")
 hostArtifact()
 s:=peer("alpha",alpha,wrap); s.Stderr=os.Stderr
 o,e:=s.StdoutPipe();must(e);must(s.Start());defer s.Process.Kill()
 reader:=bufio.NewReader(o); var a string; for {v,e:=reader.ReadString('\n');must(e);fmt.Print(v);if strings.HasPrefix(v,"SERVER "){a=v;break}}
 c:=peer("beta",beta,wrap);b,e:=c.CombinedOutput();if e!=nil{panic(fmt.Sprintf("client: %v %s",e,b))};fmt.Print(string(b))
 must(s.Wait())
 field:=func(x string)string{for _,f:=range strings.Fields(x){if strings.HasPrefix(f,"ns="){return strings.TrimPrefix(f,"ns=")}};return ""}
 na,nb:=field(a),field(string(b))
 if na==""||nb==""||na==nb||na==link()||nb==link(){panic("namespace identity")}
 fmt.Printf("BRIDGE_OK routed-no-bridge distinct peer netns IPs=%s,%s guest DNS and TCP bwrap=%t\n",alpha,beta,wrap)
}
const fixtureHash="061a3c2a3688cfc31e81d3932c14999880a1feaf73d32eb3fac5c7676bd0d537"
func verifyBytes(b []byte){if len(b)!=2165||fmt.Sprintf("%x",sha256.Sum256(b))!=fixtureHash{panic("fixed artifact did not verify")}}
func hostArtifact(){
 fmt.Println("DOT_FRAME_V1 GET spec-fixture-v1")
 line,e:=bufio.NewReader(io.LimitReader(os.Stdin,3500)).ReadString('\n');must(e)
 s:=strings.TrimSpace(line)
 if !strings.HasPrefix(s,"DOT_BYTES_V1 "){panic("missing fixed host artifact frame")}
 b,e:=base64.StdEncoding.DecodeString(strings.TrimPrefix(s,"DOT_BYTES_V1 "));must(e);verifyBytes(b)
 must(os.WriteFile("/tmp/fixture-input",b,0444))
}
func httpProbe(peer string){
 client:=&http.Client{Timeout:2*time.Second, Transport:&http.Transport{Proxy:nil},CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
 for _,tc:=range []struct{method,path string; want int}{{"POST","/input/spec-fixture-v1",405},{"GET","/input/unlisted",404},{"GET","/input/spec-fixture-v1",200}}{
  req,e:=http.NewRequest(tc.method,"http://"+alpha+":8081"+tc.path,nil);must(e)
  resp,e:=client.Do(req);must(e)
  data,e:=io.ReadAll(io.LimitReader(resp.Body,8192));resp.Body.Close();must(e)
  if resp.StatusCode!=tc.want{panic(resp.Status)}
  if tc.want==200{verifyBytes(data);fmt.Printf("BRIDGE_HTTP peer=%s uid=%d HTTP=%d bytes=%d sha256=%s proxy=false\n",peer,os.Getuid(),resp.StatusCode,len(data),fixtureHash)}else{fmt.Printf("BRIDGE_DENY peer=%s %s %s HTTP=%d\n",peer,tc.method,tc.path,resp.StatusCode)}
 }
}
```
