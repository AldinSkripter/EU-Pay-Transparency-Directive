import React from 'react';
import {Globe2} from 'lucide-react';
export default function FinanceCountryPicker({country,L}){
  return <span className="finance-country-picker"><Globe2 size={16}/>{country==='DE'?L('Deutschland',''):country}</span>;
}
