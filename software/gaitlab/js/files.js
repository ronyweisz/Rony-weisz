// ZIP, Excel, PDF and hashing without any library. Everything stays in the browser.
const te=new TextEncoder();
const CRC=(()=>{const t=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[i]=c>>>0}return t})();
const SLICE=4*1024*1024;
async function* pieces(blob){for(let p=0;p<blob.size;p+=SLICE) yield new Uint8Array(await blob.slice(p,p+SLICE).arrayBuffer())}
async function crc32(blob){
  let c=0xffffffff;
  for await(const b of pieces(blob)) for(let i=0;i<b.length;i++) c=CRC[(c^b[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
const K=new Uint32Array(64),H0=new Uint32Array(8);
{const primes=[];for(let n=2;primes.length<64;n++) if(primes.every(p=>n%p)) primes.push(n);
 const frac=x=>Math.floor((x-Math.floor(x))*2**32);
 primes.forEach((p,i)=>{K[i]=frac(Math.cbrt(p));if(i<8)H0[i]=frac(Math.sqrt(p))})}
// SHA-256 in pieces, so a long video never has to fit in memory. Returns lower-case hex, like Drive.
export async function sha256(blob,progress){
  const h=H0.slice(),w=new Uint32Array(64),tail=new Uint8Array(((blob.size%64)<56?64:128));
  const block=(b,o)=>{
    for(let i=0;i<16;i++) w[i]=(b[o+i*4]<<24)|(b[o+i*4+1]<<16)|(b[o+i*4+2]<<8)|b[o+i*4+3];
    for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=w[i-16]+((x>>>7|x<<25)^(x>>>18|x<<14)^(x>>>3))+w[i-7]+((y>>>17|y<<15)^(y>>>19|y<<13)^(y>>>10))}
    let [a,c,d,e,f,g,i,j]=h;
    for(let k=0;k<64;k++){
      const t1=(j+((f>>>6|f<<26)^(f>>>11|f<<21)^(f>>>25|f<<7))+((f&g)^(~f&i))+K[k]+w[k])|0,t2=(((a>>>2|a<<30)^(a>>>13|a<<19)^(a>>>22|a<<10))+((a&c)^(a&d)^(c&d)))|0;
      j=i;i=g;g=f;f=(e+t1)|0;e=d;d=c;c=a;a=(t1+t2)|0;
    }
    h[0]+=a;h[1]+=c;h[2]+=d;h[3]+=e;h[4]+=f;h[5]+=g;h[6]+=i;h[7]+=j;
  };
  let done=0;
  for await(const b of pieces(blob)){
    const whole=b.length-b.length%64;
    for(let o=0;o<whole;o+=64) block(b,o);
    if(whole<b.length) tail.set(b.subarray(whole));
    done+=b.length;
    progress?.(done/blob.size);
    if(blob.size>SLICE) await new Promise(r=>setTimeout(r));
  }
  tail[blob.size%64]=0x80;
  const v=new DataView(tail.buffer);
  v.setUint32(tail.length-8,Math.floor(blob.size/2**29));v.setUint32(tail.length-4,(blob.size*8)>>>0);
  for(let o=0;o<tail.length;o+=64) block(tail,o);
  return [...h].map(x=>x.toString(16).padStart(8,'0')).join('');
}

// entries: [[path, blob or string]]. Stored without compression: video does not shrink and nothing needs to fit in memory.
export async function zip(entries){
  const now=new Date(),time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1,date=(now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate();
  const out=[],directory=[];
  let at=0;
  for(let [name,body] of entries){
    if(!(body instanceof Blob)) body=new Blob([body]);
    const n=te.encode(name),crc=await crc32(body);
    if(at+body.size>0xfffffff0) throw Error('ZIP over 4 GB');
    const head=(size,sig)=>{const v=new DataView(new ArrayBuffer(size));v.setUint32(0,sig,true);return v};
    const common=(v,p)=>{v.setUint16(p,20,true);v.setUint16(p+2,0x800,true);v.setUint16(p+6,time,true);v.setUint16(p+8,date,true);v.setUint32(p+10,crc,true);v.setUint32(p+14,body.size,true);v.setUint32(p+18,body.size,true);v.setUint16(p+22,n.length,true)};
    const local=head(30,0x04034b50),central=head(46,0x02014b50);
    common(local,4);central.setUint16(4,20,true);common(central,6);central.setUint32(42,at,true);
    out.push(local.buffer,n,body);
    directory.push(central.buffer,n);
    at+=30+n.length+body.size;
  }
  const size=directory.reduce((s,x)=>s+x.byteLength,0),end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,entries.length,true);end.setUint16(10,entries.length,true);end.setUint32(12,size,true);end.setUint32(16,at,true);
  return new Blob([...out,...directory,end.buffer],{type:'application/zip'});
}
export async function unzip(blob){ // for importing trials; stored and deflated entries
  const tail=new DataView(await blob.slice(Math.max(0,blob.size-66000)).arrayBuffer());
  let p=tail.byteLength-22;
  while(p>=0 && tail.getUint32(p,true)!==0x06054b50) p--;
  if(p<0) throw Error('Not a ZIP file');
  const start=tail.getUint32(p+16,true),count=tail.getUint16(p+10,true);
  const d=new DataView(await blob.slice(start,start+tail.getUint32(p+12,true)).arrayBuffer()),out=[];
  for(let i=0,o=0;i<count;i++){
    const method=d.getUint16(o+10,true),size=d.getUint32(o+20,true),n=d.getUint16(o+28,true),at=d.getUint32(o+42,true);
    const name=new TextDecoder().decode(new Uint8Array(d.buffer,o+46,n));
    o+=46+n+d.getUint16(o+30,true)+d.getUint16(o+32,true);
    if(name.endsWith('/')) continue;
    if(size===0xffffffff) throw Error('ZIP64 is not supported. Extract the ZIP and choose the files.');
    const l=new DataView(await blob.slice(at,at+30).arrayBuffer()),from=at+30+l.getUint16(26,true)+l.getUint16(28,true),raw=blob.slice(from,from+size);
    out.push([name,method===0?raw:await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()]);
  }
  return out;
}

const xml=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const column=i=>i<26?String.fromCharCode(65+i):column(Math.floor(i/26)-1)+column(i%26);
// sheets: [{name, rows: [[...]], rtl}]. The first row is bold and frozen.
export async function xlsx(sheets){
  const sheet=s=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${s.rtl?' rightToLeft="1"':''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${(s.rows[0]||['']).map((h,i)=>`<col min="${i+1}" max="${i+1}" width="${Math.min(60,Math.max(11,String(h).length+3))}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r,y)=>`<row r="${y+1}">${r.map((v,x)=>{
    const ref=column(x)+(y+1),st=y?'':' s="1"';
    return v===null||v===undefined||v===''||Number.isNaN(v)?'':typeof v==='number'?`<c r="${ref}"${st}><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xml(v)}</t></is></c>`}).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/';
  const z=await zip([
    ['[Content_Types].xml',`${head}<Types xmlns="${pkg}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',`${head}<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s,i)=>`<sheet name="${xml(s.name.replace(/[\\/?*[\]:]/g,' ').slice(0,31))}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`${head}<Relationships xmlns="${pkg}relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',`${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,sheet(s)])]);
  return new Blob([z],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
// One A4 page per canvas. Pages are pictures, so Hebrew always looks right.
export async function pdf(canvases,title){
  const parts=[],offsets=[];
  let at=0;
  const add=x=>{const b=typeof x==='string'?te.encode(x):x;parts.push(b);at+=b.byteLength??b.size};
  const object=(n,body,data)=>{offsets[n]=at;add(`${n} 0 obj\n${body}\n`);if(data){add('stream\n');add(data);add('\nendstream\n')}add('endobj\n')};
  const hex=[...title].map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
  add('%PDF-1.4\n%\xe2\xe3\n');
  const n=canvases.length;
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,`<< /Type /Pages /Count ${n} /Kids [${canvases.map((_,i)=>`${4+i*3} 0 R`).join(' ')}] >>`);
  object(3,`<< /Title <feff${hex}> /Producer (GaitLab) >>`);
  for(let i=0;i<n;i++){
    const c=canvases[i],jpg=await new Promise(r=>c.toBlob(r,'image/jpeg',.9)),draw=te.encode('q 595.28 0 0 841.89 0 0 cm /P Do Q'),k=4+i*3;
    object(k,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /P ${k+2} 0 R >> >> /Contents ${k+1} 0 R >>`);
    object(k+1,`<< /Length ${draw.length} >>`,draw);
    object(k+2,`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.size} >>`,jpg);
  }
  const x=at,total=4+n*3;
  add(`xref\n0 ${total}\n0000000000 65535 f \n`+Array.from({length:total-1},(_,i)=>String(offsets[i+1]).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts,{type:'application/pdf'});
}
export function save(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
