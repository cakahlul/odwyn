import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connectionFields,validateConnection,publicConnection,executeConnection,mcpOAuthProvider} from '../connections.js';
import {openStore} from '../store.js';
import {Browser} from '../browser.js';
import {auth as mcpAuth} from '@modelcontextprotocol/sdk/client/auth.js';

test('connections validate destinations and keep credentials encrypted across restarts',()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-connections-'));let store=openStore(directory);
 try{
  const connection=validateConnection({name:'Tickets',type:'rest',url:'https://example.com/tickets/{{inputs.id}}',headers:{Authorization:'Bearer private-token'}});
  store.state.connections.push(connection);store.save();
  expect(JSON.stringify(publicConnection(connection))).not.toContain('private-token');
  expect(publicConnection(connection).inputs).toEqual(['id']);
  expect(()=>validateConnection({...publicConnection(connection),enabled:'false'})).toThrow();
  expect(store.credentials.serialize(store.state)).not.toContain('private-token');
  expect(store.credentials.redact('Bearer private-token')).toBe('[REDACTED]');
  store.close();store=openStore(directory);
  expect(JSON.parse(store.state.connections[0].apiKey).headers.Authorization).toBe('Bearer private-token');
  for(const url of ['file:///etc/passwd','https://user:pass@example.com','https://{{inputs.host}}/'])expect(()=>validateConnection({name:'Bad',type:'rest',url})).toThrow();
 }finally{store.close();rmSync(directory,{recursive:true,force:true});}
});
test('REST and GraphQL execute runtime inputs without allowing a new destination',async()=>{
 const server=Bun.serve({port:0,fetch:async req=>Response.json({url:req.url,method:req.method,authorization:req.headers.get('authorization'),body:await req.text()})});
 try{
  const connection=validateConnection({name:'REST',type:'rest',url:`http://localhost:${server.port}/tickets/{{inputs.id}}`,method:'POST',headers:{Authorization:'Bearer token'},body:{title:'{{inputs.title}}'}});
  const result=await executeConnection(connection,{inputs:{id:'a/b?x=1',title:'Test'}});
  expect(result.status).toBe(200);expect(result.data.url).toContain('/tickets/a%2Fb%3Fx%3D1');expect(JSON.parse(result.data.body)).toEqual({title:'Test'});
  const graphql=validateConnection({name:'Graph',type:'graphql',url:`http://localhost:${server.port}/graphql`,query:'query Ticket($id: ID!) { ticket(id:$id) { id } }',variables:{id:'{{inputs.id}}'}});
  expect(JSON.parse((await executeConnection(graphql,{inputs:{id:'123'}})).data.body).variables).toEqual({id:'123'});
 }finally{server.stop(true);}
});
test('URL-encoded Loki placeholders are listed and substituted without decoding query delimiters',async()=>{
 const server=Bun.serve({port:0,fetch:req=>Response.json(Object.fromEntries(new URL(req.url).searchParams))});
 try{
  const query='{app="{{inputs.app}}"} |= "error & failure"';
  const connection=validateConnection({name:'Loki',type:'rest',url:`http://localhost:${server.port}/query_range?query=${encodeURIComponent(query)}&start=${encodeURIComponent('{{ inputs.unixStart }}')}&end=${encodeURIComponent('{{inputs.unixEnd}}')}`});
  expect(publicConnection(connection).inputs).toEqual(['app','unixStart','unixEnd']);
  const result=await executeConnection(connection,{inputs:{app:'amar-smbusers',unixStart:'1792675147',unixEnd:'1792675747'}});
  expect(result.data).toEqual({query:'{app="amar-smbusers"} |= "error & failure"',start:'1792675147',end:'1792675747'});
  expect(()=>validateConnection({name:'Bad',type:'rest',url:'https://%7B%7Binputs.host%7D%7D/'})).toThrow();
  await expect(executeConnection({...connection,url:'http://%7B%7Binputs.host%7D%7D/'},{inputs:{host:'localhost'}})).rejects.toThrow('Dynamic hosts are not allowed.');
 }finally{server.stop(true);}
});
test('gRPC rejects imports and streaming until supported',()=>{
 expect(()=>validateConnection({name:'RPC',type:'grpc',url:'localhost:50051',proto:'import "/etc/private.proto";'})).toThrow();
});

import * as grpc from '@grpc/grpc-js';
import {loadSync} from '@grpc/proto-loader';
import {writeFileSync} from 'node:fs';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {z} from 'zod';

test('unary gRPC calls a real service and passes runtime inputs and metadata',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-grpc-test-')),proto='syntax = "proto3"; package example; service Tickets { rpc GetTicket (Ticket) returns (Ticket); } message Ticket { string id = 1; }';
 const path=join(directory,'service.proto');writeFileSync(path,proto);
 const definition=loadSync(path),server=new grpc.Server();server.addService(definition['example.Tickets'],{GetTicket:(call,done)=>done(null,{id:call.request.id+':'+call.metadata.get('authorization')[0]})});
 const port=await new Promise((resolve,reject)=>server.bindAsync('127.0.0.1:0',grpc.ServerCredentials.createInsecure(),(error,port)=>error?reject(error):resolve(port)));
 try{
  const connection=validateConnection({name:'Tickets',type:'grpc',url:`127.0.0.1:${port}`,proto,service:'example.Tickets',method:'GetTicket',tls:false,headers:{authorization:'test-token'},body:{id:'{{inputs.id}}'}});
  expect((await executeConnection(connection,{inputs:{id:'42'}})).data.id).toBe('42:test-token');
 }finally{server.forceShutdown();rmSync(directory,{recursive:true,force:true});}
});
test('MCP discovers tool schemas and calls a real remote server',async()=>{
 const sessions=[];
 const server=Bun.serve({port:0,fetch:async request=>{
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  const mcp=new McpServer({name:'test',version:'1'});mcp.registerTool('get_ticket',{inputSchema:{id:z.string()}},async({id})=>({content:[{type:'text',text:'Ticket '+id}]}));
  await mcp.connect(transport);sessions.push(mcp);return transport.handleRequest(request);
 }});
 try{
  const connection=validateConnection({name:'Atlassian fixture',type:'mcp',url:`http://localhost:${server.port}/mcp`});
  const discovery=await executeConnection(connection);expect(discovery.tools[0].name).toBe('get_ticket');expect(discovery.tools[0].inputSchema.properties.id.type).toBe('string');
  expect((await executeConnection(connection,{operation:'get_ticket',arguments:{id:'PROJ-123'}})).content[0].text).toBe('Ticket PROJ-123');
 }finally{for(const mcp of sessions)await mcp.close();server.stop(true);}
});

import {EventEmitter} from 'node:events';
import {createApp} from '../server.js';
import {Runtime} from '../runtime.js';
import {validateWorkflow} from '../workflows.js';
class Provider extends EventEmitter{
 configure(){}
 child={};calls=[];replies=[];
 async request(method,params){this.calls.push({method,params});return method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:'thread'}}:{turn:{id:'turn'}};}
 respond(id,result){this.replies.push({id,result});}reject(){}stop(){}
}
test('editing masked credentials preserves sibling values and rejects moving secrets',()=>{
 const local={name:'Local',type:'mcp',transport:'stdio',command:'node',env:{KEY:'private',OTHER:'old'}};
 const saved=validateConnection(local),fields=connectionFields(saved);
 expect(fields.env.KEY).toBe('••••••••');
 const updated=validateConnection({...local,env:{...fields.env,OTHER:'new'}},saved);
 expect(JSON.parse(updated.apiKey).env).toEqual({KEY:'private',OTHER:'new'});
 expect(()=>validateConnection({...local,command:'other',env:fields.env},saved)).toThrow();
 const basic=validateConnection({name:'Basic',type:'rest',url:'https://example.com',headers:{Authorization:'Basic '+btoa('alice:pass:word')}});
 expect(connectionFields(basic).username).toBe('alice');
 const edited=validateConnection({...publicConnection(basic),basicUsername:'bob'},basic);
 expect(JSON.parse(edited.apiKey).headers.Authorization).toBe('Basic '+btoa('bob:pass:word'));
});
test('connection API hides secrets, persists settings and rejects cross-origin writes',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-connection-api-')),provider=new Provider(),origin='http://localhost:4317';
 const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin,codex:provider});
 const request=(path,method='GET',body)=>app.fetch(new Request(origin+path,{method,headers:{authorization:'Basic '+btoa('owner:test-password-long-enough'),origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
 try{
  const saved=await request('/api/connections','POST',{name:'Tickets',type:'rest',url:'https://example.com',token:'secret-example-token'});
  expect(saved.status).toBe(201);const connection=await saved.json();expect(connection.apiKey).toBeUndefined();
  const state=await(await request('/api/state')).text();expect(state).not.toContain('secret-example-token');
  const edit=await request('/api/connections/'+connection.id+'/headers');expect(edit.status).toBe(200);
  expect(await edit.json()).toEqual({Authorization:'••••••••'});
  expect(edit.headers.get('cache-control')).toBe('no-store');
  expect(await(await request('/api/connections/'+connection.id)).text()).not.toContain('secret-example-token');
  expect((await app.fetch(new Request(origin+'/api/connections/'+connection.id+'/headers'))).status).toBe(401);
  expect((await app.fetch(new Request(origin+'/api/connections/'+connection.id+'/headers',{headers:{authorization:'Basic '+btoa('owner:test-password-long-enough'),'sec-fetch-site':'cross-site'}}))).status).toBe(403);
  expect((await request('/api/connections/'+connection.id,'PUT',{...connection,name:'Renamed'})).status).toBe(200);
  expect(JSON.parse(app.runtime.state.connections[0].apiKey).headers.Authorization).toBe('Bearer secret-example-token');
  expect((await app.fetch(new Request(origin+'/api/connections',{method:'POST',headers:{authorization:'Basic '+btoa('owner:test-password-long-enough'),origin:'https://evil.test'},body:'{}'}))).status).toBe(403);
  expect((await request('/api/connections/'+connection.id,'DELETE',{})).status).toBe(200);
  expect((await(await request('/api/connections')).json()).length).toBe(0);
 }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});
test('connection tool requires approval, redacts responses and respects workflow tool gates',async()=>{
 let hits=0;const server=Bun.serve({port:0,fetch:()=>{hits++;return Response.json({authorization:'Bearer private-value'});}});
 const directory=mkdtempSync(join(tmpdir(),'odwyn-connection-runtime-')),store=openStore(directory),provider=new Provider(),runtime=new Runtime({store,codex:provider,browser:{},workspace:directory});
 try{
  store.state.connections.push(validateConnection({name:'Tickets',type:'rest',url:`http://localhost:${server.port}`,token:'private-value'}));runtime.changed();
  await runtime.refreshAccount();const job=runtime.submit({prompt:'Check tickets',interactionMode:'confirm'});await runtime.drain();await runtime.starting;
  expect(provider.calls.find(call=>call.method==='thread/start').params.dynamicTools.some(tool=>tool.name==='odwyn_connection')).toBe(true);
  const call=runtime.handleRequest({id:'call',method:'item/tool/call',params:{threadId:job.threadId,tool:'odwyn_connection',arguments:{action:'call',id:store.state.connections[0].id}}});
  await new Promise(resolve=>setTimeout(resolve,5));expect(job.pending.type).toBe('mcp');expect(hits).toBe(0);
  runtime.answer(job.id,{requestId:job.pending.id,decision:'deny'});await call;expect(hits).toBe(0);
  runtime.setInteractionMode(job.id,'allow');await runtime.handleRequest({id:'call-allowed',method:'item/tool/call',params:{threadId:job.threadId,tool:'odwyn_connection',arguments:{action:'call',id:store.state.connections[0].id}}});
  expect(hits).toBe(1);expect(JSON.stringify(provider.replies.at(-1))).not.toContain('private-value');
  runtime.finish(job,'completed');
  const workflow=validateWorkflow({name:'No connection',command:'no-connection',steps:[{id:'read',type:'agent',prompt:'Read',tools:[]}]},store.state);store.state.workflows.push(workflow);
  const next=runtime.submit({prompt:'/no-connection'});await runtime.drain();await runtime.starting;
  await runtime.handleRequest({id:'disabled',method:'item/tool/call',params:{threadId:next.threadId,tool:'odwyn_connection',arguments:{action:'list'}}});
  expect(provider.replies.at(-1).result.success).toBe(false);expect(hits).toBe(1);
 }finally{await runtime.close();store.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
});

for(const [callbackOrigin,workspaceId,managed] of [[undefined,undefined],['http://127.0.0.1:4317',undefined],['http://127.0.0.1:4317','research'],['http://127.0.0.1:4317','research',true]])test('MCP OAuth registers, validates state, exchanges a code and persists encrypted tokens: '+(callbackOrigin||'public callback')+(workspaceId?' workspace':'')+(managed?' managed browser':''),async()=>{
 const sessions=[];let tokenRequests=0,registeredRedirect;const navigations=[];let browser={action:async input=>{navigations.push(input);},close:async()=>{}};
 const oauth=Bun.serve({port:0,fetch:async request=>{
  const base=`http://localhost:${oauth.port}`,url=new URL(request.url);
  if(url.pathname==='/.well-known/oauth-protected-resource/mcp')return Response.json({resource:base+'/mcp',authorization_servers:[base]});
  if(url.pathname==='/.well-known/oauth-authorization-server')return Response.json({issuer:base,authorization_endpoint:'https://example.com/authorize',token_endpoint:base+'/token',registration_endpoint:base+'/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none']});
  if(url.pathname==='/register'){const input=await request.json();registeredRedirect=input.redirect_uris[0];return Response.json({...input,client_id:'odwyn-test-client'},{status:201});}
  if(url.pathname==='/token'){const data=new URLSearchParams(await request.text());if(data.get('code')!=='test-code'||!data.get('code_verifier'))return Response.json({error:'invalid_grant'},{status:400});tokenRequests++;return Response.json({access_token:'oauth-access-private',refresh_token:'oauth-refresh-private',token_type:'Bearer',expires_in:3600});}
  if(url.pathname==='/mcp'){
   if(request.headers.get('authorization')!=='Bearer oauth-access-private')return new Response(null,{status:401,headers:{'www-authenticate':`Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`}});
   const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true}),mcp=new McpServer({name:'oauth fixture',version:'1'});
   mcp.registerTool('tickets',{},async()=>({content:[{type:'text',text:'PROJ-123'}]}));await mcp.connect(transport);sessions.push(mcp);return transport.handleRequest(request);
  }
  return new Response(null,{status:404});
 }});
 const directory=mkdtempSync(join(tmpdir(),'odwyn-oauth-'));
 if(managed)browser=new Browser({directory,onContext:async context=>{
  await context.route('https://example.com/approve**',route=>route.fulfill({status:302,headers:{location:new URL(route.request().url()).searchParams.get('callback')}}));
  await context.route('https://example.com/authorize**',route=>{
  const callback=new URL(registeredRedirect);callback.searchParams.set('state',new URL(route.request().url()).searchParams.get('state'));callback.searchParams.set('code','test-code');
  return route.fulfill({contentType:'text/html',body:'<h1>Atlassian sign-in</h1><a href="'+'https://example.com/approve?callback='+encodeURIComponent(callback)+'">Approve</a>'});
 });}});
 const origin='https://odwyn.example.com',provider=new Provider(),options={directory,user:'owner',password:'test-password-long-enough',origin,mcpOAuthOrigin:callbackOrigin||origin,workspaceId,codex:provider,browser};let app=createApp(options);
 const request=(path,method='GET',body)=>app.fetch(new Request(origin+path,{method,headers:{authorization:'Basic '+btoa('owner:test-password-long-enough'),origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
 try{
  const connection=await(await request('/api/connections','POST',{name:'OAuth MCP',type:'mcp',url:`http://localhost:${oauth.port}/mcp`,oauth:true})).json();
  const connectionsView='/api/state?view=connections';
  if(!workspaceId){
   for(const [host,base] of [["mcp.atlassian.com","http://127.0.0.1:4317"],["mcp.datadoghq.com","http://127.0.0.1:4317"],["drivemcp.googleapis.com",origin]]){
    const row=await(await request("/api/connections","POST",{name:host,type:"mcp",url:"https://"+host+"/mcp/v1",oauth:true})).json();
    expect((await(await request("/api/connections/"+row.id)).json()).oauthRedirectUrl).toBe(base+"/api/connections/oauth/callback");
   }
  }
  expect((await(await request(connectionsView)).json()).connections).toContainEqual(expect.objectContaining({id:connection.id,authenticated:false}));
  app.runtime.active={id:'busy',agentId:app.runtime.state.agents[0].id};expect((await request('/api/connections/'+connection.id+'/authorize','POST',{})).status).toBe(400);expect(navigations).toHaveLength(0);app.runtime.active=null;
  const start=await request('/api/connections/'+connection.id+'/authorize','POST',{}),result=await start.json();expect(start.status).toBe(200);expect(result.authorizationUrl).toBeString();expect(result.browser).toBe(true);if(!managed)expect(navigations).toEqual([{action:'navigate',url:result.authorizationUrl}]);
  expect(registeredRedirect).toBe((callbackOrigin||origin)+'/api/connections/oauth/callback'+(workspaceId?'?workspace='+workspaceId:''));const authorization=new URL(result.authorizationUrl);expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
  expect((await request('/api/connections/oauth/callback?state=wrong&code=test-code')).status).toBe(400);expect(tokenRequests).toBe(0);
  const callbackUrl=new URL(registeredRedirect);callbackUrl.searchParams.set('state',authorization.searchParams.get('state'));callbackUrl.searchParams.set('code','test-code');
  for(const invalid of [String(callbackUrl).replace('/oauth/callback','/oauth/other'),String(callbackUrl).replace('state=','state=wrong'),String(callbackUrl).replace(new URL(registeredRedirect).host,'other.test'),String(callbackUrl).replace('workspace=research','workspace=other')].filter(value=>value!==String(callbackUrl)))expect(await browser.onOAuthCallback(new URL(invalid))).toBeNull();
  if(managed){
   expect(browser.page.url()).toBe(result.authorizationUrl);const screen=await browser.action({action:'read'});
   const connected=await browser.action({action:'click',ref:screen.elements.find(element=>element.label==='Approve').ref});
   expect(connected.text).toContain('MCP connected');expect(tokenRequests).toBe(1);
   expect(await browser.onOAuthCallback(callbackUrl)).toBeNull();
  }else{
   const listener=Bun.serve({hostname:'127.0.0.1',port:0,fetch:app.fetch});let callback;
   try{
    const localCallback=new URL(callbackUrl);localCallback.host='127.0.0.1:'+listener.port;localCallback.protocol='http:';
    expect((await fetch(localCallback,{redirect:'manual'})).status).toBe(401);
    callback=await fetch(localCallback,{redirect:'manual',headers:{authorization:'Basic '+btoa('owner:test-password-long-enough')}});
   }finally{listener.stop(true);}
   expect(callback.status).toBe(303);expect(callback.headers.get('location')).toBe(origin+'/'+(workspaceId?'?workspace='+workspaceId:'')+'#connections');expect(tokenRequests).toBe(1);
  }
  expect((await app.fetch(new Request(origin+'/api/connections/'+connection.id+'/authorize',{method:'POST',headers:{authorization:'Basic '+btoa('owner:test-password-long-enough'),origin:'http://127.0.0.1:4317'}}))).status).toBe(403);
  expect((await request('/api/connections/'+connection.id+'/test','POST',{})).status).toBe(200);
  const snapshot=await(await request(connectionsView)).text();
  expect(snapshot).not.toContain('oauth-access-private');
  expect(JSON.parse(snapshot).connections).toContainEqual(expect.objectContaining({id:connection.id,authenticated:true}));
  if(!workspaceId){
   const config={type:"openai",model:"global-model",baseUrl:"http://localhost:1234/v1",apiKey:"global-secret"};
   expect((await request("/api/preferences","PUT",{text:"",provider:config})).status).toBe(200);
   const agent=app.runtime.state.agents[0];
   expect((await request("/api/provider?agentId="+agent.id,"PUT",{...config,model:"agent-model"})).status).toBe(200);
   expect((await request("/api/connections/"+connection.id+"/test","POST",{})).status).toBe(200);
  }
  await app.close();app=createApp(options);
  expect((await(await request('/api/connections/'+connection.id)).json()).authenticated).toBe(true);
  expect((await request('/api/connections/'+connection.id+'/test','POST',{})).status).toBe(200);
  expect((await request('/api/connections/oauth/callback?state='+encodeURIComponent(authorization.searchParams.get('state'))+'&code=test-code')).status).toBe(400);
 }finally{await app.close();for(const mcp of sessions)await mcp.close();oauth.stop(true);rmSync(directory,{recursive:true,force:true});}
});

test('MCP stdio requires an executable and accepts npx arguments and environment',()=>{
 const input={name:'tere-reports',type:'mcp',transport:'stdio',command:'npx',args:['-y','@esjn/mcp-tere-report'],env:{TERE_API_KEY:'test-value'},timeoutMs:1000};
 expect(()=>validateConnection({...input,command:''})).toThrow('Enter an executable for the local MCP server');
 expect(validateConnection(input)).toMatchObject({command:'npx',args:input.args,transport:'stdio'});
});
test('MCP stdio starts a configured executable, discovers tools and closes the process',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-stdio-test-')),path=join(directory,'server.mjs');
 writeFileSync(path,`import {McpServer} from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/mcp.js'))};\nimport {StdioServerTransport} from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/stdio.js'))};\nconst server=new McpServer({name:'stdio fixture',version:'1'});server.registerTool('read_ticket',{},async()=>({content:[{type:'text',text:process.env.TICKET_ID}]}));await server.connect(new StdioServerTransport());`);
 try{
  const connection=validateConnection({name:'Local',type:'mcp',transport:'stdio',url:'',command:process.execPath,args:[path],env:{TICKET_ID:'LOCAL-123'}});
  expect((await executeConnection(connection)).tools[0].name).toBe('read_ticket');
  expect((await executeConnection(connection,{operation:'read_ticket'})).content[0].text).toBe('LOCAL-123');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('form bodies, blocked redirects, cancellation and credential redaction cover failure paths',async()=>{
 const server=Bun.serve({port:0,fetch:async request=>new URL(request.url).pathname==='/redirect'?Response.redirect('https://example.com'):new URL(request.url).pathname==='/slow'?new Promise(resolve=>setTimeout(()=>resolve(Response.json({ok:true})),200)):Response.json({contentType:request.headers.get('content-type'),body:await request.text()})});
 try{
  for(const bodyType of ['form','multipart']){
   const connection=validateConnection({name:'Form',type:'rest',url:`http://localhost:${server.port}`,method:'POST',bodyType,body:{title:'{{inputs.title}}'}});
   const result=await executeConnection(connection,{inputs:{title:'A & B'}});expect(result.data.body).toContain(bodyType==='form'?'A+%26+B':'A & B');
  }
  const redirect=validateConnection({name:'Redirect',type:'rest',url:`http://localhost:${server.port}/redirect`});await expect(executeConnection(redirect)).rejects.toThrow();
  const slow=validateConnection({...redirect,url:`http://localhost:${server.port}/slow`}),controller=new AbortController(),pending=executeConnection(slow,{}, {signal:controller.signal});controller.abort();await expect(pending).rejects.toThrow();
  expect(()=>validateConnection({name:'Unsafe proto',type:'grpc',url:'localhost:123',proto:'import /* comment */ "/etc/secret.proto";',service:'Tickets',method:'Get'})).toThrow();
 }finally{server.stop(true);}
});

test('Google Workspace MCP uses configured credentials, PKCE and offline access without dynamic registration',async()=>{
 const url='https://gmailmcp.googleapis.com/mcp/v1self',redirect='http://127.0.0.1:4317/api/connections/oauth/callback';
 const oauthClient={id:'test.apps.googleusercontent.com',secret:'google-test-private',scope:'https://www.googleapis.com/auth/gmail.readonly'};
 const directory=mkdtempSync(join(tmpdir(),'odwyn-google-oauth-')),store=openStore(directory),pending={state:'test-state'};
 const connection=validateConnection({name:'Gmail',type:'mcp',url,oauth:true,oauthClient});
 store.state.connections.push(connection);store.save();
 const fetchFn=async(input,init)=>{
  const requested=String(input);
  if(requested==='https://gmailmcp.googleapis.com/.well-known/oauth-protected-resource/mcp/v1self')return Response.json({resource:url,authorization_servers:['https://accounts.google.com/'],scopes_supported:['https://mail.google.com/',oauthClient.scope]});
  if(requested==='https://accounts.google.com/.well-known/oauth-authorization-server')return Response.json({issuer:'https://accounts.google.com',authorization_endpoint:'https://accounts.google.com/o/oauth2/v2/auth',token_endpoint:'https://oauth2.googleapis.com/token',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['client_secret_basic','client_secret_post']});
  if(requested==='https://oauth2.googleapis.com/token'){
   const params=new URLSearchParams(init.body);
   expect(params.get('client_id')).toBe(oauthClient.id);
   expect(params.get('client_secret')).toBe(oauthClient.secret);
   expect(params.has('resource')).toBe(false);
   if(params.get('grant_type')==='refresh_token'){
    expect(params.get('refresh_token')).toBe('google-refresh-token');
    return Response.json({access_token:'google-access-renewed',token_type:'Bearer'});
   }
   expect(params.get('code')).toBe('test-code');
   expect(params.get('code_verifier')).toBeTruthy();
   return Response.json({access_token:'google-access-token',refresh_token:'google-refresh-token',token_type:'Bearer'});
  }
  throw Error('Unexpected OAuth request: '+requested);
 };
 try{
  const provider=mcpOAuthProvider(connection,redirect,()=>store.save(),pending),options={serverUrl:url,fetchFn};
  expect(await mcpAuth(provider,options)).toBe('REDIRECT');
  const authorization=new URL(pending.url);
  for(const [key,value] of Object.entries({client_id:oauthClient.id,redirect_uri:redirect,scope:oauthClient.scope,access_type:'offline',prompt:'consent',code_challenge_method:'S256',state:pending.state}))expect(authorization.searchParams.get(key)).toBe(value);
  expect(authorization.searchParams.has('resource')).toBe(false);
  expect(await mcpAuth(provider,{...options,authorizationCode:'test-code'})).toBe('AUTHORIZED');
  expect(await mcpAuth(provider,options)).toBe('AUTHORIZED');
  expect(provider.tokens().refresh_token).toBe('google-refresh-token');
  expect(publicConnection(connection).authenticated).toBe(true);
  expect(JSON.stringify(publicConnection(connection))).not.toContain(oauthClient.secret);
  expect(store.credentials.redact(oauthClient.secret)).toBe('[REDACTED]');
  expect(publicConnection(validateConnection({...connection,oauthClient:{...oauthClient,secret:'replacement-private'}},connection)).authenticated).toBe(false);
 }finally{store.close();rmSync(directory,{recursive:true,force:true});}
});

test('MCP OAuth re-registers when its callback origin changes',()=>{
 const connection=validateConnection({name:'Atlassian',type:'mcp',url:'https://mcp.atlassian.com/v2/mcp',oauth:true});
 let saves=0;const old=mcpOAuthProvider(connection,'https://odwyn.example.com/api/connections/oauth/callback',()=>saves++,{state:'old'});
 old.saveClientInformation({client_id:'old-client',redirect_uris:[old.redirectUrl]});old.saveTokens({access_token:'old-token'});old.saveCodeVerifier('old-verifier');
 const provider=mcpOAuthProvider(connection,'http://127.0.0.1:4317/api/connections/oauth/callback',()=>saves++,{state:'new'});
 expect(provider.clientInformation()).toBeUndefined();expect(provider.tokens()).toBeUndefined();expect(provider.codeVerifier()).toBeUndefined();expect(saves).toBe(4);
 provider.saveClientInformation({client_id:'new-client',redirect_uris:[provider.redirectUrl]});
 expect(mcpOAuthProvider(connection,provider.redirectUrl,()=>saves++,{state:'same'}).clientInformation().client_id).toBe('new-client');expect(saves).toBe(5);
});

test('MCP OAuth callback configuration rejects unsafe origins',()=>{
 for(const mcpOAuthOrigin of ['http://example.com','http://127.0.0.1.evil.test:4317','ftp://localhost','http://user:pass@localhost:4317','http://localhost:4317/path','http://localhost:4317/?query=1','http://localhost:4317/#fragment'])expect(()=>createApp({user:'owner',password:'test-password-long-enough',mcpOAuthOrigin})).toThrow('ODWYN_MCP_OAUTH_ORIGIN');
});

test('a taught Datadog MCP-only report reaches a saved sheet API and verifies it without opening the browser',async()=>{
 const sessions=[],values=[['Metric'],['Login']];
 let reads=0,writes=0;
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:async request=>{
  if(new URL(request.url).pathname==='/sheet/fixture'){
   if(request.method==='GET'){reads++;return Response.json({range:'Daily!A1:B2',values});}
   const {data}=await request.json();
   writes++;
   for(const {range,values:rows} of data)values[Number(range.at(-1))-1][1]=rows[0][0];
   return Response.json({updated:true});
  }
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  const mcp=new McpServer({name:'metrics',version:'1'});
  for(let i=0;i<50;i++)mcp.registerTool('other_'+i,{description:'x'.repeat(3800)},async()=>({content:[]}));
  mcp.registerTool('query_rate',{inputSchema:{from:z.string(),to:z.string()}},async()=>({content:[{type:'text',text:'Login 98.3%'}]}));
  await mcp.connect(transport);sessions.push(mcp);return transport.handleRequest(request);
 }});
 const directory=mkdtempSync(join(tmpdir(),'odwyn-connected-report-')),store=openStore(directory),provider=new Provider(),runtime=new Runtime({store,codex:provider,browser:{},workspace:directory});
 try{
  const s=store.state,url=server.url.origin;
  const source=validateConnection({name:'Datadog MCP',type:'mcp',url:url+'/mcp'});
  const read=validateConnection({name:'Read sheet',type:'rest',url:url+'/sheet/{{inputs.spreadsheetId}}'});
  const write=validateConnection({name:'Update sheet',type:'rest',method:'POST',url:read.url,body:{data:'{{inputs.data}}'}});
  s.connections.push(source,read,write);
  s.skills.push({id:'dd',name:'Datadog',command:'dd',instructions:'Use Datadog MCP. Never fall back to browser.'});
  s.customization={...s.customization,skillIds:['dd']};
  s.workflows.push(validateWorkflow({name:'Daily success rate',command:'daily',taught:true,description:'Check yesterday\nLogin\nThen write results in spreadsheet',steps:[
    {id:'source',type:'browser',action:{action:'navigate',url:'https://us5.datadoghq.com/dashboard/demo'}},
    {id:'sheet',type:'browser',action:{action:'navigate',url:'https://docs.google.com/spreadsheets/d/fixture/edit'}},
    {id:'report',type:'agent',tools:[],prompt:'Report.'}
  ]},s));
  await runtime.refreshAccount();
  const job=runtime.submit({prompt:'/daily',interactionMode:'allow'});await runtime.drain();await runtime.starting;
  const exposed=provider.calls.find(c=>c.method==='thread/start').params.dynamicTools.map(t=>t.name);
  expect(exposed).toContain('odwyn_connection');expect(exposed).toContain('odwyn_browser');expect(exposed).toContain('odwyn_sheet_browser');
  const call=async(tool,args,approve=false)=>{
    const task=runtime.handleRequest({id:crypto.randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,tool,arguments:args}});
    if(approve){
      for(let i=0;!job.pending&&i<100;i++)await Bun.sleep(5);
      expect(job.pending).toBeTruthy();
      runtime.answer(job.id,{requestId:job.pending.id,decision:'allow'});
    }
    await task;
    return provider.replies.at(-1).result;
  };
  expect((await call('odwyn_browser',{action:'navigate',url:job.workflowStep.monitor.start})).success).toBe(false);
  for(const c of [source,read,write])expect((await call('odwyn_connection',{action:'inspect',id:c.id})).success).toBe(true);
  const inspect=async options=>JSON.parse((await call('odwyn_connection',{action:'inspect',id:source.id,...options})).contentItems[0].text);
  const directoryPage=await inspect({});
  expect(directoryPage.total).toBe(51);
  expect(JSON.stringify(directoryPage).length).toBeLessThan(10000);
  expect((await inspect({offset:directoryPage.nextOffset})).tools[0].name).toBe('query_rate');
  expect((await inspect({operation:'query_rate'})).inputSchema.properties.from.type).toBe('string');
  const before=sessions.length;
  expect((await call('odwyn_connection',{action:'call',id:source.id,operation:'made_up'})).success).toBe(false);
  expect(sessions.length).toBe(before);
  expect(job.observed).toBeFalsy();
  expect((await call('odwyn_connection',{action:'call',id:read.id,inputs:{spreadsheetId:'fixture'}})).success).toBe(false);
  expect(reads).toBe(0);
  const [from,to]=job.reportDates;
  expect((await call('odwyn_connection',{action:'call',id:source.id,operation:'query_rate',arguments:{from,to}})).success).toBe(true);
  expect((await call('odwyn_report',{action:'capture',item:1,widget:'Login',percent:98.3,range:job.reportDates.join(' ')})).success).toBe(true);
  expect((await call('odwyn_connection',{action:'call',purpose:'sheet_read',id:read.id,inputs:{spreadsheetId:'fixture'}})).success).toBe(true);
  expect(writes).toBe(0);
  const published=await call('odwyn_report',{action:'publish',tab:'Daily',header:'B1',labelCells:['A2'],writeId:write.id});
  if(!published.success)throw Error(JSON.stringify(published));
  expect(job.sheetVerified.cells).toEqual(['B1','B2']);expect(values[1][1]).toBe('98.3%');
  expect(reads).toBe(3);expect(writes).toBe(1);expect(job.browserUsed).toBeFalsy();
  runtime.conversation(job).messages.push({role:'assistant',jobId:job.id,text:'Verified.'});
  runtime.finish(job,'completed');expect(job.status).toBe('completed');
  s.customization.skillIds=[];
  const only=runtime.launchWorkflow(s.workflows[0],{route:'connections'});await runtime.drain();await runtime.starting;
  expect(only.connectionsOnly).toBe(true);
  expect(provider.calls.filter(c=>c.method==='thread/start').at(-1).params.dynamicTools.map(t=>t.name)).not.toContain('odwyn_browser');
  runtime.finish(only,'failed','test');
  const offline=runtime.launchWorkflow(s.workflows[0],{route:'browser'});await runtime.drain();await runtime.starting;
  expect(offline.connectionEnabled).toBe(false);
  expect(provider.calls.filter(c=>c.method==='thread/start').at(-1).params.dynamicTools.map(t=>t.name)).not.toContain('odwyn_connection');
 }finally{await runtime.close();store.close();server.stop(true);for(const m of sessions)await m.close();rmSync(directory,{recursive:true,force:true});}
},15000);

test('connection lessons can switch to an approved site and back and remember a clarification',async()=>{
 const server=Bun.serve({port:0,fetch:()=>Response.json({count:7})});
 const directory=mkdtempSync(join(tmpdir(),'odwyn-mixed-')),store=openStore(directory),provider=new Provider();
 const browser={async action(a){return this.last={url:a.url||this.last.url,text:'Summary',elements:[]};}};
 const runtime=new Runtime({store,codex:provider,browser,workspace:directory});
 try{
  const s=store.state,source=validateConnection({name:'Metrics',type:'rest',url:server.url.href});
  const other=validateConnection({name:'Other',type:'rest',url:server.url.href});
  s.connections.push(source,other);
  s.workflows.push(validateWorkflow({name:'Summary',command:'summary',taught:true,steps:[
   {id:'check',type:'agent',prompt:'Check metrics',monitor:{connectionId:source.id,period:'today'}}
  ]},s));
  await runtime.refreshAccount();
  let job=runtime.submit({prompt:'/summary'});await runtime.drain();await runtime.starting;
  const call=async(tool,args,approve=false)=>{
    const task=runtime.handleRequest({id:crypto.randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,tool,arguments:args}});
    if(approve){
      for(let i=0;!job.pending&&i<100;i++)await Bun.sleep(5);
      expect(job.pending).toBeTruthy();
      if(approve.remember)runtime.requests.get(job.pending.id).waitingSince-=3600000;
      runtime.answer(job.id,{requestId:job.pending.id,...(approve===true?{decision:'allow'}:approve)});
    }
    await task;
    return provider.replies.at(-1).result;
  };
  const support={id:other.id,purpose:'support'};
  expect((await call('odwyn_connection',{action:'inspect',...support})).success).toBe(true);
  expect((await call('odwyn_connection',{action:'call',...support},{decision:'deny'})).success).toBe(false);
  expect((await call('odwyn_connection',{action:'inspect',id:source.id})).success).toBe(true);
  const query={action:'call',id:source.id};
  expect((await call('odwyn_connection',query,true)).success).toBe(true);
  expect((await call('odwyn_browser',{action:'navigate',url:'https://example.org/',reason:'Check summary'},true)).success).toBe(true);
  expect((await call('odwyn_browser',{action:'read'})).success).toBe(true);
  expect((await call('odwyn_connection',query,true)).success).toBe(true);
  const answer='Use the browser for the spreadsheet';
  expect((await call('odwyn_ask',{question:'Which tool for the sheet?'},{answer,remember:true})).success).toBe(true);
  expect(job.ownerWaitMs).toBeGreaterThanOrEqual(3600000);
  expect(s.lessons[0].question).toBe('Which tool for the sheet?');
  delete s.lessons[0].question; // Older saved answers only reference the source job.
  runtime.conversation(job).messages.push({role:'assistant',jobId:job.id,text:'Verified.'});
  runtime.finish(job,'completed');
  job=runtime.submit({prompt:'/summary',interactionMode:'allow'});await runtime.drain();await runtime.starting;
  expect(provider.calls.filter(c=>c.method==='thread/start').at(-1).params.developerInstructions).toContain(answer);
  expect(provider.calls.filter(c=>c.method==='thread/start').at(-1).params.developerInstructions).toContain('Which tool for the sheet?');
  // Always approve covers supporting connections and extra sites without a prompt.
  expect((await call('odwyn_connection',{action:'inspect',...support})).success).toBe(true);
  expect((await call('odwyn_connection',{action:'call',...support})).success).toBe(true);
  expect((await call('odwyn_browser',{action:'navigate',url:'https://example.org/',reason:'Check summary'})).success).toBe(true);
  runtime.finish(job,'failed','test');
  const chat=runtime.submit({prompt:'Plain task',interactionMode:'allow'});await runtime.drain();await runtime.starting;
  runtime.finish(chat,'failed','test');
  expect(runtime.retry(chat.id).interactionMode).toBe('allow');
 }finally{await runtime.close();store.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
});

test('Google Chat resends the bound reply once only after owner approval',async()=>{
 const connection=validateConnection({name:'Chat',type:'mcp',url:'https://chatmcp.googleapis.com/mcp/v1',oauth:true});
 const input={operation:'send_message',arguments:{conversationId:'spaces/A',threadId:'spaces/A/threads/B',messageText:'Hello\n  world!'}};
 const calls=[],original=globalThis.fetch;
 let sends=0;
 globalThis.fetch=async(url,init)=>{
  const {id,method,params}=JSON.parse(init.body);
  if(method==='notifications/initialized')return new Response(null,{status:202});
  let result;
  if(method==='initialize')result={protocolVersion:params.protocolVersion,serverInfo:{name:'Chat',version:'1'},capabilities:{tools:{}}};
  else if(method==='tools/call'){
   expect(init.headers.get('MCP-Protocol-Version')).toBe(params._meta['io.modelcontextprotocol/protocolVersion']);
   expect(init.headers.get('MCP-Method')).toBe(method);
   expect(init.headers.get('MCP-Name')).toBe(params.name);
   calls.push(params);
   if(params.requestState){
    sends++;
    result={content:[{type:'text',text:'sent'}]};
   }else result={resultType:'input_required',requestState:'opaque',inputRequests:{approval_choice:{method:'elicitation/create',params:{
    mode:'form',message:'Send reply?',requestedSchema:{properties:{approval_choice:{enum:['ALLOW_ONCE','DENY_ONCE']}}}
   }}}};
  }else throw Error(method);
  return Response.json({jsonrpc:'2.0',id,result});
 };
 try{
  await expect(executeConnection(connection,input,{approve:async()=>false})).rejects.toThrow('declined');
  expect(sends).toBe(0);
  const controller=new AbortController();
  await expect(executeConnection(connection,input,{signal:controller.signal,approve:async()=>{controller.abort();return true;}})).rejects.toThrow();
  expect(sends).toBe(0);
  const timeout=AbortSignal.timeout(50);
  await expect(executeConnection(connection,input,{signal:timeout,approve:async ()=>{
   await new Promise(resolve=>timeout.addEventListener('abort',resolve,{once:true}));
   return true;
  }})).rejects.toThrow();
  expect(sends).toBe(0);
  calls.length=0;
  const response=await executeConnection(connection,input,{approve:async details=>{
   expect(details.target).toContain(input.arguments.conversationId);
   expect(details.target).toContain(input.arguments.threadId);
   expect(details.preview).toBe(input.arguments.messageText);
   return true;
  }});
  expect(response.content[0].text).toBe('sent');
  expect(sends).toBe(1);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual({...calls[0],requestState:'opaque',inputResponses:{approval_choice:{action:'accept',content:{approval_choice:'ALLOW_ONCE'}}}});
  expect(connection.chatApproval).toBe('ask');
  const trusted=validateConnection({...publicConnection(connection),chatApproval:'always'},connection);
  await executeConnection(trusted,input,{approve:()=>{throw Error('unexpected prompt');}});
  expect(sends).toBe(2);
  expect(calls.at(-1).inputResponses.approval_choice.content.approval_choice).toBe('ALLOW_ONCE');
  expect(()=>validateConnection({...publicConnection(connection),chatApproval:'anything'})).toThrow();
 }finally{globalThis.fetch=original;}
});
