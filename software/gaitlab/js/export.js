// Export of one or several trials to the researcher's device.
import {zip,xlsx,save} from './files.js';
import {trialFiles,analysis,trialPath,metadata} from './data.js';
import {trialReport,summaryReport,trialSheets,summarySheets,summaryJson,toCsv,plots} from './report.js';
import {validationTable} from './analysis.js';
import {localIso} from './recorder.js';
import {L} from './i18n.js';
export const load=async list=>{const out=[];for(const t of list){out.push({t,x:await analysis(t)});await new Promise(r=>setTimeout(r))}return out};
const stamp=()=>localIso().slice(0,10);
export async function exportTrials(list,kind,name){
  if(!list.length) throw Error(L('לא נבחרו ניסויים.','No trials selected.'));
  const one=list.length===1?list[0]:null,file=name?`GaitLab_${name}_${stamp()}`:one?one.id:`GaitLab_${list.length}_trials_${stamp()}`;
  if(kind==='zip'){
    const files=[];
    for(const t of list) for(const [n,b] of await trialFiles(t)) files.push([`GaitLab_Research/${trialPath(t)}/${n}`,b]);
    const xs=await load(list);
    if(!one) files.push(['GaitLab_Research/Research_Summary/Summary.pdf',await summaryReport(xs)],['GaitLab_Research/Research_Summary/Summary.xlsx',await xlsx(summarySheets(xs))]);
    return save(await zip(files),file+'.zip');
  }
  const xs=await load(list),text=(s,type)=>new Blob([s],{type});
  if(kind==='pdf') return save(one?await trialReport(one,xs[0].x):await summaryReport(xs),file+'.pdf');
  if(kind==='xlsx') return save(await xlsx(one?trialSheets(one,xs[0].x):summarySheets(xs)),file+'.xlsx');
  if(kind==='json') return save(text(one?JSON.stringify(metadata(one,xs[0].x),null,2):summaryJson(xs),'application/json'),file+'.json');
  if(kind==='csv') return save(text(one?validationTable(xs[0].x.a):toCsv(summarySheets(xs)[0].rows),'text/csv'),file+'.csv');
  if(kind==='png'){const files=[];for(const {t,x} of xs) for(const [n,b] of await plots(t,x)) files.push([`${t.id}/${n}`,b]);return save(await zip(files),file+'_plots.zip')}
}
export const KINDS=()=>[['zip',L('ZIP מלא','Full ZIP')],['pdf','PDF'],['xlsx','Excel'],['csv','CSV'],['json','JSON'],['png',L('גרפים PNG','PNG charts')]];
