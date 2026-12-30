import React from 'react';
import {House} from 'lucide-react';

export default function HomeLink({L,onHome,current=false}){
  return <a className="eq-home-link" href="/?home=1" aria-current={current?'page':undefined} onClick={event=>{
    if(!onHome||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
    event.preventDefault();
    onHome();
  }}><House size={16} aria-hidden="true"/>{L('Startseite','Domov')}</a>;
}
