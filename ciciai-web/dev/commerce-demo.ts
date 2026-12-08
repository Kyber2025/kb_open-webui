/** Local preview fixtures only; never called by a production build. */
// One in-memory unpaid order so the pending banner and the cancel flow can be clicked through locally.
const previewOrder=(chain='56',tier='pro',renewal?:string)=>({renewal_subscription_id:renewal,order_id:'kvs-preview-'+Date.now().toString(36)+'_'+chain,tier_id:tier,tier_name:tier==='ultra'?'Ultra':'Max',merchant_name:'ciciai.ai 预览订阅',
  chain_id:chain,amount:tier==='ultra'?'360':'120',address:'0xPreviewOnly00000000000000000000000000000',qr_code_image:null,status:'PENDING',
  expires_at:Math.floor(Date.now()/1000)+840,activated:false});
const previewOrders = new Map<string,ReturnType<typeof previewOrder>>();
function checkoutDemo(path:string, method:string, json:(data:unknown,status?:number)=>void, body:Record<string,unknown>, userId:string) {
  let demoOrder=previewOrders.get(userId);
  const open=demoOrder&&!['CANCELLED','EXPIRED','FAILED'].includes(demoOrder.status)?demoOrder:null;
  if(path==='/api/v1/subscriptions/checkout'){json(open);return true;}
  if(path==='/api/v1/subscriptions/chains'){json([{id:'56',name:'BSC'},{id:'1',name:'Ethereum'},{id:'728126428',name:'TRON'}]);return true;}
  if(path==='/api/v1/subscriptions/subscribe' || path==='/api/v1/subscriptions/renew'){
    if(open)json({detail:'已有待支付或核对中的订单，请先完成付款、取消该订单，或等待订单过期核对'},409);else{demoOrder=previewOrder(String(body.chain_id || '56'),String(body.tier_id || 'pro'),body.subscription_id as string);previewOrders.set(userId,demoOrder);json(demoOrder);}
    return true;
  }
  if(path.startsWith('/api/v1/subscriptions/order/')){
    if(!demoOrder)json({detail:'Order not found'},404);
    else if(method==='DELETE'){demoOrder={...demoOrder,status:'CANCELLED'};previewOrders.set(userId,demoOrder);json({cancelled:true,order:demoOrder});}
    else json(demoOrder);
    return true;
  }
  return false;
}
// One in-memory reseller purchase so creating, reopening and cancelling an order can be clicked through locally.
let demoPurchase:Record<string,unknown>|null=null;
function purchaseDemo(path:string, method:string, json:(data:unknown,status?:number)=>void, body:Record<string,unknown>) {
  const base='/api/v1/commerce/reseller/purchases';
  const renewal = path==='/api/v1/commerce/reseller/renewals';
  if((path===base || renewal)&&method==='POST'){
    const quantity=renewal?1:Number(body.quantity || 1);
    const tier=String(body.tier_id || 'pro'), price=tier==='ultra'?260:80;
    const now=Math.floor(Date.now()/1000);
    if(!demoPurchase||demoPurchase.status!=='PENDING')demoPurchase={id:'kvr-preview-'+Date.now().toString(36)+'_56',source:renewal?'reseller_renewal':'reseller',tier_id:tier,tier_name:tier==='ultra'?'Ultra':'Max',
      quantity,duration_days:30,unit_price:String(price),amount:String(price*quantity),chain_id:String(body.chain_id || '56'),status:'PENDING',fulfilled:false,address:'0xPreviewOnly00000000000000000000000000000',
      expires_at:now+840,created_at:now,payment:{},cards:[],buyer:{id:'demo-admin',name:'Alex',email:'preview@example.test'}};
    json(demoPurchase);return true;
  }
  const one=/^\/api\/v1\/commerce\/reseller\/purchases\/([^/]+)(\/cancel)?$/.exec(path);
  if(one&&one[1]!=='export'){
    if(!demoPurchase||demoPurchase.id!==decodeURIComponent(one[1]))json({detail:'订单不存在'},404);
    else if(one[2]){demoPurchase={...demoPurchase,status:'CANCELLED'};json({cancelled:true,order:demoPurchase});}
    else json(demoPurchase);
    return true;
  }
  return false;
}
export function commerceDemo(path:string, url:URL, json:(data:unknown,status?:number)=>void, method='GET', body:Record<string,unknown>={}, userId='preview') {
  if(checkoutDemo(path,method,json,body,userId))return true;
  if(purchaseDemo(path,method,json,body))return true;
  if(path==='/api/v1/subscriptions/admin/reseller-invites'){
    json([{id:'demo-invite',name:'示例代理',enabled:true,short_code:'preview-only',customers:10,
      registration_url:'https://ciciai.ai/i/preview-only',created_at:Math.floor(Date.now()/1000)}]);return true;
  }
  if(!path.startsWith('/api/v1/commerce/'))return false;
  const now=Math.floor(Date.now()/1000);
  const prices=[{tier_id:'pro',name:'Max',duration_days:30,retail_price:'120',default_price:'80',override_price:null,price:'80',remaining:3},
    {tier_id:'ultra',name:'Ultra',duration_days:30,retail_price:'360',default_price:'260',override_price:null,price:'260',remaining:4}];
  const buyer={id:'demo-admin',name:'Alex',email:'preview@example.test'};
  const items=[
    {id:'kvs-preview_56',source:'subscription',tier_id:'pro',tier_name:'Max',quantity:1,duration_days:30,amount:'120',chain_id:'56',status:'PAID',fulfilled:true,created_at:now-7200,buyer,
      payment:{paidAmount:'120',paidAt:new Date().toISOString(),fromAddress:'0xPreviewSender',confirmations:12},collections:{items:[],shared:false}},
    {id:'kvr-preview_728126428',source:'reseller',tier_id:'ultra',tier_name:'Ultra',quantity:2,duration_days:30,amount:'520',chain_id:'728126428',status:'PAID_REQUIRES_ADMIN',fulfilled:false,created_at:now-3600,buyer,
      payment:{paidAmount:'520',paidAt:new Date().toISOString(),fromAddress:'TPreviewSender',confirmations:20},collections:{items:[],shared:true}},
    {id:'manual:preview-batch',source:'manual',tier_id:'pro',tier_name:'Max',quantity:1,duration_days:30,amount:null,status:'ISSUED',fulfilled:true,created_at:now-1800,actor:buyer,batch_id:'preview-batch',note:'本地预览示例'}];
  if(path==='/api/v1/commerce/admin/resellers')json({defaults:prices,items:[{user_id:buyer.id,invite_id:'demo-invite',name:'示例代理',user_name:buyer.name,email:buyer.email,enabled:true,invite_enabled:true,short_code:'preview-only',customers:10,created_at:now,prices}]});
  else if(path==='/api/v1/commerce/reseller/me')json({is_reseller:true,enabled:true,name:'示例代理',short_code:'preview-only',invite_enabled:true,customers:10,renewals:[{subscription_id:'preview-renewal',email:'customer@example.test',code:null,tier_id:'pro',expires_at:now+864000}],prices,chains:[{id:'56',name:'BSC'},{id:'728126428',name:'TRON'},{id:'1',name:'Ethereum'}]});
  else if(path.endsWith('/transactions')||path.endsWith('/purchases')){
    const source=url.searchParams.get('source')||(path.includes('/reseller/')?'reseller':'');
    const filtered=[...(demoPurchase&&path.includes('/reseller/')?[demoPurchase]:[]),...items].filter(i=>!source||(i as {source?:string}).source===source);json({items:filtered,total:filtered.length,page:1,page_size:20,synced_at:now});
  }else json({success:true,synced_at:now});
  return true;
}
