import {neon} from '@neondatabase/serverless';
import {randomBytes,randomUUID,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('hex');
const pwHash=(pw,salt=randomBytes(16).toString('hex'))=>salt+':'+scryptSync(pw,salt,64).toString('hex');
const validPw=(pw,h)=>{try{return timingSafeEqual(Buffer.from(pwHash(pw,h.split(':')[0])),Buffer.from(h))}catch{return false}};
const init=()=>({settings:{couple:'Menuju Halal',budget:null},events:[{id:'a1',name:'Akad Nikah',city:'Kota pertama',date:'',time:'',venue:'',zone:'Asia/Makassar'},{id:'a2',name:'Resepsi',city:'Kota pertama',date:'',time:'',venue:'',zone:'Asia/Makassar'},{id:'a3',name:'Maparola',city:'Kota kedua',date:'',time:'',venue:'',zone:'Asia/Makassar'}],budget:[],guests:[],tasks:[],agenda:[],vendors:[],rundown:[],documents:[],gifts:[],audit:[]});
const collections=['budget','guests','tasks','agenda','vendors','rundown','documents','gifts','events'];
const roleFields={owner:collections,partner:collections.filter(x=>x!=='events'),coordinator:['tasks','agenda','rundown'],treasurer:['budget'],guest:['guests'],viewer:[]};
const canRead=(a,k)=>a.role==='owner'||a.role==='partner'||(k==='events')||(a.role==='viewer'&&['tasks','agenda','rundown'].includes(k))||(roleFields[a.role]||[]).includes(k);
const inScope=(a,r)=>a.scope==='all'||r.event===a.scope||r.id===a.scope;
function view(a,d){const v={settings:a.role==='owner'||a.role==='partner'||a.role==='treasurer'?d.settings:{couple:d.settings.couple},audit:a.role==='owner'?d.audit:[]};for(const k of collections)v[k]=canRead(a,k)?d[k].filter(r=>inScope(a,r)):[];return v}
const money=x=>Number.isSafeInteger(x)&&x>=0;
function validate(k,r,d){
 if(!r||typeof r.id!=='string'||r.id.length>80)throw Error('ID tidak valid');
 if(k!=='events'&&!['all',...d.events.map(e=>e.id)].includes(r.event))throw Error('Acara tidak valid');
 if(k==='events'&&(!r.name||!r.city||!['Asia/Makassar','Asia/Jakarta','Asia/Jayapura'].includes(r.zone)))throw Error('Lengkapi acara');
 if(k==='budget'){if(!r.title||!money(r.estimate)||(r.agreed!==null&&!money(r.agreed)))throw Error('Nominal tidak valid'); const ids=new Set();let total=0;for(const p of r.payments||[]){if(!money(p.amount)||p.amount===0||ids.has(p.id))throw Error('Pembayaran tidak valid');ids.add(p.id);total+=p.refund?-p.amount:p.amount;if(total<0)throw Error('Pengembalian melebihi pembayaran');}}
 if(k==='guests'&&(!r.title||!Number.isInteger(r.quota)||r.quota<1||!Number.isInteger(r.attending)||r.attending<0||r.attending>r.quota))throw Error('Data tamu tidak valid');
 if(k!=='events'&&!r.title)throw Error('Nama wajib diisi');
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
 if(!process.env.DATABASE_URL)return res.status(503).json({error:'Database belum dikonfigurasi'});
 const sql=neon(process.env.DATABASE_URL);
 const send=(status,data)=>res.status(status).json(data);
 try{
 const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
 if(req.method==='POST'&&req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(403,{error:'Asal permintaan tidak valid'});
 const token=(req.headers.cookie||'').match(/(?:^|; )mh_session=([a-f0-9]+)/)?.[1];
 const [a]=token?await sql`SELECT a.* FROM wedding_accounts a JOIN wedding_sessions s ON s.email=a.email WHERE s.token_hash=${hash(token)} AND s.expires_at>now()`:[];
 async function session(email){const t=randomBytes(32).toString('hex');await sql`INSERT INTO wedding_sessions VALUES (${hash(t)},${email},now()+interval '14 days')`;res.setHeader('Set-Cookie','mh_session='+t+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=1209600')}
 if(req.method==='POST'&&['register','login'].includes(b.action)){
 const email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pw.length<10||pw.length>128)return send(400,{error:'Gunakan email valid dan kata sandi 10–128 karakter'});
 if(b.action==='login'){const [u]=await sql`SELECT * FROM wedding_accounts WHERE email=${email}`;if(!u||!validPw(pw,u.password_hash))return send(401,{error:'Email atau kata sandi salah'});}
 else {const [existing]=await sql`SELECT email FROM wedding_accounts WHERE email=${email}`;if(existing)return send(409,{error:'Email sudah terdaftar'});
 if(b.invite){const [i]=await sql`SELECT * FROM wedding_invites WHERE code_hash=${hash(String(b.invite))} AND expires_at>now()`;if(!i)return send(400,{error:'Kode undangan tidak valid'});await sql.transaction([sql`INSERT INTO wedding_accounts VALUES (${email},${pwHash(pw)},${i.workspace_id},${i.role},${i.scope})`,sql`DELETE FROM wedding_invites WHERE code_hash=${hash(String(b.invite))}`]);}
 else{const id=randomUUID();await sql.transaction([sql`INSERT INTO wedding_workspaces(id,data) VALUES (${id},${JSON.stringify(init())}::jsonb)`,sql`INSERT INTO wedding_accounts(email,password_hash,workspace_id) VALUES (${email},${pwHash(pw)},${id})`]);}}
 await session(email);return send(200,{ok:true});}
 if(!a)return send(401,{error:'Silakan masuk'});
 if(b.action==='logout'){await sql`DELETE FROM wedding_sessions WHERE token_hash=${hash(token)}`;res.setHeader('Set-Cookie','mh_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');return send(200,{ok:true});}
 const [w]=await sql`SELECT * FROM wedding_workspaces WHERE id=${a.workspace_id}`;
 if(req.method==='GET')return send(200,{data:view(a,w.data),version:w.version,user:{email:a.email,role:a.role,scope:a.scope},members:a.role==='owner'?await sql`SELECT email,role,scope FROM wedding_accounts WHERE workspace_id=${a.workspace_id}`:[]});
 if(req.method!=='POST')return send(405,{error:'Metode tidak tersedia'});
 if(b.action==='invite'&&a.role==='owner'){if(!['partner','coordinator','treasurer','guest','viewer'].includes(b.role)||!['all',...w.data.events.map(e=>e.id)].includes(b.scope))return send(400,{error:'Peran atau acara tidak valid'});const code=randomBytes(12).toString('hex');await sql`INSERT INTO wedding_invites VALUES (${hash(code)},${a.workspace_id},${b.role},${b.scope},now()+interval '7 days')`;return send(200,{code});}
 if(b.action==='revoke'&&a.role==='owner'){await sql.transaction([sql`DELETE FROM wedding_sessions WHERE email IN (SELECT email FROM wedding_accounts WHERE workspace_id=${a.workspace_id} AND email=${b.email} AND role<>'owner')`,sql`DELETE FROM wedding_accounts WHERE workspace_id=${a.workspace_id} AND email=${b.email} AND role<>'owner'`]);return send(200,{ok:true});}
 if(b.version!==w.version)return send(409,{error:'Data berubah. Muat ulang dan coba kembali.'});
 const d=w.data,k=b.collection;
 if(b.action==='settings'&&a.role==='owner'){if(b.row.budget!==null&&!money(b.row.budget))return send(400,{error:'Batas anggaran tidak valid'});d.settings={couple:String(b.row.couple||'Menuju Halal').slice(0,120),budget:b.row.budget};}
 else if((roleFields[a.role]||[]).includes(k)){
 const old=d[k].find(r=>r.id===b.row?.id);
 if(old&&!inScope(a,old))return send(403,{error:'Akses ditolak'});
 if(b.action==='delete'){if(k==='events'||(k==='budget'&&old?.payments?.length))return send(400,{error:'Data terkait transaksi tidak dapat dihapus'});d[k]=d[k].filter(r=>r.id!==b.row.id);}
 else if(b.action==='upsert'){validate(k,b.row,d);if(!inScope(a,b.row))return send(403,{error:'Akses ditolak'}); if(k==='budget'&&old?.payments?.some(p=>!b.row.payments?.some(q=>JSON.stringify(q)===JSON.stringify(p))))return send(400,{error:'Riwayat pembayaran harus dipertahankan'});d[k]=old?d[k].map(r=>r.id===b.row.id?b.row:r):[...d[k],b.row];}
 else return send(400,{error:'Aksi tidak valid'});
 }else return send(403,{error:'Akses ditolak'});
 d.audit=[{at:new Date().toISOString(),actor:a.email,action:b.action,collection:k||'settings',row:b.row?.id||''},...d.audit].slice(0,1000);
 const changed=await sql`UPDATE wedding_workspaces SET data=${JSON.stringify(d)}::jsonb,version=version+1 WHERE id=${a.workspace_id} AND version=${w.version} RETURNING version`;if(!changed.length)return send(409,{error:'Data berubah. Muat ulang.'});return send(200,{data:view(a,d),version:changed[0].version});
 }catch(e){return send(400,{error:e.message?.startsWith('ID ')||e.message?.includes('tidak valid')||e.message?.includes('wajib')||e.message?.includes('melebihi')||e.message?.includes('Lengkapi')?e.message:'Permintaan gagal. Coba kembali.'})}
}
