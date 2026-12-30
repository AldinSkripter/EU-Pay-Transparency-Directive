import {createApp as server} from '../server/app.js';
import {MemoryControlStore} from '../server/control-store.js';
import {contractSet} from '../server/consent.js';
const legalPages=Object.fromEntries(['DE','AT','SI'].flatMap(c=>['/agb','/datenschutz','/avv'].map(path=>[c+path,{published:{text:'Fixture '+c+path}}])));
export function createApp(options){
 const control=options.control||new MemoryControlStore();
 if(control.state)control.state.legalPages=structuredClone(legalPages);
 return server({...options,control});
}
export function acceptance(country,demo=false){
 return {legalVersion:contractSet({legalPages},country,demo)?.version,legalAccepted:true,signer:'Test User',street:'Street 1',postal:'12345',city:'City'};
}