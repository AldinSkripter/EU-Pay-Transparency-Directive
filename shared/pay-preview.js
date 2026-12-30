// Same pay period and units for both inputs. Use cents for the threshold comparison.
export function previewGap(women,men){
  const cents=value=>{
    const match=/^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
    return match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):null;
  };
  const f=cents(women),m=cents(men);
  if(f===null||!m)return null;
  const delta=m-f;
  return {womenCents:f,menCents:m,percent:100*delta/m,atLeastFive:Math.abs(delta)*100>=5*m};
}

// Use integer hundredths for the dial, retaining extra precision near 0 and ±5.
export function compactGap(result,locale){
  const delta=result.menCents-result.womenCents;
  const numerator=Math.abs(delta)*10000;
  const divisor=result.menCents;
  const units=Math.floor((numerator+Math.floor(divisor/2))/divisor);
  if(units===0||units===500||numerator%divisor===0)return displayGap(result,locale);
  return '≈ '+(delta<0?'−':'')+(units/100).toLocaleString(locale,{maximumFractionDigits:2});
}

// Round the signed percentage in millionths without rounding the underlying euro amounts.
export function displayGap({womenCents,menCents},locale){
  const numerator=BigInt(menCents-womenCents)*100000000n;
  const divisor=BigInt(menCents);
  const magnitude=numerator<0n?-numerator:numerator;
  const units=(magnitude+divisor/2n)/divisor;
  const format=n=>n.toLocaleString(locale,{maximumFractionDigits:6});
  if(magnitude && !units)return (numerator<0n?'> −':'< ')+format(0.000001);
  if(units===5000000n && magnitude%divisor){
    return (numerator>5000000n*divisor||numerator<0n&&numerator>-5000000n*divisor?'> ':'< ')+format(numerator<0n?-5:5);
  }
  const whole=(units/1000000n).toLocaleString(locale);
  const digits=String(units%1000000n).padStart(6,'0').replace(/0+$/,'');
  return (magnitude%divisor?'≈ ':'')+(numerator<0n?'−':'')+whole+(digits?(locale==='de-DE'?',':'.')+digits:'');
}
