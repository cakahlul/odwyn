// Match explicit HTTPS path prefixes, never hosts or redirects suggested by a message.
function appLink(value){
  if(typeof value!=='string'||value.length>2000||!/^https:\/\/[a-z0-9.-]+\//i.test(value)||/[\\\s?]|%(?:2e|2f|5c|25)|\/\.{1,2}(?:\/|$)/i.test(value))return;
  try{
    const url=new URL(value);
    if(url.href!==value||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)||url.hostname.endsWith('.localhost'))return;
    return url;
  }catch{return;}
}

export function validateReplyApps(apps){
  if(!Array.isArray(apps)||apps.length>20||apps.some(value=>!appLink(value)||!value.endsWith('/')))
    throw Error('Enter up to 20 HTTPS thread prefixes ending in / without queries or credentials.');
  return [...new Set(apps)];
}

export function replyChannel(item,apps){
  if(![item?.recipient,item?.threadUrl,item?.draft,item?.latestMessage].every(value=>typeof value==='string' && value.trim() && value.length<=8000))return;
  if(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(item.recipient+item.threadUrl))return;
  const url=appLink(item.threadUrl);
  if(!url)return;
  if(apps && !apps.some(prefix=>item.threadUrl.startsWith(prefix) && item.threadUrl.length>prefix.length))return;
  if(/^https:\/\/mail\.google\.com\/mail\/u\/\d+\/#(?:inbox|all|sent|important|starred)\/[a-zA-Z0-9_-]+$/.test(item.threadUrl))return 'Gmail';
  if(/^https:\/\/(?:chat\.google\.com\/(?:u\/\d+\/)?|mail\.google\.com\/chat\/u\/\d+\/#)(?:dm|space)\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(item.threadUrl))return 'Google Chat';
  if(apps && !['mail.google.com','chat.google.com'].includes(url.hostname))return url.hostname;
}

export function toneSuggestion(channel,before,after){
  const emoji=/\p{Extended_Pictographic}/u;
  if(emoji.test(before)!==emoji.test(after))
    return emoji.test(after)?`Use occasional emoji in informal ${channel} replies.`:`Avoid emoji in ${channel} replies.`;
  if(before.length>=40 && after.length<=before.length*0.6)return `Keep ${channel} replies brief and direct.`;
  if(before.endsWith('!') && after.endsWith('.'))return `Use a calmer tone in ${channel} replies, with periods instead of exclamation marks.`;
}
