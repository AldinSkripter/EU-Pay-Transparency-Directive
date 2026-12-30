const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function customerMail(subject,body,section,action,footer=''){
  const text=[body,action&&action.label+'\n'+action.url,footer].filter(Boolean).join('\n\n');
  return {subject,text,html:`<div style="background:#f4f3fa;padding:24px 12px;font:16px/1.6 Arial,sans-serif;color:#252141">
  <div style="max-width:560px;margin:auto;background:white;border-radius:18px;overflow:hidden;border:1px solid #e3dff5">
  <div style="background:#282249;padding:23px 28px;color:white;font-size:23px;font-weight:bold">Equitensa <span style="color:#c6bbff;font-size:13px"> &nbsp; / &nbsp; ${html(section)}</span></div>
  <div style="padding:26px;overflow-wrap:anywhere"><h2 style="margin:0 0 16px;font-size:23px;line-height:1.3">${html(subject)}</h2>${html(body).replaceAll('\n','<br>')}
  ${action?'<p style="margin:26px 0"><a style="display:inline-block;background:#6242d7;color:white;text-decoration:none;padding:12px 20px;border-radius:9px" href="'+html(action.url)+'">'+html(action.label)+' →</a></p>':''}
  <div style="border-top:1px solid #e3dff5;margin-top:24px;padding-top:16px;font-size:13px;color:#625b78">${html(footer).replaceAll('\n','<br>')}</div></div></div></div>`};
}
