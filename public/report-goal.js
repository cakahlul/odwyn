// Old recordings keep their original steps. Only guided daily percentage reports qualify.
export function reportGoal(description,steps,name=''){
  if(!/\byesterday\b/i.test(description)||!/(?:\b(?:rates?|percentages?)\b|%)/i.test(description+' '+name+' '+steps.map(s=>s.focus||s.prompt||'').join(' ')))return;
  const urls=steps.filter(s=>s.action?.action==='navigate').map(s=>s.action.url);
  const sheet=urls.find(url=>/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+(?:\/edit)?\/?$/.test(url));
  if(!urls[0]||urls[0]===sheet||urls.some(u=>u!==sheet&&u!==urls[0]))return;
  if(sheet&&!/\b(write|update|fill|append|enter|record|save)\b[^.\n]*\b(sheet|spreadsheet|sheets)\b/i.test(description))return;
  const items=description.split(/\n/).slice(1).map(x=>x.trim().replace(/^([-*•]|\d+[.)])\s+/,'')).filter(x=>x&&!/^(then\b|write\b|update\b|fill\b|https?:|please\b)/i.test(x));
  return {start:urls[0],sheet,items};
}
