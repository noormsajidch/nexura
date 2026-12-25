(()=>{'use strict';
// Local raster PDF: canvas preserves browser-supported Unicode fonts; no external service.
const sizes={A4:[595.28,841.89],A3:[841.89,1190.55],letter:[612,792],legal:[612,1008],tabloid:[792,1224]};
function generate({headers,rows,paper='A4',orientation='auto',identity={},stamp='',title='',completedLines=[]}) {
 const dimensions=sizes[paper];if(!dimensions)throw Error('Unsupported paper size');
 const [w,h]=(orientation==='landscape'||(orientation==='auto'&&rows.length!==1&&headers.length>4))?[dimensions[1],dimensions[0]]:dimensions;
 const single=rows.length===1;
 const noteColumn=header=>/\bnotes?\b/i.test(header);
 rows=rows.map(row=>row.map((value,i)=>nxReportDisplay(value,headers[i])));
 if(single){completedLines=headers.map((_,i)=>[undefined,completedLines[0]?.[i]]);rows=headers.map((label,i)=>[label,rows[0][i]]);headers=['Field','Details'];}
 const scale=2,margin=27,usable=w-2*margin,n=Math.max(1,headers.length);
 const weights=headers.map(v=>single?(v==='Field'?1:2.5):/address|note|channel|hierarchy/i.test(v)?2.2:/name|title/i.test(v)?1.5:/phone|whatsapp|code|date|status|amount|premium/i.test(v)?1.1:1);
 const total=weights.reduce((a,b)=>a+b,0),widths=weights.map(v=>usable*v/total),positions=widths.map((_,i)=>margin+widths.slice(0,i).reduce((a,b)=>a+b,0));
 const font=single?11:Math.max(8,Math.min(10.5,usable/n/7)),lh=font*1.26;
 const pages=[];let canvas,ctx,y;
 function wrap(value,width,blank=false){const lines=[];for(const para of String(value==null||String(value).trim()===''?(blank?'':'N/A'):value).split(/\r?\n/)){let line='';for(const word of para.split(/\s+/)){const candidate=line?line+' '+word:word;if(ctx.measureText(candidate).width<=width){line=candidate;continue;}if(line){lines.push(line);line='';}for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>width){lines.push(line);line=ch;}else line+=ch;}}lines.push(line);}return lines;}
 function finish(){ctx.fillStyle='#172a43';ctx.font='9px Arial';ctx.textAlign='center';const footerY=Math.min(h-26,y+13);ctx.fillText('NEXURA+',w/2,footerY);ctx.fillText('Tech That Works Your Way',w/2,footerY+11);ctx.textAlign='right';ctx.fillText(String(pages.length+1),w-margin,footerY+11);ctx.textAlign='left';pages.push(canvas.toDataURL('image/jpeg',.92));}
 function start(){canvas=document.createElement('canvas');canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);ctx=canvas.getContext('2d');ctx.scale(canvas.width/w,canvas.height/h);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.fillStyle='#172a43';ctx.font='bold 13px Arial';let top=margin;for(const line of wrap(identity.office||'NEXURA+',usable)){ctx.fillText(line,margin,top);top+=16;}ctx.font='bold 11px Arial';for(const line of wrap(title||'Report',usable)){ctx.fillText(line,margin,top);top+=16;}ctx.font='9px Arial';for(const line of wrap(nxReportMetadata(identity,stamp),usable)){ctx.fillText(line,margin,top);top+=12;}y=top+5;ctx.font='bold '+font+'px Arial';const cells=headers.map((v,i)=>wrap(v,Math.max(4,widths[i]-6)));const max=Math.max(1,...cells.map(c=>c.length));if(y+max*lh+6>h-margin-30)throw Error('Header too tall; use larger paper or fewer columns');draw(cells,max,true);ctx.font=font+'px Arial';}
 function draw(cells,count,header){const rh=count*lh+6;for(let j=0;j<n;j++){const x=positions[j],cw=widths[j];ctx.fillStyle=header?'#e9f1fb':'#ffffff';ctx.fillRect(x,y,cw,rh);ctx.strokeStyle='#aab7c7';ctx.lineWidth=.5;ctx.strokeRect(x,y,cw,rh);ctx.fillStyle='#172a43';(cells[j]||[]).forEach((line,i)=>{
   const {text,completed}=typeof line==='string'?{text:line}:line;
   const baseline=y+3+font+i*lh;
   ctx.fillText(text,x+3,baseline);
   if(completed){
    ctx.strokeStyle=ctx.fillStyle;
    ctx.beginPath();
    ctx.moveTo(x+3,baseline-font*.3);
    ctx.lineTo(x+3+ctx.measureText(text).width,baseline-font*.3);
    ctx.stroke();
   }
  });}y+=rh;}
 start();for(const [index,row] of rows.entries()){ctx.font=font+'px Arial';const cells=Array.from({length:n},(_,i)=>{
  const width=Math.max(4,widths[i]-6),marks=completedLines[index]?.[i];
  if(!marks?.some(Boolean))return wrap(row[i],width,single?i===1&&noteColumn(row[0]):noteColumn(headers[i]));
  return String(row[i]).split(/\r?\n/).flatMap((line,j)=>wrap(line,width).map(text=>({text,completed:marks[j]})));
 });let offset=0,max=Math.max(...cells.map(c=>c.length),1);while(offset<max){let fit=Math.floor((h-margin-y-6)/lh);if(offset===0&&max>fit&&max*lh+6<h-2*margin-120&&y>margin+100){finish();start();fit=Math.floor((h-margin-y-6)/lh);}if(fit<1){finish();start();fit=Math.floor((h-margin-y-6)/lh);if(fit<1)throw Error('Not enough page space');}const count=Math.min(fit,max-offset);draw(cells.map(c=>c.slice(offset,offset+count)),count,false);offset+=count;if(offset<max){finish();start();}if(pages.length>500)throw Error('Report too large; filter records first');}}finish();
 const enc=new TextEncoder(),parts=[],offsets=[0];let length=0;const push=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);length+=b.length;};const obj=(id,body)=>{offsets[id]=length;push(id+' 0 obj\n');push(body);push('\nendobj\n');};
 push('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 pages.forEach((url,i)=>{const p=3+i*3,im=p+1,st=p+2;obj(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im '+im+' 0 R >> >> /Contents '+st+' 0 R >>');const bytes=Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0));offsets[im]=length;push(im+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+Math.round(w*scale)+' /Height '+Math.round(h*scale)+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');push(bytes);push('\nendstream\nendobj\n');const stream='q '+w+' 0 0 '+h+' 0 0 cm /Im Do Q\n';obj(st,'<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');});
 const xref=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'});
}
window.NexuraReportPDF=Object.freeze({generate});
})();