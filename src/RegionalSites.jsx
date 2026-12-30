import {legalLinks} from '../shared/legal-links.js';
import React from 'react';
import './regional-sites.css';

export function LegalLinks({L}) {
  const language=L('de','sl');
  return <nav className="eq-legal-links" aria-label={L('Rechtliches','Pravne informacije')}>
    {legalLinks.map(item=><a key={item.path} href={item.path+'?lang='+language} target="_blank" rel="noopener noreferrer">{L(item.de,item.sl)}</a>)}
  </nav>;
}
