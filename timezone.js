export function validateTimezone(value){
  if(typeof value!=='string'||!value||value.length>100||/^[+-]/.test(value))throw Error('Choose a valid IANA timezone, such as Asia/Jakarta.');
  try{return new Intl.DateTimeFormat('en-US',{timeZone:value}).resolvedOptions().timeZone;}
  catch{throw Error('Choose a valid IANA timezone, such as Asia/Jakarta.');}
}

export function timeContext(timeZone,now=new Date()){
  const local=now && new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'}).format(now);
  return `\nWorkspace timezone: ${timeZone}. ${now ? `Current reference time: ${local}; UTC instant: ${now.toISOString()}.` : 'Each turn supplies a fresh current reference time; use it instead of earlier reference times.'} Use this workspace timezone for relative dates, date-only inputs, time filters, schedules and report timestamps across ALL tools (MCP, connections, browser and terminal), unless the owner explicitly requests another timezone for this task. This setting supersedes timezone guesses in old conversation history or memory. Resolve local date boundaries using the timezone rules for each target date, including daylight saving; do not reuse today's offset for other dates. Convert to UTC ISO strings or Unix timestamps in the units required by each tool schema; preserve the same instant, never relabel an offset. If a tool supports a timezone parameter, pass the requested timezone. State the timezone and exact time range in reports. For 'now', use a fresh clock when necessary; this reference marks task start.`;
}
