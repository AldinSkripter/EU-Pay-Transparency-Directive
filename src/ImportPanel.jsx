import ImportAISuggestions from './ImportAISuggestions';
import {FileLayouts} from './HrConnectors';
import {payImportLimits} from '../shared/pay-import-limits.js';
import {uploadPayFile} from './pay-upload';
import PayUploadProgress from './PayUploadProgress';
import React,{useEffect,useState} from 'react';
import {Upload,Download,ArrowRight} from 'lucide-react';
import {api,Button,ArrowButton,Tag,TextField,CheckField,Notice,download,template,errorText} from './ui';
import {acceptAttribute,textEncodings,formatSummary} from '../shared/import-formats.js';
import ImportAssistant,{serializeFixes} from './ImportAssistant';

import ImportReconciliation from './ImportReconciliation';

const required=['internal_id','gender','job_title','worker_category','base_annual','paid_hours_annual','hours_per_week'];

export default function ImportPanel({L,year,perform,busy,onImported,snapshot,batch,onBatchUsed}) {
  const [csv,setCsv]=useState(''),[file,setFile]=useState(null),[preview,setPreview]=useState(null),[mapping,setMapping]=useState({});
  const [sheet,setSheet]=useState(''),[headerRow,setHeaderRow]=useState(1),[recordPath,setRecordPath]=useState(''),[encoding,setEncoding]=useState(''),[zipEntry,setZipEntry]=useState('');
  const [decimalSeparator,setDecimalSeparator]=useState('.'),[confirmed,setConfirmed]=useState(false),[history,setHistory]=useState([]),[revision,setRevision]=useState(0);
  const [choices,setChoices]=useState(null);
  const [fixes,setFixes]=useState({}),[quality,setQuality]=useState(null),[qualityPending,setQualityPending]=useState(false),[qualityError,setQualityError]=useState(null),[assistantAvailable,setAssistantAvailable]=useState(false),[acknowledged,setAcknowledged]=useState(false);
  useEffect(()=>{setPreview(null);setConfirmed(false);setChoices(null);},[batch?.id]);
  useEffect(()=>{setPreview(null);setConfirmed(false);let current=true;api(`/import/history?year=${year}`).then(r=>{if(current)setHistory(r.batches);}).catch(()=>{if(current)setHistory([]);});return()=>{current=false;};},[year,revision]);
  const invalidate=()=>{setPreview(null);setConfirmed(false);setFixes({});setQuality(null);setQualityError(null);setAcknowledged(false);};
  const fields=[['internal_id',L('Interne ID','Interni ID')],['gender',L('Geschlecht','Spol')],['job_title',L('Tätigkeit','Delovno mesto')],['worker_category',L('Gleichwertige Kategorie','Enakovredna kategorija')],['job_category_kv',L('KV-Stufe (optional)','Stopnja KP (neobvezno)')],['base_annual',L('Jahresgrundvergütung (€)','Letno osnovno plačilo (€)')],['bonuses_annual',L('Jährliche variable Vergütung (€, optional)','Letno variabilno plačilo (€, neobvezno)')],['paid_hours_annual',L('Bezahlte Jahresstunden','Letne plačane ure')],['hours_per_week',L('Wochenstunden','Tedenske ure')]];
  const payload=()=>({...batch?{batchId:batch.id}:file?{file}:{csv},year,sheet:sheet||undefined,headerRow:Number(headerRow),recordPath:recordPath||undefined,zipEntry:zipEntry||undefined,encoding:encoding||undefined});
  const choose=selected=>perform(async()=>{
    if(!selected)return;
    if(selected.size>payImportLimits.uploadBytes)throw new Error('IMPORT_UPLOAD_SIZE');
    const uploaded=await uploadPayFile(selected);setFile(uploaded);setCsv('');setSheet('');setHeaderRow(1);setRecordPath('');setZipEntry('');setChoices(null);invalidate();
  });
  const showPreview=()=>perform(async()=>{
    invalidate();const result=await api('/import/preview',payload());setChoices(result);
    if(result.selectionRequired)return;
    setPreview(result);setMapping(result.mapping||{});setQuality(result.quality||null);setAssistantAvailable(!!result.assistant?.available);
    setDecimalSeparator(result.savedProfile?.decimalSeparator||result.context?.decimalSeparator||'.');
    if(result.sheet)setSheet(result.sheet);if(result.recordPath)setRecordPath(result.recordPath);if(result.zipEntry)setZipEntry(result.zipEntry);
  });
  // Re-check whenever the mapping, the decimal separator or a chosen correction changes.
  useEffect(()=>{
    if(!preview){setQualityPending(false);return;}let current=true;setQualityPending(true);setAcknowledged(false);
    const timer=setTimeout(()=>{api('/import/quality',{...payload(),mapping,decimalSeparator,fixes:serializeFixes(fixes)}).then(r=>{if(current){setQuality(r);setQualityError(null);}}).catch(e=>{if(current)setQualityError(e);}).finally(()=>{if(current)setQualityPending(false);});},250);
    return()=>{current=false;clearTimeout(timer);};
  },[preview,mapping,decimalSeparator,fixes]);
  const fieldLabel=field=>fields.find(([id])=>id===field)?.[1]||field;
  const warnings={REPORTING_PERIOD_NOT_IN_FILE:L('Kein Berichtsjahr in der Datei: Jahresbezug bestätigen.','Datoteka nima leta poročanja: potrdite letno obdobje.'),CURRENCY_NOT_IN_FILE:L('Keine Währung in der Datei: EUR bestätigen.','Datoteka nima valute: potrdite EUR.'),AMBIGUOUS_DECIMAL_FORMAT:L('Uneinheitliche Zahlenformate: Daten vor dem Import korrigieren.','Neenotne oblike števil: pred uvozom popravite podatke.'),PAY_BASIS_REQUIRES_REVIEW:L('Bruttobetrag ist nicht automatisch Jahresgrundvergütung. Bedeutung und Zeitraum prüfen.','Bruto znesek ni samodejno letno osnovno plačilo. Preverite pomen in obdobje.')};
  return <section className="panel import-panel">
    <PayUploadProgress L={L}/>
    <Notice>{L('Mehrere Buchungen pro Person? Nutzen Sie „HR & Monatsabrechnungen“. Dort zählt für das Paket die Zahl der Beschäftigten. Die Anzahl der Buchungszeilen kann höher sein.', 'Več knjižb na zaposlenega? Uporabite kadrovske podatke in mesečne obračune. Omejitev paketa velja za število zaposlenih.', 'Several transactions per employee? Use “HR & monthly payroll”. Your plan limit applies to the employee count. A file can contain more transaction rows.')}</Notice>
    {!batch&&<FileLayouts L={L} headers={preview?.headers} apply={m=>{setMapping(m);setConfirmed(false);setFixes({});setAcknowledged(false);}}/>}
    {snapshot&&<Notice>{L('Ein neuer Import ersetzt den aktuellen Arbeitsdatenstand. Kategorien und Freigaben erneut prüfen. Ein identischer erneuter Import erstellt keinen neuen Datenstand.','Nov uvoz nadomesti trenutne podatke. Ponovno preverite kategorije in potrditve. Enak ponovni uvoz ne ustvari novega podatkovnega posnetka.')}</Notice>}
    <div className="import-intro"><span className="large-icon"><Upload size={27}/></span><div><h3>{L('Gehaltsdaten importieren','Uvoz podatkov o plačah')}</h3><p>{L(`${formatSummary} · bis 1 GB Upload · eine Person je Jahresdatensatz in EUR.`,`${formatSummary} · do 1 GB nalaganja · en letni zapis na zaposlenega v EUR.`,`${formatSummary} · Up to 1 GB per upload · One annual record per employee in EUR.`)}</p></div><Button secondary onClick={()=>download(template,'equitensa-template.csv')}><Download size={16}/>{L('Vorlage','Predloga')}</Button></div>
    {batch?<Notice>{L(`Lieferung per API: ${batch.source} · ${batch.record_count} Datensätze für ${batch.reporting_year}. Prüfen Sie die Zuordnung in der Vorschau und bestätigen Sie den Import.`,`Pošiljka prek API: ${batch.source} · ${batch.record_count} zapisov za ${batch.reporting_year}. Preverite preslikavo v predogledu in potrdite uvoz.`,`API delivery from ${batch.source} · ${batch.record_count} records for ${batch.reporting_year}. Review before importing.`)} <Button secondary disabled={busy} onClick={()=>{onBatchUsed?.();invalidate();setChoices(null);}}>{L('Zurück zum Datei-Upload','Nazaj na nalaganje datoteke')}</Button></Notice>:<label className="upload-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)choose(e.dataTransfer.files?.[0]);}}><Upload size={25}/><strong>{file?.name||L('Datei auswählen oder hier ablegen','Izberite ali spustite datoteko')}</strong><span>{L('Inhalt wird geprüft; der Dateiname bestimmt das Format nicht.','Preveri se vsebina; ime datoteke ne določa oblike.')}</span><input type="file" disabled={busy} accept={acceptAttribute} onChange={e=>{choose(e.target.files?.[0]);e.target.value='';}}/></label>}
    {file&&<Button secondary disabled={busy} onClick={()=>{setFile(null);setChoices(null);invalidate();}}>{L('Datei entfernen','Odstrani datoteko')}</Button>}
    {!file&&!batch&&<TextField disabled={busy} label={L('Oder CSV / TXT einfügen','Ali prilepite CSV / TXT')} value={csv} placeholder={template} onChange={e=>{setCsv(e.target.value);setChoices(null);invalidate();}} spellCheck="false"/>}
    <div className="form-grid"><label className="field"><span>{L('Textkodierung','Kodiranje besedila')}</span><select disabled={busy} value={encoding} onChange={e=>{setEncoding(e.target.value);invalidate();}}><option value="">UTF-8 / BOM</option>{textEncodings.map(e=><option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
    <label className="field"><span>{L('Zeile der Spaltenüberschriften (Excel / Text)','Vrstica z naslovi stolpcev (Excel / besedilo)')}</span><input type="number" disabled={busy} min={1} max={50} value={headerRow} onChange={e=>{setHeaderRow(e.target.value);invalidate();}}/></label></div>
    {!!choices?.sheets?.length&&<label className="field"><span>{L('Excel-Arbeitsblatt','Excelov delovni list')}</span><select disabled={busy} value={sheet} onChange={e=>{setSheet(e.target.value);invalidate();}}><option value="">{L('Arbeitsblatt auswählen','Izberite delovni list')}</option>{choices.sheets.map(s=><option key={s}>{s}</option>)}</select></label>}
    {!!choices?.recordPaths?.length&&<label className="field"><span>{L('XML / JSON: Datensatzpfad','XML / JSON: pot do zapisa')}</span><select disabled={busy} value={recordPath} onChange={e=>{setRecordPath(e.target.value);invalidate();}}><option value="">{L('Datensätze auswählen','Izberite zapise')}</option>{choices.recordPaths.map(p=><option key={p}>{p}</option>)}</select></label>}
    {!!choices?.zipEntries?.length&&<label className="field"><span>{L('Datei im ZIP-Archiv','Datoteka v arhivu ZIP')}</span><select disabled={busy} value={zipEntry} onChange={e=>{setZipEntry(e.target.value);invalidate();}}><option value="">{L('Datei auswählen','Izberite datoteko')}</option>{choices.zipEntries.map(p=><option key={p}>{p}</option>)}</select></label>}
    {choices?.selectionRequired&&<Notice>{L('Bitte Arbeitsblatt, Datei im ZIP oder Datensatzpfad (XML/JSON) wählen und die Vorschau erneut öffnen.','Izberite delovni list, datoteko v ZIP ali pot do zapisov (XML/JSON) in ponovno odprite predogled.')}</Notice>}
    <Button secondary disabled={!batch&&!file&&!csv.trim()} busy={busy} onClick={showPreview}>{L('Vorschau & Spaltenzuordnung','Predogled in preslikava stolpcev')}<ArrowRight size={16}/></Button>
    {preview&&<>
      <div className="panel-title"><h3>{L('Spalten zuordnen','Preslikajte stolpce')}</h3><Tag>{preview.count} · {preview.format.toUpperCase()}</Tag></div>
      {preview.savedProfile&&<Notice tone="success">{L('Gespeicherte Zuordnung geladen','Naložena shranjena preslikava')} · v{preview.savedProfile.version}. {L('Bitte erneut prüfen und bestätigen.','Ponovno preverite in potrdite.')}</Notice>}
      <Notice>{L('Berichtsland der Firma','Država poročanja podjetja')}: <strong>{preview.context?.reportingCountry}</strong> · {year} · EUR. {L('Die Dateisprache ändert das Berichtsland nicht.','Jezik datoteke ne spremeni države poročanja.')}</Notice>
      {preview.context?.warnings?.map(code=><Notice key={code}>{warnings[code]||code}</Notice>)}
      {preview.contextErrors?.map((issue,i)=><Notice tone="error" key={i}>{L('Zeile','Vrstica')} {issue.row} · {issue.column}: {errorText({message:issue.error},L)}</Notice>)}
      <label className="field"><span>{L('Dezimaltrennzeichen für alle Zahlen','Decimalno ločilo za vsa števila')}</span><select disabled={busy} value={decimalSeparator} onChange={e=>{setDecimalSeparator(e.target.value);setConfirmed(false);}}><option value=".">{L('Punkt: 60000.50','Pika: 60000.50')}</option><option value=",">{L('Komma: 60000,50','Vejica: 60000,50')}</option></select></label>
      <div className="mapping-grid">{fields.map(([field,label])=><label className="field" key={field}><span>{label}{required.includes(field)?' *':''}</span><select disabled={busy} value={mapping[field]||''} onChange={e=>{setMapping(m=>({...m,[field]:e.target.value}));setConfirmed(false);}}><option value="">{L('Spalte auswählen','Izberite stolpec')}</option>{preview.headers.map(h=><option key={h}>{h}</option>)}</select></label>)}</div>
      {preview.aiMapping&&<ImportAISuggestions L={L} path="/import/map-ai" body={payload()} busy={busy} label={fieldLabel} apply={({target_field,label})=>{
        if(mapping[target_field]||Object.values(mapping).includes(label))return;
        setMapping({...mapping,[target_field]:label});setConfirmed(false);setFixes({});setAcknowledged(false);
      }}/>}
      {quality?.applied?.verifiedFooter&&<Notice>{L('Summenzeile abgeglichen und entfernt.','','Verified total row removed.')}</Notice>}
      <ImportAssistant L={L} quality={quality} pending={qualityPending} error={qualityError} fixes={fixes} setFixes={f=>{setFixes(f);setConfirmed(false);}} mapping={mapping} setMapping={m=>{setMapping(m);setConfirmed(false);}} decimalSeparator={decimalSeparator} setDecimalSeparator={v=>{setDecimalSeparator(v);setConfirmed(false);}} fieldLabel={fieldLabel} assistantAvailable={assistantAvailable} busy={busy} runAssistant={()=>api('/import/assist',{...payload(),mapping,decimalSeparator,fixes:serializeFixes(fixes),consent:true,language:L('de','sl')})}/>
      {!qualityPending&&!qualityError&&<ImportReconciliation totals={quality?.reconciliation} L={L}/>}
      <h3>{L('Vorschau der ersten 30 Zeilen','Predogled prvih 30 vrstic')}</h3><div className="table-scroll"><table><thead><tr>{preview.headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{preview.rows.map((row,i)=><tr key={i}>{preview.headers.map(h=><td key={h}>{row[h]}</td>)}</tr>)}</tbody></table></div>
      {quality?.summary.warnings>0&&<CheckField disabled={busy} checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}>{L('Ich habe die Hinweise gelesen und importiere die Daten trotzdem.','Opozorila sem prebral in podatke kljub temu uvozim.')}</CheckField>}
      <CheckField disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}>{L('Ich bestätige, dass die Daten zum ausgewählten Arbeitgeber gehören und Zuordnung, EUR, Jahresbeträge und bezahlte Stunden für dieses Berichtsjahr stimmen.','Potrjujem, da podatki pripadajo izbranemu delodajalcu in da so preslikava, EUR, letni zneski ter plačane ure za to leto pravilni.','I confirm the data belongs to the selected employer and the mapping, EUR, annual amounts and paid hours are correct.')}</CheckField>
      <Notice>{L('IDs werden mandantenbezogen pseudonymisiert. Gespeichert werden Datenstand, Datei-Prüfsumme und freigegebene Zuordnung. Die Originaldatei wird nicht gespeichert.','ID-ji se psevdonimizirajo za podjetje. Shranijo se podatkovni posnetek, kontrolna vsota datoteke in potrjena preslikava. Izvirna datoteka se ne shrani.')}</Notice>
      <ArrowButton busy={busy} disabled={!confirmed||!!preview.contextErrors?.length||required.some(f=>!mapping[f])||!quality||qualityPending||!!qualityError||quality.summary.errors>0||(quality.summary.warnings>0&&!acknowledged)} onClick={()=>perform(async()=>{await api('/import',{...payload(),mapping,decimalSeparator,fixes:serializeFixes(fixes),contextConfirmed:confirmed,unmappedPayrollConfirmed:acknowledged});setFile(null);setCsv('');setChoices(null);invalidate();setRevision(v=>v+1);onBatchUsed?.();await onImported();})}>{L(`Daten für ${year} prüfen & importieren`,`Preverite in uvozite podatke za ${year}`,`Review and import ${year} data`)}</ArrowButton>
    </>}
    {history.length>0&&<><h3>{L('Importverlauf','Zgodovina uvozov')}</h3><div className="table-scroll"><table><thead><tr><th>{L('Zeitpunkt','Čas')}</th><th>{L('Format','Oblika')}</th><th>{L('Zuordnung','Preslikava')}</th><th>{L('Datei-Prüfsumme','Kontrolna vsota datoteke')}</th></tr></thead><tbody>{history.map(batch=><tr key={batch.id}><td>{new Date(batch.created_at).toLocaleString()}</td><td>{batch.format}</td><td>v{batch.mapping_version}</td><td title={batch.file_hash}>{batch.file_hash.slice(0,12)}…</td></tr>)}</tbody></table></div></>}
  </section>;
}
