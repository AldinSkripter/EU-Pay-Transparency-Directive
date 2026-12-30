export function financeUrl(url){
 if(!url.startsWith('/api/finance/')&&url!=='/api/finance')return url;
 const id=new URLSearchParams(location.search).get('workspace');
 return id?url+(url.includes('?')?'&':'?')+'workspace='+encodeURIComponent(id):url;
}
