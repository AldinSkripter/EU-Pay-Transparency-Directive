export const PAY_MARK='MUSTER / DEMO – NICHT RECHTSGÜLTIG';
export const FINANCE_MARK='MUSTER – DEMO';

// Paint last, on every buffered page, including automatic page breaks.
export function watermark(pdf,font,label,pdfa=false){
  const {start,count}=pdf.bufferedPageRange();
  for(let i=start;i<start+count;i++){
    pdf.switchToPage(i);
    const {width,height}=pdf.page;
    pdf.save().translate(width/2,height/2).rotate(-39).font(font).fontSize(48);
    const size=Math.min(48,48*width*1.1/pdf.widthOfString(label));
    // PDF/A-1 forbids transparency. Outline the same mark without masking the text below.
    pdf.fontSize(size);
    if(pdfa)pdf.strokeColor('#a487c6').lineWidth(1.25);
    else pdf.fillColor('#7232a8').fillOpacity(0.27);
    pdf.text(label,-pdf.widthOfString(label)/2,-size/2,{lineBreak:false,stroke:pdfa,fill:!pdfa});
    pdf.restore();
  }
}

export function sampleGuard(req,res,next){
  if(!req.session.company.demoOnly)return next();
  const path=req.path.toLowerCase().replace(/\/$/,'');
  const deny=()=>res.status(403).json({error:'DEMO_SAMPLE_ONLY'});
  if(/^\/(import|pay-imports|payroll|integrations|pay-report-archive|national-report)(\/|$)/.test(path))return deny();
  if(/^\/(reports|evidence|employer-controls)\//.test(path)&&
    (!path.endsWith('/pdf')||req.query.prepared==='true'))return deny();
  if(/^\/(pay-criteria\/document|rights-notice\/document|requests\/[^/]+\/answer)$/.test(path)&&req.body?.format!=='pdf')return deny();
  next();
}
