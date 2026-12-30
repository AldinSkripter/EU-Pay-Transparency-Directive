import React from 'react';

// Wordmarks from each provider's homepage, except Personio (2024 wordmark via Wikimedia Commons).
// Served locally so a page view never calls the providers.
export default function HrLogo({id,name}){
  return <img className={'provider-wordmark provider-'+id}
    src={'/integrations/'+id+(id==='kenjo'?'.png':'.svg')} alt={name} title={name}/>;
}
