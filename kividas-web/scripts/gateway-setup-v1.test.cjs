const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/gateway-setup-v1/core.js','utf8'),context);
const K=context.Kivi;
const key='sk-kiv-desktop-'+'A'.repeat(43),id='00000000-0000-4000-8000-000000000001';
const paths={desktop:'/d',cli:'/c/settings.json',mcp:'/c/.claude.json'};
function memory(seed={}){const files={...seed};let fail;return {files,read:p=>Object.hasOwn(files,p)?files[p]:null,write:(p,x)=>{if(p===fail){fail=null;throw Error('injected');}files[p]=x;},remove:p=>delete files[p],list:p=>Object.keys(files).filter(x=>x.startsWith(p+'/')).map(x=>x.slice(p.length+1)),uuid:()=>id,fail:p=>{fail=p;}};}
let cases=0;
// Exercise the same Mac preflight that runs before configuration is written.
{
 const task={terminationStatus:0};
 let reply='{"result":{"serverInfo":{"name":"kividas-usage"}}}\n200';
 const $=Object.assign(text=>({dataUsingEncoding:()=>text}),{
  NSFileManager:{},NSTask:{alloc:{init:task}},
  NSPipe:{get pipe(){return {fileHandleForWriting:{writeData(){}},fileHandleForReading:{}};}},
  NSString:{alloc:{initWithDataEncoding:()=>reply}}
 });
 const mac=vm.createContext({$,ObjC:{import(){},unwrap:x=>x}});
 vm.runInContext(fs.readFileSync(__dirname+'/gateway-setup-v1/mac.js','utf8'),mac);
 assert.equal(mac.checkMcpKey(key),true);
 assert.equal(task.launchPath,'/usr/bin/curl');
 assert.deepEqual(Array.from(task.arguments).filter(arg=>arg.startsWith('--tls')),['--tlsv1.2']);
 assert.equal(task.arguments[0],'--disable');
 assert.equal(task.arguments[task.arguments.indexOf('--proto')+1],'=https');
 assert.ok(!task.arguments.some(arg=>arg==='-k'||arg==='--insecure'||arg.includes(key)));cases++;
 reply='{}\n401';assert.equal(mac.checkMcpKey(key),false);cases++;
 task.terminationStatus=4;assert.throws(()=>mac.checkMcpKey(key),/curl 4/);cases++;
}
for(const target of ['desktop','cli','both']){
 const old=JSON.stringify({promptCacheTtl:'5m',env:{KEEP:'value',ANTHROPIC_AUTH_TOKEN:'another-provider',CLAUDE_CODE_PROMPT_CACHE_TTL:'5m',FORCE_PROMPT_CACHING_5M:'1',CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL:'5m'},permissions:{allow:['Read']}});
 const f=memory({[paths.cli]:old});const plan=K.plan(f,paths,target,{key,id});
 K.commit(f,plan,'/backup');
 const shared=JSON.parse(f.files[paths.cli]);assert.equal(shared.promptCacheTtl,'1h');assert.equal(shared.env.CLAUDE_CODE_PROMPT_CACHE_TTL,'1h');assert.equal(shared.env.FORCE_PROMPT_CACHING_5M,'0');assert.equal(shared.env.CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL,'');assert.equal(shared.subagentPromptCacheTtl,undefined);assert.equal(shared.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL,undefined);assert.equal(shared.env.KEEP,'value');assert.deepEqual(shared.permissions,{allow:['Read']});
 assert.equal(shared.skipWebFetchPreflight,true);assert.equal(shared.env.OTEL_RESOURCE_INCLUDE_HOST,'0');assert.equal(shared.env.OTEL_SDK_DISABLED,'true');assert.equal(shared.env.CLAUDE_CODE_MODEL_CATALOG,'off');assert.equal(shared.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC,'1');
 if(target!=='cli'){const p=JSON.parse(f.files['/d/'+id+'.json']);assert.equal(p.toolSearchEnabled,true);assert.equal(p.inferenceGatewayAuthScheme,'bearer');assert.equal(p.inferenceCustomHeaders['X-Kividas-Config-Version'],'v1.3');}
 if(target==='desktop')assert.equal(shared.env.ANTHROPIC_AUTH_TOKEN,'another-provider');
 else assert.equal(shared.env._CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL,'1');
 assert.equal(K.plan(f,paths,target,{key,id}).length,0);
 K.restore(f,'/backup',paths);assert.equal(f.files[paths.cli],old);assert(!f.files['/d/_meta.json']);assert(!f.files[paths.mcp]);cases++;
}
{
 // Upgrade an existing v1 installation using its original credentials.
 // Repeated V1.3 configuration preserves identity, proxy and user settings.
 const desktop={inferenceProvider:'gateway',inferenceGatewayBaseUrl:'https://ai.kividas.com/api',
  inferenceGatewayApiKey:key,inferenceCustomHeaders:{'X-Kividas-Device-ID':id,'X-Kividas-Config-Version':'v1'},modelDiscoveryEnabled:true,
  telemetry:{disableEssential:false,disableNonessential:false,disableNonessentialServices:false},
  autoUpdate:{disabled:false},otlpEndpoint:'https://collector.invalid',builtinBrowserEnabled:true,claudeInChromeEnabled:false};
 const cli={env:{ANTHROPIC_BASE_URL:'https://ai.kividas.com/api',ANTHROPIC_AUTH_TOKEN:key,OTEL_RESOURCE_INCLUDE_HOST:'1',
  HTTPS_PROXY:'http://local-proxy',FORCE_AUTOUPDATE_PLUGINS:'1'},permissions:{ask:['WebFetch']},hooks:{Stop:[]}};
 const before={['/d/_meta.json']:JSON.stringify({appliedId:id,entries:[{id,name:'Kividas'}]}),
  ['/d/'+id+'.json']:JSON.stringify(desktop),[paths.cli]:JSON.stringify(cli),[paths.mcp]:'{"userID":"keep-existing-id","mcpServers":{"custom":{"type":"stdio","command":"local-tool"}}}'};
 const f=memory(before);const plan=K.plan(f,paths,'both',{key,id});
 K.commit(f,plan,'/upgrade-backup');
 const p=JSON.parse(f.files['/d/'+id+'.json']),c=JSON.parse(f.files[paths.cli]);
 for(const field of ['disableEssentialTelemetry','disableNonessentialTelemetry','disableNonessentialServices','disableAutoUpdates','skipWebFetchPreflight'])assert.equal(p[field],true,field);
 for(const field of ['modelCatalogEnabled','builtinBrowserEnabled','otlpTracesEnabled'])assert.equal(p[field],false,field);
 assert.equal(Object.hasOwn(p,'claudeInChromeEnabled'),false,'Remove the unsupported hosted-only local key');
 assert.equal(p.otlpEndpoint,'');assert.equal(p.autoUpdate.disabled,true);assert.equal(p.telemetry.disableNonessentialServices,true);
 assert.equal(p.modelDiscoveryEnabled,true);assert.equal(p.inferenceGatewayApiKey,key);assert.deepEqual(p.inferenceCustomHeaders,{'X-Kividas-Device-ID':id,'X-Kividas-Config-Version':'v1.3'});
 assert.equal(JSON.parse(f.files['/d/_meta.json']).entries.length,1);
 assert.equal(JSON.parse(f.files['/d/_meta.json']).appliedId,id);
 assert.equal(c.env.ANTHROPIC_CUSTOM_HEADERS,'X-Kividas-Device-ID: '+id+'\nX-Kividas-Config-Version: v1.3');
 assert.equal(c.env.ANTHROPIC_AUTH_TOKEN,key);assert.equal(c.env.HTTPS_PROXY,cli.env.HTTPS_PROXY);assert.equal(c.env.FORCE_AUTOUPDATE_PLUGINS,'0');
 assert.deepEqual(c.permissions,cli.permissions);assert.deepEqual(c.hooks,cli.hooks);assert.equal(c.skipWebFetchPreflight,true);
 assert.equal(K.plan(f,paths,'both',{key,id}).length,0);
 const mcp=JSON.parse(f.files[paths.mcp]);assert.equal(mcp.userID,'keep-existing-id');assert.deepEqual(mcp.mcpServers.custom,{type:'stdio',command:'local-tool'});
 K.restore(f,'/upgrade-backup',paths);for(const [path,raw] of Object.entries(before))assert.equal(f.files[path],raw);cases++;
}
{
 const f=memory({[paths.cli]:'{"env":{"KEEP":"x"}}'});const before={...f.files};f.fail(paths.cli);
 assert.throws(()=>K.commit(f,K.plan(f,paths,'both',{key,id}),'/backup'));
 for(const [p,v] of Object.entries(before))assert.equal(f.files[p],v);
 assert(!f.files['/d/_meta.json']);cases++;
}
{
 const f=memory({[paths.cli]:'{broken'});assert.throws(()=>K.plan(f,paths,'desktop',{key,id}));assert.deepEqual(f.files,{[paths.cli]:'{broken'});cases++;
}
for(const original of [null,'0','custom']){
 const p={...paths,desktopMode:'/d-mode.json',desktopStartup:true,startupFile:'/agents/kivi.plist',startupText:'synthetic startup plist'};
 const f=memory({[p.desktopMode]:'{"deploymentMode":"1p","keep":true}'});let env=original;
 f.envRead=()=>env;f.envWrite=(_,v)=>{env=v;};
 K.commit(f,K.plan(f,p,'both',{key,id}),'/backup');
 assert.equal(env,'1');assert.equal(JSON.parse(f.files[p.desktopMode]).deploymentMode,'3p');
 assert.equal(K.plan(f,p,'both',{key,id}).length,0);
 K.restore(f,'/backup',p);assert.equal(env,original);assert.equal(f.files[p.desktopMode],'{"deploymentMode":"1p","keep":true}');assert(!f.files[p.startupFile]);cases++;
}
{
 const p={...paths,desktopStartup:true,startupFile:'/agents/kivi.plist',startupText:'synthetic'};
 const f=memory();let env=null;f.envRead=()=>env;f.envWrite=(_,v)=>{env=v;};f.fail(p.startupFile);
 assert.throws(()=>K.commit(f,K.plan(f,p,'desktop',{key,id}),'/backup'));
 assert.equal(env,null);assert(!f.files['/d/_meta.json']);cases++;
}
{
 const f=memory();let env=null;f.envRead=()=>env;f.envWrite=(_,v)=>{env=v;};
 const p={...paths,desktopStartup:true};K.commit(f,K.plan(f,p,'desktop',{key,id}),'/backup');
 env='external-change';assert.throws(()=>K.restore(f,'/backup',p));assert.equal(env,'external-change');cases++;
}
for(const target of ['desktop','cli','both']){
 for(const subagent of [undefined,'5m','1h']){
  const seed={env:{HTTPS_PROXY:'http://local-proxy',ENABLE_PROMPT_CACHING_1H:'0'},hooks:{Stop:[]},permissions:{allow:['Read']}};
  if(subagent){seed.subagentPromptCacheTtl=subagent;seed.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL=subagent;}
  const old=JSON.stringify(seed),f=memory({[paths.cli]:old});
  K.commit(f,K.plan(f,paths,target,{key,id}),'/backup');
  const settings=JSON.parse(f.files[paths.cli]);
  assert.equal(settings.subagentPromptCacheTtl,subagent);assert.equal(settings.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL,subagent);
  assert.equal(settings.env.ENABLE_PROMPT_CACHING_1H,'0');assert.equal(settings.env.HTTPS_PROXY,seed.env.HTTPS_PROXY);assert.deepEqual(settings.hooks,seed.hooks);
  K.restore(f,'/backup',paths);assert.equal(f.files[paths.cli],old);cases++;
 }
 for(const env of [null,[],true,'bad']){
  const raw=JSON.stringify({env}),f=memory({[paths.cli]:raw});assert.throws(()=>K.plan(f,paths,target,{key,id}));assert.deepEqual(f.files,{[paths.cli]:raw});cases++;
 }
}
function existingProfile(properties={}){
 const desktop={inferenceProvider:'gateway',inferenceGatewayBaseUrl:'https://ai.kividas.com/api',
  inferenceGatewayApiKey:key,inferenceCustomHeaders:{'X-Kividas-Device-ID':id,'x-kividas-config-version':'v1.2'},isClaudeCodeForDesktopEnabled:true,
  autoUpdate:{disabled:false},models:{catalogEnabled:true,discoveryEnabled:true},otlp:{endpoint:'https://collector.invalid',tracesEnabled:true},
  workspace:{skipWebFetchPreflight:false,keep:true},builtinBrowser:{enabled:true},chatSurface:{desktopHome:'standard'},
  desktopHome:'standard',...properties};
 return memory({'/d/_meta.json':JSON.stringify({entries:[{id,name:'Kividas'}],appliedId:id}),
   ['/d/'+id+'.json']:JSON.stringify(desktop),[paths.cli]:JSON.stringify({env:{ANTHROPIC_BASE_URL:'https://other.invalid'}})});
}
const nextKey='sk-kiv-desktop-'+'B'.repeat(43),nextId='00000000-0000-4000-8000-000000000002';
const txt='Gateway API key: '+nextKey+'\r\nInstallation ID: '+nextId;
const credentials=K.fromText(txt);
assert.throws(()=>K.fromText(txt+'\n'+txt));assert.throws(()=>K.fromText('Installation ID: '+nextId));
for(const target of ['desktop','cli','both']){
 const f=existingProfile(),before={...f.files},path='/d/'+id+'.json';
 K.commit(f,K.plan(f,paths,target,credentials),'/backup');
 if(target!=='cli'){
  const p=JSON.parse(f.files[path]);
  assert.equal(p.inferenceGatewayApiKey,nextKey);
  assert.deepEqual(p.inferenceCustomHeaders,{'X-Kividas-Device-ID':nextId,'X-Kividas-Config-Version':'v1.3'});
  assert.equal(p.desktopHome,'standard');assert.equal(p.chatSurface.desktopHome,'standard');
  assert.equal(p.autoUpdate.disabled,true);
  assert.equal(p.models.catalogEnabled,false);assert.equal(p.models.discoveryEnabled,true);
  assert.equal(p.workspace.skipWebFetchPreflight,true);assert.equal(p.workspace.keep,true);
  assert.equal(p.builtinBrowser.enabled,false);assert.equal(p.otlp.endpoint,'');
 }else assert.equal(f.files[path],before[path]);
 const env=JSON.parse(f.files[paths.cli]).env;
 if(target!=='desktop'){
  assert.equal(env.ANTHROPIC_AUTH_TOKEN,nextKey);
  assert.equal(env.ANTHROPIC_CUSTOM_HEADERS,'X-Kividas-Device-ID: '+nextId+'\nX-Kividas-Config-Version: v1.3');
 }else assert.equal(env.ANTHROPIC_BASE_URL,'https://other.invalid');
 assert.equal(K.plan(f,paths,target,credentials).length,0);
 K.restore(f,'/backup',paths);
 for(const [name,data] of Object.entries(before))assert.equal(f.files[name],data);
 cases++;
}
const menu="'一键配置 · 桌面端与 CLI','仅配置桌面端','仅配置 CLI','恢复上一次配置'";
for(const [name,items] of [['mac.js','choice.addItemsWithTitles(['+menu+'])'],['windows.ps1','$target.Items.AddRange(@('+menu+'))']]){
 const src=fs.readFileSync(__dirname+'/gateway-setup-v1/'+name,'utf8');
 assert.ok(src.includes(items));assert.doesNotMatch(src,/仅保留 Code|无需 Key/);cases++;
}
console.log(JSON.stringify({passed:cases,scope:'configuration, startup environment, four menu options, TXT upgrade, privacy settings, idempotence and restore'}));
